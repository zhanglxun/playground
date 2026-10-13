import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { readWorldAmbient } from '../shared/softMist'

import type { WorldDefinition, WorldRuntime } from '../types'
import { createGoldenPeakScenery } from './goldenPeakScenery'
import { forestDensity } from './goldenPeakForest'
import {
  type AlpenglowUniforms,
  createAlpenglowUniforms,
  patchAlpenglow,
  updateAlpenglowUniforms,
} from './goldenPeakAlpenglow'
import { createMassifRock } from './goldenPeakMassif'
import { createBannerCloud, createHornMesh } from './goldenPeakHorn'
import { createDistantClouds } from './goldenPeakClouds'
import { tunnelCutGlsl } from './goldenPeakTunnels'
import { wobble } from '../shared/proceduralMath'
import { placeLandmark } from '../shared/landmarkPlacement'
import {
  GROUND_Y,
  LAKE_Y,
  RAIL_Y,
  goldenPeakHeight,
  reliefParts,
  villageMask,
  MEADOW_PATH_SEGMENTS,
} from './goldenPeakLakeTerrain'
import { STATION_BUILDING } from '../../data/alpineTransit'

/**
 * 金峰镜湖的世界：谷地采样地形 + 共用控制曲面的双山网格 + 平面反射湖面 + 拱桥、
 * 小镇、索道、针叶林等布景。岩块、尖峰、瀑布共用一份日照金山 uniform（`goldenPeakAlpenglow.ts`）。
 */

/** 粗网格的轴：谷里每 3 单位一行，谷外（远山剪影）按 12、再往外几圈大步长铺到天边。 */
function coarseAxis(): number[] {
  const inner: number[] = []
  for (let v = -180; v <= 180; v += 3) inner.push(v)
  const outer: number[] = []
  for (let v = 192; v <= 360; v += 12) outer.push(v)
  return [-860, -560, -420, ...outer.map((v) => -v).reverse(), ...inner, ...outer, 420, 560, 860]
}

/**
 * 湖、小镇、路堑一带的细补丁（步长 1.5）。边界落在粗网格的格线上；补丁边上的中点按粗网格
 * 那条边线性插值，两张网格在接缝处严丝合缝，不出 T 形裂缝。
 */
const FINE_PATCH = { minX: -81, maxX: 96, minZ: -111, maxZ: -15, step: 1.5 } as const

/** 草甸上的土路（地形模块里定义，房子也要避开它）。 */
const PATHS = MEADOW_PATH_SEGMENTS

const COLOURS = {
  // 草甸偏暖，林地偏蓝绿，二者拉开色相而不是只拉明暗；湖村才会从山脚读出来。
  meadow: new THREE.Color(0x8fb35e),
  ledge: new THREE.Color(0x739a4c),
  alpine: new THREE.Color(0x84ad58),
  rockTan: new THREE.Color(0xb8ad98),
  villageGrass: new THREE.Color(0x9abd65),
  haze: new THREE.Color(0x7b95a8),
  hazeHigh: new THREE.Color(0xa4b8c7),
  hazeSnow: new THREE.Color(0xe9eff3),
  forest: new THREE.Color(0x496f50),
  granite: new THREE.Color(0xc9c4b8),
  graniteTop: new THREE.Color(0xa9a99a),
  terraceWall: new THREE.Color(0xb1ab94),
  paving: new THREE.Color(0xc5bda5),
  ballast: new THREE.Color(0x8a8478),
  talus: new THREE.Color(0x8f8b84),
  hornRock: new THREE.Color(0x5e5954),
  shore: new THREE.Color(0xbdb196),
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
    // 湖岸与河床：草一直长到水边，水线上只留一窄条浅色卵石；水下压暗（湖面是半透明的）。
    if (h > LAKE_Y)
      return target
        .copy(COLOURS.shore)
        .lerp(COLOURS.meadow, THREE.MathUtils.smoothstep(h, LAKE_Y + 0.25, GROUND_Y - 0.25))
    return target
      .copy(COLOURS.shore)
      .lerp(COLOURS.bed, THREE.MathUtils.smoothstep(LAKE_Y - h, 0, 1.5))
  }
  const p = reliefParts(x, z)
  // 远山：越高越浅越蓝，峰顶一点残雪；山脚并进林色。
  if ((p.ridge > 1 && Math.hypot(x * 0.9, z + 30) > 177) || h < GROUND_Y - 2) {
    const k = THREE.MathUtils.smoothstep(Math.hypot(x * 0.9, z + 30), 177, 195)
    // 空气透视：越高越远越浅越蓝，峰顶一点残雪。
    target.copy(COLOURS.haze).lerp(COLOURS.hazeHigh, THREE.MathUtils.smoothstep(h, 14, 34))
    target.lerp(COLOURS.hazeSnow, THREE.MathUtils.smoothstep(h, 33, 39) * 0.85)
    return target.lerp(COLOURS.forest, 1 - k)
  }
  const top = Math.max(p.village, p.railbed, p.rim)
  if (top < 0.25) return target.copy(COLOURS.meadow).multiplyScalar(1 + 0.03 * wobble(x, z, 0.11))
  const slope = slopeAt(x, z)
  if (top === p.railbed && top > 0.3) {
    // 路堤：顶上一条碎石道床，小镇里两侧是石砌挡墙，镇外是草坡。
    // 路堤两侧是草坡，坡脚的林下色随林地密度过渡；顶上只淡淡一层土色（道床由布景的
    // 碎石带画，地面网格 1.5 步长画不出一条窄带，硬切会是锯齿）。
    return target
      .copy(COLOURS.villageGrass)
      .lerp(COLOURS.forest, THREE.MathUtils.smoothstep(forestDensity(x, z), 0.08, 0.55))
      .lerp(COLOURS.shore, 0.45 * THREE.MathUtils.smoothstep(p.railbed, RAIL_Y - GROUND_Y - 1.2, RAIL_Y - GROUND_Y - 0.1))
  }
  if (top === p.village) {
    // 小镇：台面与台坎都是草（台坎脚下的矮石墙是布景）；车站台铺石；镇外的缓坡并进林坡。
    if (villageMask(x, z) < 0.5)
      return target
        .copy(COLOURS.meadow)
        .lerp(COLOURS.forest, THREE.MathUtils.smoothstep(forestDensity(x, z), 0.08, 0.55))
    if (slope > 1.6) return target.copy(COLOURS.terraceWall)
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
    return target
      .copy(COLOURS.alpine)
      .lerp(COLOURS.forest, 0.55 * patch * (1 - THREE.MathUtils.smoothstep(p.apron, 18, 30)))
  }
  // 四周的森林坡：林下暗绿与林间草地，和种树用同一份密度；坡越高地色越接近林色——
  // 否则林子与远山之间那圈没种树的高坡会读成一道发白的浅绿光晕。
  const canopy = Math.max(
    THREE.MathUtils.smoothstep(forestDensity(x, z), 0.08, 0.55),
    THREE.MathUtils.smoothstep(Math.max(top, p.ridge), 4, 14) * 0.85,
  )
  return target.copy(COLOURS.meadow).lerp(COLOURS.forest, canopy)
}

function createTerrain(glow: AlpenglowUniforms) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  /** 谷底网格的高度：双山各有自己的网格，这里只铺山下面的底（谷、林坡、小镇、路堤）。 */
  const underlayHeight = (x: number, z: number) => {
    const parts = reliefParts(x, z)
    const underlay = GROUND_Y + Math.max(parts.rim, parts.ridge, parts.village, parts.railbed)
    return Math.min(goldenPeakHeight(x, z), underlay)
  }
  const vertex = (x: number, z: number, y = underlayHeight(x, z)) => {
    positions.push(x, y, z)
    terrainColour(colour, x, z, y)
    colors.push(colour.r, colour.g, colour.b)
    return positions.length / 3 - 1
  }
  const quads = (
    axisX: number[],
    axisZ: number[],
    ids: number[],
    skip: (i: number, j: number) => boolean,
  ) => {
    const n = axisX.length
    for (let j = 0; j < axisZ.length - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        if (skip(i, j)) continue
        const a = ids[j * n + i]!,
          b = ids[j * n + i + 1]!,
          c = ids[(j + 1) * n + i]!,
          d = ids[(j + 1) * n + i + 1]!
        if ((i + j) % 2) indices.push(a, c, d, a, d, b)
        else indices.push(a, c, b, b, c, d)
      }
  }
  const P = FINE_PATCH
  // 粗网格：补丁里面的格子不画。
  const cx = coarseAxis(),
    cz = cx
  const coarseIds = cz.flatMap((z) => cx.map((x) => vertex(x, z)))
  quads(
    cx,
    cz,
    coarseIds,
    (i, j) => cx[i]! >= P.minX && cx[i + 1]! <= P.maxX && cz[j]! >= P.minZ && cz[j + 1]! <= P.maxZ,
  )
  // 细补丁：边上的中点取粗网格那条边的线性插值。
  const fx: number[] = [],
    fz: number[] = []
  for (let x = P.minX; x <= P.maxX + 1e-6; x += P.step) fx.push(x)
  for (let z = P.minZ; z <= P.maxZ + 1e-6; z += P.step) fz.push(z)
  const fineIds = fz.flatMap((z, j) =>
    fx.map((x, i) => {
      const onX = i === 0 || i === fx.length - 1,
        onZ = j === 0 || j === fz.length - 1
      if (onZ && i % 2 === 1)
        return vertex(x, z, (underlayHeight(x - P.step, z) + underlayHeight(x + P.step, z)) / 2)
      if (onX && j % 2 === 1)
        return vertex(x, z, (underlayHeight(x, z - P.step) + underlayHeight(x, z + P.step)) / 2)
      return vertex(x, z)
    }),
  )
  quads(fx, fz, fineIds, () => false)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    flatShading: false,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 alpineP;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nalpineP=position;',
      )
    shader.fragmentShader =
      'varying vec3 alpineP;\nfloat segD(vec2 p,vec2 a,vec2 b){vec2 e=b-a;float t=clamp(dot(p-a,e)/dot(e,e),0.,1.);return length(p-a-e*t);}\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      float grassGrain=sin(alpineP.x*1.1+sin(alpineP.z*.7))*sin(alpineP.z*1.4+alpineP.x*.2);
      float grassPatch=sin(alpineP.x*.15+alpineP.z*.12)*sin(alpineP.z*.10-alpineP.x*.09);
      // 草甸的大块冷暖：偏黄的向阳草与偏蓝绿的湿草地缓缓交替，大片草地不是一整块纯色。
      float meadowSway=sin(alpineP.x*.031+sin(alpineP.z*.027)*1.8)*sin(alpineP.z*.036-alpineP.x*.012+.7);
      // 前景草甸以很宽的冷暖带组织空间，避免一整块均匀绿毯；尺度足够大，不会读成贴图噪声。
      float valleyBand=(1.0-smoothstep(72.0,155.0,length(vec2(alpineP.x*.78,alpineP.z-18.0))))
        *(.5+.5*sin(alpineP.x*.045+alpineP.z*.018+sin(alpineP.z*.025)));
      diffuseColor.rgb*=1.0+.03*grassGrain+.045*grassPatch;
      diffuseColor.rgb*=mix(vec3(1.0),vec3(1.05,1.03,0.9),max(meadowSway,0.0)*0.8);
      diffuseColor.rgb*=mix(vec3(1.0),vec3(0.93,0.98,1.02),max(-meadowSway,0.0)*0.8);
      diffuseColor.rgb*=mix(vec3(1.0),vec3(1.025,1.04,.94),valleyBand*.55);
      // 平地上的高山小花：成片的花丛里稀稀拉拉的白、黄、紫小点，远看是草甸上的一层花色。
      float flatGround=smoothstep(${(GROUND_Y - 0.08).toFixed(2)},${GROUND_Y.toFixed(2)},alpineP.y)*(1.0-smoothstep(${(GROUND_Y + 0.4).toFixed(2)},${(GROUND_Y + 1.2).toFixed(2)},alpineP.y));
      float drift=smoothstep(.15,.75,.5+.5*sin(alpineP.x*.07+sin(alpineP.z*.05)*2.)*sin(alpineP.z*.06-alpineP.x*.03+1.3));
      vec2 cell=floor(alpineP.xz*1.7);
      float pick=fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);
      vec2 inCell=fract(alpineP.xz*1.7)-.5;
      float dot_=(1.0-smoothstep(.18,.32,length(inCell)))*step(1.0-.22*drift,pick)*flatGround;
      float hue=fract(pick*17.3);
      vec3 flower=hue<.45?vec3(.97,.96,.9):hue<.75?vec3(.98,.86,.35):vec3(.78,.62,.9);
      diffuseColor.rgb=mix(diffuseColor.rgb,flower,dot_*.85);
      // 若隐若现的土路：入口 → 湖南岸 → 小镇、入口 → 码头。只是颜色，不占建造格。
      float pathD=1e4;
      ${PATHS.map(([a, b]) => `pathD=min(pathD,segD(alpineP.xz,vec2(${a[0].toFixed(1)},${a[1].toFixed(1)}),vec2(${b[0].toFixed(1)},${b[1].toFixed(1)})));`).join('\n')}
      float pathW=.85+.25*sin(alpineP.x*.4+alpineP.z*.3);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.71,.55),(1.0-smoothstep(pathW*.55,pathW,pathD))*.42*flatGround);
      // The tunnel is a bounded volume, matching the visible portal and inner lining.
      ${tunnelCutGlsl('alpineP', ['west', 'east'])}
    `,
      )
    patchAlpenglow(shader, glow, 'alpineP.y')
  }
  material.customProgramCacheKey = () => 'golden-terrain-v6'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = '金峰镜湖 · 谷底、巨墙、尖峰与森林坡'
  mesh.userData.sceneElementId = 'golden-peak-terrain'
  return { mesh, geometry, material }
}

/** 湖面平面的范围（世界坐标）：湖与北端湖湾的外包框，四周各留几个单位。 */
const LAKE_PLANE = { x: -14, z: -44, width: 166, depth: 90 } as const

/** Half-resolution planar reflection; terrain depth clips the surface to the basin. */
function createLake() {
  // 只盖住湖盆。早先是一张 1720 见方的水面：远山外地形往下落时，它从山后露出来铺满天际，
  // 开局镜头顶上那一大片"海蓝色的天"其实一直是这张湖面。
  const geometry = new THREE.PlaneGeometry(LAKE_PLANE.width, LAKE_PLANE.depth)
  // 湖底深度图（0～1 = 0～3.5 单位水深）：近岸一圈浅水透出青绿色与湖底，越深越蓝。
  const DW = 128,
    DH = 80
  const depthData = new Uint8Array(DW * DH * 4)
  for (let j = 0; j < DH; j++)
    for (let i = 0; i < DW; i++) {
      // 平面局部 (x, y) → 世界：x 不变，y 朝 -z（平面绕 x 轴转了 -90°）。
      const wx = LAKE_PLANE.x + ((i + 0.5) / DW - 0.5) * LAKE_PLANE.width
      const wz = LAKE_PLANE.z - ((j + 0.5) / DH - 0.5) * LAKE_PLANE.depth
      const d = THREE.MathUtils.clamp((LAKE_Y - goldenPeakHeight(wx, wz)) / 3.5, 0, 1)
      depthData.set([Math.round(d * 255), 0, 0, 255], (j * DW + i) * 4)
    }
  const depthMap = new THREE.DataTexture(depthData, DW, DH)
  depthMap.magFilter = depthMap.minFilter = THREE.LinearFilter
  depthMap.needsUpdate = true
  const mesh = new Reflector(geometry, {
    // 倒影分辨率翻倍：512 时拱桥与山的倒影边缘一格格阶梯。
    textureWidth: 1024,
    textureHeight: 1024,
    multisample: 0,
    clipBias: 0.002,
    // Reflector 构造时会用这个选项覆盖 shader 里的 color uniform（缺省 0x7f7f7f 灰）——
    // Codex 第一轮的湖读成"灰泥水"就是因为没传它。
    color: 0x2a879f,
    shader: {
      uniforms: {
        color: { value: new THREE.Color(0x2a879f) },
        tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() },
        uTime: { value: 0 },
        uDay: { value: 1 },
        uDepth: { value: depthMap },
      },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vReflection; varying vec2 waterP;
      #include <logdepthbuf_pars_vertex>
      void main(){vReflection=textureMatrix*vec4(position,1.);waterP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      #include <logdepthbuf_vertex>
      }`,
      fragmentShader: `uniform sampler2D tDiffuse;uniform sampler2D uDepth;uniform vec3 color;uniform float uTime;uniform float uDay;varying vec4 vReflection;varying vec2 waterP;
      #include <logdepthbuf_pars_fragment>
      void main(){
      #include <logdepthbuf_fragment>
      vec4 uv=vReflection;uv.x+=sin(waterP.y*.23+sin(waterP.x*.14)+uTime*.8)*.00016*uv.w;uv.y+=sin(waterP.x*.17+waterP.y*.21+uTime*.6)*.00012*uv.w;
      // 四点柔化：半分辨率倒影直采样时，拱桥的倒影边缘是一格格锯齿。
      vec2 texel=vec2(1.0/1024.0)*uv.w;
      vec3 reflection=(texture2DProj(tDiffuse,uv+vec4(texel.x,texel.y,0,0)).rgb+texture2DProj(tDiffuse,uv+vec4(-texel.x,texel.y,0,0)).rgb
        +texture2DProj(tDiffuse,uv+vec4(texel.x,-texel.y,0,0)).rgb+texture2DProj(tDiffuse,uv+vec4(-texel.x,-texel.y,0,0)).rgb)*0.25;
      // 湖色打底，倒影只淡淡叠一层：权重 0.48 时湖读成一摊灰泥水。
      float glint=.5+.5*sin(waterP.x*.11-waterP.y*.08+uTime*.22);
      vec3 alpineWater=color*(.18+.82*uDay)*mix(vec3(.88,1.03,1.04),vec3(1.06,1.02,.9),glint*.12);
      // 浅水：近岸透出青绿与湖底，倒影也淡一些；最边上一道细白的水线。
      float depth=texture2D(uDepth,waterP/vec2(${LAKE_PLANE.width.toFixed(1)},${LAKE_PLANE.depth.toFixed(1)})+.5).r;
      float shallow=1.-smoothstep(.04,.42,depth);
      vec3 shallowWater=vec3(.36,.70,.66)*(.18+.82*uDay);
      alpineWater=mix(alpineWater,shallowWater,shallow*.75);
      vec3 water=mix(alpineWater,reflection,.36*(1.-.5*shallow));
      water=mix(water,vec3(.86,.94,.92)*(.2+.8*uDay),(1.-smoothstep(.0,.05,depth))*.55);
      gl_FragColor=vec4(water,.95-.15*(1.-smoothstep(.0,.06,depth)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    },
  })
  mesh.rotateX(-Math.PI / 2)
  mesh.position.set(LAKE_PLANE.x, LAKE_Y, LAKE_PLANE.z)
  const material = mesh.material as THREE.ShaderMaterial
  material.transparent = true
  material.depthWrite = false
  mesh.renderOrder = 3
  mesh.name = '湖面'
  mesh.userData.sceneElementId = 'golden-peak-water'
  return { mesh, geometry, material, depthMap }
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
  const clouds = createDistantClouds(root)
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
      clouds.update(ambient)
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
      lake.depthMap.dispose()
      banner.dispose()
      clouds.dispose()
      scenery.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
