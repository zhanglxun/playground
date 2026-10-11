import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { readWorldAmbient } from '../shared/softMist'

import type { WorldDefinition, WorldRuntime } from '../types'
import { createGoldenPeakScenery } from './goldenPeakScenery'
import {
  type AlpenglowUniforms,
  createAlpenglowUniforms,
  patchAlpenglow,
  updateAlpenglowUniforms,
} from './goldenPeakAlpenglow'
import { createMassifRock } from './goldenPeakMassif'
import { createBannerCloud, createHornMesh } from './goldenPeakHorn'
import { tunnelCutGlsl } from './goldenPeakTunnels'
import { wobble } from '../shared/proceduralMath'
import { placeLandmark } from '../shared/landmarkPlacement'
import {
  GROUND_Y,
  LAKE_Y,
  RAIL_Y,
  domeInset,
  goldenPeakHeight,
  reliefParts,
  terraceWeight,
} from './goldenPeakLakeTerrain'
import { STATION_BUILDING } from '../../data/alpineTransit'

/**
 * 金峰镜湖的世界：一份采样地形 + 退台圆顶山的岩块带 + 尖峰群 + 平面反射湖面 + 拱桥、
 * 小镇、索道、针叶林等布景。岩块、尖峰、瀑布共用一份日照金山 uniform（`goldenPeakAlpenglow.ts`）。
 */

function sampleAxis(): number[] {
  const fine: number[] = []
  for (let v = -180; v <= 180; v += 3) fine.push(v)
  // 东隧道口前的路堑只有 5 个单位宽：这一带加密到 1，否则槽壁是锯齿。
  for (let v = 66; v <= 90; v += 1) fine.push(v)
  for (let v = -108; v <= -82; v += 1) fine.push(v)
  // 圆顶山正面的退台台面只有 3～5 单位宽、小镇台地 11 单位一级：这两带加密到 1.5。
  for (let v = -130; v <= 90; v += 1.5) fine.push(v)
  fine.sort((a, b) => a - b)
  for (let i = fine.length - 1; i > 0; i--) if (fine[i]! - fine[i - 1]! < 0.5) fine.splice(i, 1)
  const outer: number[] = []
  for (let v = 186; v <= 360; v += 6) outer.push(v)
  return [-860, -560, -420, ...outer.map((v) => -v).reverse(), ...fine, ...outer, 420, 560, 860]
}

const COLOURS = {
  meadow: new THREE.Color(0x86b552),
  ledge: new THREE.Color(0x7fa548),
  alpine: new THREE.Color(0x8ab35a),
  rockTan: new THREE.Color(0xb7aa95),
  villageGrass: new THREE.Color(0x92b95e),
  haze: new THREE.Color(0x5f7a90),
  hazeHigh: new THREE.Color(0x8099ae),
  hazeSnow: new THREE.Color(0xdde6ee),
  forest: new THREE.Color(0x688050),
  granite: new THREE.Color(0xc9c4b8),
  graniteTop: new THREE.Color(0xa9a99a),
  terraceWall: new THREE.Color(0xb1ab94),
  paving: new THREE.Color(0xc5bda5),
  ballast: new THREE.Color(0x8a8478),
  talus: new THREE.Color(0x8f8b84),
  hornRock: new THREE.Color(0x5e5954),
  shore: new THREE.Color(0x9b8f74),
  bed: new THREE.Color(0x4f5a4c),
}

/** 地表坡度（高度梯度的模长）。 */
function slopeAt(x: number, z: number): number {
  const e = 0.75
  const gx = (goldenPeakHeight(x + e, z) - goldenPeakHeight(x - e, z)) / (2 * e)
  const gz = (goldenPeakHeight(x, z + e) - goldenPeakHeight(x, z - e)) / (2 * e)
  return Math.hypot(gx, gz)
}

/** 分区底色：哪个地貌件最高就归谁，再按坡度分岩面与林坡。 */
function terrainColour(target: THREE.Color, x: number, z: number, h: number): THREE.Color {
  if (h < GROUND_Y - 0.05) {
    // 湖岸与河床：水面以上是卵石滩，以下压暗（湖面是半透明的）。
    return target
      .copy(COLOURS.shore)
      .lerp(COLOURS.bed, THREE.MathUtils.smoothstep(LAKE_Y - h, 0, 1.5))
  }
  const p = reliefParts(x, z)
  // 远山：越高越浅越蓝，峰顶一点残雪；山脚并进林色。
  if (p.ridge > p.rim + 1 || h < GROUND_Y - 2) {
    const k = THREE.MathUtils.smoothstep(p.ridge - p.rim, 1, 12)
    target.copy(COLOURS.haze).lerp(COLOURS.hazeHigh, THREE.MathUtils.smoothstep(h, 24, 48))
    target.lerp(COLOURS.hazeSnow, THREE.MathUtils.smoothstep(h, 56, 64))
    return target.lerp(COLOURS.forest, 1 - k)
  }
  const top = Math.max(p.massif, p.horn, p.apron, p.village, p.railbed, p.rim)
  if (top < 0.25) return target.copy(COLOURS.meadow).multiplyScalar(1 + 0.025 * wobble(x, z, 0.11))
  const slope = slopeAt(x, z)
  if (top === p.massif) {
    // 圆顶山：岩面由岩块带盖住（这里只是被盖住的底色）；台面是亮绿的草，山顶与背坡是林。
    // 只有退台那一面的陡坡是岩（会被岩块带盖住）；退台与背坡之间的过渡带是林坡。
    if (slope > 1.4 && terraceWeight(domeInset(x, z).theta) > 0.6) return target.copy(COLOURS.rockTan)
    // 台面是亮绿草；山顶穹顶是林（概念图：山顶整片针叶林，没有裸土）。
    const cap = THREE.MathUtils.smoothstep(p.massif, 58, 66)
    return target.copy(COLOURS.ledge).lerp(COLOURS.forest, 0.2 + 0.6 * cap).multiplyScalar(1 + 0.05 * wobble(x, z, 0.2))
  }
  if (top === p.horn) {
    // 尖峰：岩面与雪由独立网格出（`goldenPeakHorn.ts`），地形这里只管被盖住的底色。
    return target.copy(COLOURS.alpine).lerp(COLOURS.hornRock, THREE.MathUtils.smoothstep(p.horn, 22, 32))
  }
  if (top === p.railbed && top > 0.3) {
    // 路堤：顶上一条碎石道床，小镇里两侧是石砌挡墙，镇外是草坡。
    if (p.railbed > RAIL_Y - GROUND_Y - 0.4) return target.copy(COLOURS.ballast)
    if (p.village > 0.2 && slope > 1.2) return target.copy(COLOURS.terraceWall)
    return target.copy(COLOURS.meadow).lerp(COLOURS.forest, 0.4)
  }
  if (top === p.village) {
    // 台地小镇：台面是草，台与台之间是石砌挡土墙；最上一级车站台铺石。
    if (slope > 1.2) return target.copy(COLOURS.terraceWall)
    // 车站台只在站楼与月台一带铺石，其余是草。
    if (
      p.village > RAIL_Y - GROUND_Y - 0.4 &&
      Math.hypot(x - STATION_BUILDING.x, z - STATION_BUILDING.z) < 11
    )
      return target.copy(COLOURS.paving)
    return target.copy(COLOURS.villageGrass)
  }
  if (top === p.apron) {
    // 尖峰山裙：高山草坡，林子成片（林色斑块），越往上越草。
    const patch = THREE.MathUtils.smoothstep(wobble(x, z, 0.06), -0.05, 0.25)
    return target.copy(COLOURS.alpine).lerp(COLOURS.forest, 0.55 * patch * (1 - THREE.MathUtils.smoothstep(p.apron, 18, 30)))
  }
  // 四周的森林坡；坡脚一圈过渡回草甸。
  return target.copy(COLOURS.meadow).lerp(COLOURS.forest, THREE.MathUtils.smoothstep(top, 0.3, 2.5))
}

function createTerrain(glow: AlpenglowUniforms) {
  const axis = sampleAxis()
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  for (const gridZ of axis)
    for (const x of axis) {
      const z = gridZ
      const h = goldenPeakHeight(x, z)
      positions.push(x, h, z)
      terrainColour(colour, x, z, h)
      colors.push(colour.r, colour.g, colour.b)
    }
  const n = axis.length
  for (let row = 0; row < n - 1; row++)
    for (let col = 0; col < n - 1; col++) {
      const a = row * n + col,
        b = a + 1,
        c = a + n,
        d = c + 1
      if ((row + col) % 2) indices.push(a, c, d, a, d, b)
      else indices.push(a, c, b, b, c, d)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    flatShading: true,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 alpineP;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nalpineP=position;',
      )
    shader.fragmentShader =
      'varying vec3 alpineP;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      // The tunnel is a bounded volume, matching the visible portal and inner lining.
      ${tunnelCutGlsl('alpineP', ['west', 'east'])}
    `,
      )
    patchAlpenglow(shader, glow, 'alpineP.y')
  }
  material.customProgramCacheKey = () => 'golden-terrain-v3'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = '金峰镜湖 · 谷底、巨墙、尖峰与森林坡'
  mesh.userData.sceneElementId = 'golden-peak-terrain'
  return { mesh, geometry, material }
}

/** Half-resolution planar reflection; terrain depth clips the surface to the basin. */
function createLake() {
  const geometry = new THREE.PlaneGeometry(1720, 1720)
  const mesh = new Reflector(geometry, {
    textureWidth: 512,
    textureHeight: 512,
    multisample: 0,
    clipBias: 0.002,
    // Reflector 构造时会用这个选项覆盖 shader 里的 color uniform（缺省 0x7f7f7f 灰）——
    // Codex 第一轮的湖读成"灰泥水"就是因为没传它。
    color: 0x2a7fb2,
    shader: {
      uniforms: {
        color: { value: new THREE.Color(0x2a7fb2) },
        tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() },
        uTime: { value: 0 },
        uDay: { value: 1 },
      },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vReflection; varying vec2 waterP;
      #include <logdepthbuf_pars_vertex>
      void main(){vReflection=textureMatrix*vec4(position,1.);waterP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      #include <logdepthbuf_vertex>
      }`,
      fragmentShader: `uniform sampler2D tDiffuse;uniform vec3 color;uniform float uTime;uniform float uDay;varying vec4 vReflection;varying vec2 waterP;
      #include <logdepthbuf_pars_fragment>
      void main(){
      #include <logdepthbuf_fragment>
      vec4 uv=vReflection;uv.x+=sin(waterP.y*1.8+uTime*.8)*.00065*uv.w;uv.y+=sin(waterP.x*.8+waterP.y*.5+uTime*.6)*.0004*uv.w;
      vec3 reflection=texture2DProj(tDiffuse,uv).rgb;
      // 湖色打底，倒影只淡淡叠一层：权重 0.48 时湖读成一摊灰泥水。
      gl_FragColor=vec4(mix(color*(.12+.88*uDay),reflection,.3),.94);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    },
  })
  mesh.rotateX(-Math.PI / 2)
  mesh.position.y = LAKE_Y
  const material = mesh.material as THREE.ShaderMaterial
  material.transparent = true
  material.depthWrite = false
  mesh.renderOrder = 3
  mesh.name = '湖面'
  mesh.userData.sceneElementId = 'golden-peak-water'
  return { mesh, geometry, material }
}

export function createGoldenPeakLakeWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '金峰镜湖'
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  const glow = createAlpenglowUniforms()
  const lake = createLake()
  const wall = createMassifRock(glow)
  const horn = createHornMesh(glow)
  for (const part of [createTerrain(glow), lake, wall, horn]) {
    root.add(part.mesh)
    geometries.push(part.geometry)
    materials.push(part.material)
  }
  const scenery = createGoldenPeakScenery(glow)
  const banner = createBannerCloud(root)
  root.add(scenery.root)
  for (const id of ['golden-peak-wall', 'golden-peak-horn']) {
    const anchor = new THREE.Group()
    anchor.name = id === 'golden-peak-wall' ? '花岗岩巨墙' : '尖峰'
    placeLandmark(anchor, definition, id)
    root.add(anchor)
  }

  let disposed = false
  return {
    root,
    update(elapsed) {
      const ambient = readWorldAmbient(root)
      updateAlpenglowUniforms(glow, ambient)
      banner.update(elapsed, ambient)
      scenery.update(elapsed)
      lake.material.uniforms.uTime!.value = elapsed
      lake.material.uniforms.uDay!.value = readWorldAmbient(root).daylight
    },
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((g) => g.dispose())
      materials.filter((m) => m !== lake.material).forEach((m) => m.dispose())
      lake.mesh.dispose()
      banner.dispose()
      scenery.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
