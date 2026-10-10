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
import { createGraniteWall } from './goldenPeakWall'
import { createBannerCloud, createHornMesh } from './goldenPeakHorn'
import { tunnelCutGlsl } from './goldenPeakTunnels'
import { wobble } from '../shared/proceduralMath'
import { placeLandmark } from '../shared/landmarkPlacement'
import {
  GROUND_Y,
  LAKE_Y,
  MASSIF,
  goldenPeakHeight,
  hornRelief,
  massifFootZ,
  railbedRelief,
  massifRelief,
  rimRelief,
  spurRelief,
  stationTerraceRelief,
  talusRelief,
} from './goldenPeakLakeTerrain'

/**
 * 金峰镜湖的世界：一份采样地形 + 独立的花岗岩墙体（S1）+ 平面反射湖面 + 拱桥、小镇、
 * 索道、针叶林等布景。墙、尖峰、瀑布共用一份日照金山 uniform（`goldenPeakAlpenglow.ts`）。
 */

function sampleAxis(): number[] {
  const fine: number[] = []
  for (let v = -180; v <= 180; v += 3) fine.push(v)
  // 东隧道口前的路堑只有 5 个单位宽：这一带加密到 1，否则槽壁是锯齿。
  for (let v = 58; v <= 84; v += 1) fine.push(v)
  for (let v = -106; v <= -80; v += 1) fine.push(v)
  fine.sort((a, b) => a - b)
  for (let i = fine.length - 1; i > 0; i--) if (fine[i]! - fine[i - 1]! < 0.5) fine.splice(i, 1)
  const outer: number[] = []
  for (let v = 186; v <= 300; v += 6) outer.push(v)
  return [-860, -560, -420, ...outer.map((v) => -v).reverse(), ...fine, ...outer, 420, 560, 860]
}

const COLOURS = {
  meadow: new THREE.Color(0x86b552),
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
  const massif = massifRelief(x, z),
    talus = talusRelief(x, z),
    horn = hornRelief(x, z),
    spur = spurRelief(x, z),
    terrace = stationTerraceRelief(x, z),
    railbed = railbedRelief(x, z),
    rim = rimRelief(x, z)
  const top = Math.max(massif, talus, horn, spur, terrace, railbed, rim)
  if (top < 0.25) return target.copy(COLOURS.meadow).multiplyScalar(1 + 0.025 * wobble(x, z, 0.11))
  const slope = slopeAt(x, z)
  if (top === horn) {
    // 尖峰：岩面与雪由独立网格出（`goldenPeakHorn.ts`），地形这里只管被盖住的底色与山脚林坡。
    return target.copy(COLOURS.forest).lerp(COLOURS.hornRock, THREE.MathUtils.smoothstep(horn, 14, 24))
  }
  if (top === massif) {
    // 巨墙：墙面由独立墙体盖住；穹顶是森林里露出几块花岗岩，背坡往下越来越绿。
    // （Codex 第一轮把这里调成 0.9 的米黄，整座山从北面看像沙丘。）
    const steep = THREE.MathUtils.smoothstep(slope, 0.9, 2.2)
    const bald = THREE.MathUtils.smoothstep(wobble(x, z, 0.045), 0.15, 0.45)
    target
      .copy(COLOURS.forest)
      .lerp(COLOURS.graniteTop, (0.15 + 0.5 * bald) * THREE.MathUtils.smoothstep(massif, 34, 60))
    return target.lerp(COLOURS.granite, steep)
  }
  if (top === railbed && top > 0.3) {
    // 路堤：顶上一条碎石道床，两侧草坡。
    if (railbed > 11.4) return target.copy(COLOURS.ballast)
    return target.copy(COLOURS.meadow).lerp(COLOURS.forest, 0.4)
  }
  if (top === terrace) {
    // 车站台地：顶面铺石，朝小镇的一面是挡土墙，其余缓坡是草。
    if (terrace > 11.6) return target.copy(COLOURS.paving)
    if (slope > 1.4) return target.copy(COLOURS.terraceWall)
    return target.copy(COLOURS.meadow).lerp(COLOURS.forest, 0.35)
  }
  if (top === talus) {
    // 碎石坡：上半截灰碎石，下半截被森林吃掉。
    return target
      .copy(COLOURS.forest)
      .lerp(COLOURS.talus, THREE.MathUtils.smoothstep(talus, 3, 6.5))
  }
  // 支脊与四周的森林坡；坡脚一圈过渡回草甸。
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
      // Align rows with the steep wall instead of intersecting it with a Cartesian staircase.
      const foot = massifFootZ(x)
      let z = gridZ
      if (x >= MASSIF.west - 45 && x <= MASSIF.east + 3 && gridZ >= -120 && gridZ <= -48) {
        const knots = [
          [-120, -120],
          [-90, foot - 7],
          [-87, foot - 5.6],
          [-84, foot - 3.8],
          [-81, foot - 1.7],
          [-78, foot],
          [-48, -48],
        ]
        for (let k = 0; k < knots.length - 1; k++) {
          const a = knots[k]!,
            b = knots[k + 1]!
          if (gridZ >= a[0]! && gridZ <= b[0]!) {
            z = THREE.MathUtils.lerp(a[1]!, b[1]!, (gridZ - a[0]!) / (b[0]! - a[0]!))
            break
          }
        }
      }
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
    color: 0x2b8f98,
    shader: {
      uniforms: {
        color: { value: new THREE.Color(0x2b8f98) },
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
      gl_FragColor=vec4(mix(color*(.12+.88*uDay),reflection,.2),.92);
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
  const wall = createGraniteWall(glow)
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
