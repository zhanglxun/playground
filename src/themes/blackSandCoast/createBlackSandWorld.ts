import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { createBlackSandBasalt } from './blackSandBasalt'
import { createBlackSandFlora } from './blackSandFlora'
import { createBlackSandLava } from './blackSandLavaFx'
import { createCraterLava } from './blackSandCraterLava'
import { readWorldAmbient } from '../shared/softMist'
import { LAVA_VENT } from './blackSandLava'
import { createBlackSandRocks } from './blackSandRocks'
import { createBlackSandDetails } from './blackSandCoastDetails'
import { createBlackSandTrails } from './blackSandTrails'
import { createSurf, shoreCoordinates, SWASH_GLSL } from './blackSandSurf'
import {
  TARN,
  VOLCANO,
  beachWeight,
  blackSandHeight,
  coastEdgeAt,
  columnSink,
  lavaAt,
  shapedRadius,
  tarnRadiusAt,
  volcanoRelief,
  volcanoCoordinates,
  volcanoSurface,
} from './blackSandTerrain'
import { wobble } from '../shared/proceduralMath'

/**
 * 黑沙火山岸的世界（S1 样板：地形 + 海 + 黑沙白浪）。
 *
 * 结构照翡翠孤峰：一份采样地形（陆地、沙滩、海床同一个高度场），一片半透明海面透出海床，
 * 再加贴地的浪带。石柱岬角（S2）、熔岩入海（S3）、岸石与植被在样板通过后再加。
 */

function sampleAxis(): number[] {
  const fine: number[] = []
  for (let v = -180; v <= 180; v += 1.5) fine.push(v)
  const outer: number[] = []
  for (let v = 186; v <= 270; v += 6) outer.push(v)
  return [-860, -380, ...outer.map((v) => -v).reverse(), ...fine, ...outer, 380, 860]
}

/**
 * 色板（2026-10-03 按概念图取色重定）。
 *
 * 上一版把草调成了偏灰的橄榄（0x788552）、浅海调成了灰蓝（0x305b70）、火山压成暗红褐——
 * 绿、蓝、红三种颜色一起往中灰靠，色相对比被抹平，画面就"不亮"。这里的原则：
 * **草是鲜的春绿，浅海是绿松石，火山口沿是亮锈红，黑沙与岸石是真黑**——让颜色之间互相拉开。
 */
const COLOURS = {
  moss: new THREE.Color(0x84a060),
  /** 苔原里偏黄的一档（枯草斑）。 */
  sage: new THREE.Color(0x98a85a),
  scoria: new THREE.Color(0x353333),
  /** 火山渣里偏红褐的一档：中坡色斑。 */
  cinder: new THREE.Color(0x433a3a),
  rust: new THREE.Color(0x7a3e30),
  /** 口沿受光的亮锈红。 */
  rim: new THREE.Color(0xb4523a),
  crater: new THREE.Color(0x2b2422),
  flow: new THREE.Color(0x1f1d1e),
  /** 下坡风化的火山渣：灰褐、比上坡亮，和草的明度接近，山脚就不是一圈焦黑的爪子。 */
  weathered: new THREE.Color(0x6a625a),
  /** 新熔岩：比玄武岩更黑、略带暖。 */
  lava: new THREE.Color(0x1f1c1c),
  basalt: new THREE.Color(0x2a2b2e),
  drySand: new THREE.Color(0x353434),
  wetSand: new THREE.Color(0x1c1c1e),
  shallow: new THREE.Color(0x46b9ad),
  mid: new THREE.Color(0x2a8fb0),
  deep: new THREE.Color(0x165089),
}

const tone = new THREE.Color()

/**
 * 地表颜色；`surface` 回写三个权重（苔原、沙、岩）给着色器做斑驳、沙粒与岩粒。
 *
 * 火山按概念图分三段：下坡苔与火山渣交错（交界用噪声打散，不是一圈等高线）；中坡黑红火山渣，
 * 沟底暗、沟脊亮；上坡到口沿是锈红，口沿一圈最亮，火山口里压暗。三条熔岩舌是近黑的玄武岩。
 */
function terrainColour(
  target: THREE.Color,
  x: number,
  z: number,
  h: number,
  surface: number[],
  volcanic: number[],
) {
  const angle = Math.atan2(z, x)
  const r = shapedRadius(x, z)
  const beach = beachWeight(angle)
  if (h > 0.02) {
    const edge = coastEdgeAt(angle)
    // Rocky shores have grassy shelves and exposed pockets, not a uniform black border.
    // Keep the beach's dry-sand boundary; on rock, vegetation can descend the upper bank.
    const turfReach =
      (1 - beach) * (2.1 + 1.5 * wobble(x, z, 0.16) + 0.7 * wobble(x + 17, z, 0.53)) +
      // 沙滩上缘：草舌一条条伸下沙坡、沙也一小块一小块咬进草地——一条光滑的直线读成"贴上去的"。
      beach * Math.max(-0.6, 0.7 + 1.5 * wobble(x, z, 0.33) + 0.8 * wobble(x + 5, z - 3, 0.85))
    const inland = 1 - THREE.MathUtils.smoothstep(r, edge - 0.6 + turfReach, edge + 1.2 + turfReach)
    const relief = volcanoRelief(x, z)
    const { d: dv, theta } = volcanoCoordinates(x, z)
    tone.copy(COLOURS.moss)
    let rock = 0
    if (relief > 0.15) {
      const { flute, flow } = volcanoSurface(x, z)
      const k = relief / VOLCANO.height
      // 苔线：概念图里苔是**顺着沟一条条往上爬的指状条纹**，沟脊先秃。上一版改成逐像素噪声斑，
      // 读成墨迹 / 烧焦的黑斑。这里沟底（flute < 0）苔线最高能爬到六成山高，沟脊压在两成多；
      // 旧熔岩舌整条是黑的。只加一点低频扰动打散，不要碎斑。
      const mossLine =
        0.19 +
        // 每条沟苔爬得高低不一（按方位的两档低频起伏），整圈指状条纹才不会读成一颗规整的星。
        (0.24 + 0.1 * Math.sin(theta * 5 + 1.3) + 0.07 * Math.sin(theta * 13 - 0.4)) *
          Math.max(0, -flute) ** 1.3 -
        0.02 * Math.max(0, flute) +
        0.05 * Math.sin(theta * 3 + 2.1) -
        0.08 * flow +
        0.04 * wobble(x, z, 0.09)
      // 正值 = 露岩、负值 = 苔，交给着色器在像素里切出干净的边。
      const signed = THREE.MathUtils.clamp((k - mossLine) * 5, -1, 1)
      rock = THREE.MathUtils.smoothstep(signed, -0.3, 0.3)
      const mid = new THREE.Color()
        .copy(COLOURS.scoria)
        .lerp(COLOURS.cinder, 0.35 + 0.3 * wobble(x + 40, z, 0.12))
      // 由下往上：风化灰褐 → 炭灰 → 锈红。
      mid.lerp(COLOURS.weathered, (1 - THREE.MathUtils.smoothstep(k, 0.15, 0.5)) * 0.85)
      // 下半截是黑褐的火山渣，只有上坡到口沿才转锈红：沟脊更红（受光、氧化），沟底更暗。
      // 整座山都是橙色会读成一个陶土堆。
      mid.lerp(COLOURS.rust, THREE.MathUtils.smoothstep(k, 0.6, 0.92) * (0.45 + 0.35 * flute))
      mid.lerp(COLOURS.rim, THREE.MathUtils.smoothstep(k, 0.94, 1) * 0.9)
      mid.multiplyScalar(1 + 0.18 * flute)
      mid.lerp(COLOURS.flow, flow * 0.85)
      mid.lerp(COLOURS.crater, 1 - THREE.MathUtils.smoothstep(dv, VOLCANO.rim * 0.7, VOLCANO.rim))
      // 口沿里面一律是岩。
      const inCrater = 1 - THREE.MathUtils.smoothstep(dv, VOLCANO.rim - 0.5, VOLCANO.rim + 1)
      volcanic.push(mid.r, mid.g, mid.b, Math.max(signed, inCrater * 2 - 1))
      rock = Math.max(rock, inCrater)
    } else volcanic.push(0, 0, 0, -1)
    // 海岸带：沙滩段黑沙（越低越湿越黑），岩岸段玄武岩。
    const sand = new THREE.Color()
      .copy(COLOURS.drySand)
      .lerp(COLOURS.wetSand, 1 - THREE.MathUtils.smoothstep(h, 0.5, 1.6))
    const coast = sand.lerp(COLOURS.basalt, 1 - beach)
    coast.lerp(COLOURS.scoria, (1 - beach) * (0.45 + 0.3 * wobble(x, z, 0.3)))
    target.copy(coast).lerp(tone, inland)
    const lava = lavaAt(x, z)
    target.lerp(COLOURS.lava, lava)
    // 石柱带底下的地面涂成柱缝的暗色：柱子之间留着缝，透过缝看到草绿会读成墙上一块块亮绿三角。
    if (columnSink(x, z) > 0.01) {
      target.copy(COLOURS.basalt).multiplyScalar(0.6)
      surface.push(0, 0, 1, 0)
      return target
    }
    surface.push(
      inland * (1 - rock) * (1 - lava),
      (1 - inland) * beach * (1 - lava),
      Math.max(inland * rock, (1 - inland) * (1 - beach)) * (1 - lava),
      lava,
    )
    return target
  }
  volcanic.push(0, 0, 0, -1)
  surface.push(0, 0, 0, lavaAt(x, z))
  const depth = -h
  return target
    .copy(COLOURS.wetSand)
    .lerp(COLOURS.shallow, THREE.MathUtils.smoothstep(depth, 0, 1.2))
    .lerp(COLOURS.mid, THREE.MathUtils.smoothstep(depth, 1.2, 3.5))
    .lerp(COLOURS.deep, THREE.MathUtils.smoothstep(depth, 3.5, 10))
}

const TERRAIN_GLSL = /* glsl */ `
varying vec3 bsWorld;
varying vec4 bsSurface;
float bsHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bsNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(bsHash(i), bsHash(i + vec2(1, 0)), u.x), mix(bsHash(i + vec2(0, 1)), bsHash(i + vec2(1, 1)), u.x), u.y);
}
// 草丛：约 1 单位一丛的鼓包。颜色与法线凹凸读同一个场，亮处是丛顶、暗处是丛间。
float bsTussock(vec2 p){
  return smoothstep(0.3, 0.75, bsNoise(p * 1.1) * 0.6 + bsNoise(p * 2.6 + 5.0) * 0.4);
}
`

function createTerrain(lavaGlow: { value: number }, clock: { value: number }) {
  const axis = sampleAxis()
  const positions: number[] = [],
    colors: number[] = [],
    surface: number[] = [],
    volcanic: number[] = [],
    shores: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  for (const z of axis)
    for (const x of axis) {
      const h = blackSandHeight(x, z)
      positions.push(x, h, z)
      shores.push(...shoreCoordinates(x, z))
      terrainColour(colour, x, z, h, surface, volcanic)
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
  geometry.setAttribute('shore', new THREE.Float32BufferAttribute(shores, 3))
  geometry.setAttribute('surface', new THREE.Float32BufferAttribute(surface, 4))
  geometry.setAttribute('volcanic', new THREE.Float32BufferAttribute(volcanic, 4))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // 外圈裙边是巨型四边形，插值法线会拉出斜向亮带；那片是平的深海。
  const position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal')
  for (let i = 0; i < normal.count; i++)
    if (Math.abs(position.getX(i)) > 180 || Math.abs(position.getZ(i)) > 180)
      normal.setXYZ(i, 0, 1, 0)

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bsLavaGlow = lavaGlow
    shader.uniforms.bsTime = clock
    shader.vertexShader =
      'attribute vec4 volcanic; varying vec4 bsVolcanic; attribute vec4 surface; attribute vec3 shore; varying vec3 bsShore; varying vec3 bsWorld; varying vec4 bsSurface;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nbsWorld = (modelMatrix * vec4(position, 1.0)).xyz;\nbsSurface = surface; bsShore = shore; bsVolcanic = volcanic;',
      )
    shader.fragmentShader =
      'varying vec4 bsVolcanic; uniform float bsLavaGlow; uniform float bsTime; varying vec3 bsShore;\n' +
      SWASH_GLSL +
      TERRAIN_GLSL +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
        vec2 p = bsWorld.xz;
        vec4 materialSurface = bsSurface;
        // 性能：每一类地表的细节噪声只在该类地表上算（海床占了大半屏，四个权重全是 0）。
        float wetSand = 0.0;
        // —— 火山露岩 ——
        // 顶点里存的是"离苔线多远"的有符号值（线性插值是连续的），像素里加一点噪声再窄窄地切，
        // 苔与岩的边界是干净的指状条纹，不再是三角形斑或墨迹斑。
        // 三档噪声：最低一档把交界推出几个单位的大犬牙（全景看得见），高两档打碎边缘。
        if (bsVolcanic.a > -0.99) {
        float volcanicEdge = bsVolcanic.a + (bsNoise(p * 0.22) - 0.5) * 0.7
          + (bsNoise(p * 0.9 + 3.0) - 0.5) * 0.35 + (bsNoise(p * 3.0) - 0.5) * 0.12;
        float isVolcano = step(-0.99, bsVolcanic.a);
        float bareRock = smoothstep(-0.05, 0.05, volcanicEdge) * isVolcano;
        // 交界内侧一段碎石稀草：草被压暗、发灰，夹着火山渣色斑——苔是一点点爬上去的，
        // 不是一刀切开的。
        float scree = smoothstep(-0.65, -0.02, volcanicEdge) * (1.0 - bareRock) * isVolcano;
        float grit = smoothstep(0.45, 0.7, bsNoise(p * 1.6 + 9.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * vec3(0.78, 0.8, 0.72), bsVolcanic.rgb, grit * 0.7), scree);
        diffuseColor.rgb = mix(diffuseColor.rgb, bsVolcanic.rgb, bareRock);
        materialSurface.x *= 1.0 - bareRock;
        materialSurface.z = max(materialSurface.z, bareRock);
        }
        // —— 苔原 ——
        if (materialSurface.x > 0.001) {
        // 上一版把大块明暗加到 ±26%（读成云影 / 脏污），又把草丛、草叶、花全拿掉——大块糊、
        // 小块平，"苔"就没了。反过来：大块只留 ±8% 的冷暖起伏，细节放回来。
        vec2 turfDomain = p + vec2(bsNoise(p * 0.04), bsNoise(p * 0.035 + 13.0)) * 12.0;
        float patches = bsNoise(turfDomain * 0.05 + 7.0) * 0.6 + bsNoise(turfDomain * 0.16) * 0.4;
        float tussock = bsTussock(p);
        vec3 moss = diffuseColor.rgb * (0.88 + 0.24 * patches) * mix(0.78, 1.14, tussock);
        // 冷暖大色块：苔原不是一种绿，鼠尾草灰绿与偏黄的苔交错成大片，全景才有“拼布”的层次。
        float mosaic = bsNoise(turfDomain * 0.028 + 41.0);
        moss *= mix(vec3(0.9, 1.0, 0.96), vec3(1.1, 1.04, 0.84), smoothstep(0.35, 0.7, mosaic));
        // 枯草偏黄、湿洼偏蓝绿，各占小片。
        float straw = smoothstep(0.62, 0.85, bsNoise(p * 0.07 + 11.0));
        moss = mix(moss, moss * vec3(1.22, 1.1, 0.72), straw * 0.35);
        float damp = smoothstep(0.64, 0.88, bsNoise(p * 0.06 - 4.0));
        moss = mix(moss, moss * vec3(0.78, 0.92, 0.86), damp * 0.35);
        // 苔垫：半个单位大小的圆形深绿 / 亮绿小垫子，拉近读成一簇簇苔，全景读成细腻的颗粒。
        vec2 cushionCell = floor(p * 1.6);
        vec2 cushionOffset = vec2(bsHash(cushionCell), bsHash(cushionCell + 7.7));
        float cushion = 1.0 - smoothstep(0.18, 0.34, length(fract(p * 1.6) - 0.2 - 0.6 * cushionOffset));
        float cushionTone = bsHash(cushionCell + 3.1);
        moss *= 1.0 + cushion * (cushionTone < 0.5 ? -0.11 : 0.07);
        // 花：羽扇豆紫、毛茛黄都是**圆点**（上一版是方块像素才被删掉），只在几片区域出现。
        vec2 flowerCell = floor(p * 2.3);
        vec2 flowerOffset = vec2(bsHash(flowerCell + 1.3), bsHash(flowerCell + 9.1));
        float flowerDot = 1.0 - smoothstep(0.11, 0.2, length(fract(p * 2.3) - 0.2 - 0.6 * flowerOffset));
        float lupineDrift = bsNoise(p * 0.022 + 20.0) * 0.7 + bsNoise(p * 0.07 + 5.0) * 0.3;
        float lupineField = smoothstep(0.56, 0.7, lupineDrift);
        float flowerRoll = bsHash(flowerCell + 5.5);
        // 花带整体带一层淡紫晕（远景读成一片羽扇豆田），近景再由圆点分出一朵朵。
        moss = mix(moss, moss * vec3(1.05, 0.92, 1.14), lupineField * 0.55);
        moss = mix(moss, vec3(0.30, 0.17, 0.62), flowerDot * lupineField * step(0.4, flowerRoll));
        moss = mix(moss, vec3(0.86, 0.78, 0.92), flowerDot * lupineField * step(0.93, flowerRoll));
        moss = mix(moss, vec3(0.85, 0.7, 0.12), flowerDot * step(0.985, flowerRoll));
        // 石南斑块（2026-10-06）：开场镜头拉近后，中间一大片苔原读成一块平绿布。北方苔原
        // 本来是拼布——岩高兰的深橄榄一片、枯草与百里香的黄绿带粉紫碎花一片。只上色，
        // 不动高度，可建面不受影响。第一版斑块太大、太灰、边缘太软，读成贴上去的污渍；
        // 现在块小一半、色差压到两成以内，边缘跟着草丛起伏走，是一丛一丛长出来的边。
        vec2 heathDomain = p + vec2(bsNoise(p * 0.12 + 3.0), bsNoise(p * 0.11 - 6.0)) * 6.0;
        float ragged = 0.16 * (tussock - 0.5);
        float crowberry = smoothstep(0.64, 0.69, bsNoise(heathDomain * 0.09 + 31.0) + ragged);
        float thyme = smoothstep(0.66, 0.71, bsNoise(heathDomain * 0.11 - 17.0) + ragged) * (1.0 - crowberry);
        moss = mix(moss, moss * vec3(0.8, 0.8, 0.62), crowberry * 0.75);
        vec3 dry = moss * vec3(1.1, 1.05, 0.8);
        dry = mix(dry, vec3(0.66, 0.36, 0.58), flowerDot * step(0.4, flowerRoll) * 0.85);
        moss = mix(moss, dry, thyme * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, moss, materialSurface.x);
        }
        // —— 黑沙 ——
        if (materialSurface.y > 0.001) {
        float grain = bsHash(floor(p * 7.0)) * 0.6 + bsNoise(p * 1.3) * 0.4;
        float ripple = sin(bsWorld.x * 0.9 + sin(bsWorld.z * 0.35) * 2.0) * 0.5 + 0.5;
        vec3 sand = diffuseColor.rgb * (0.93 + 0.1 * grain + 0.025 * ripple);
        wetSand = swashWet(bsShore, bsTime);
        sand *= mix(1.0, 0.68, wetSand);
        diffuseColor.rgb = mix(diffuseColor.rgb, sand, materialSurface.y);
        }
        // —— 火山渣与岩面 ——
        if (materialSurface.z > 0.001) {
        float cinders = bsNoise(p * 2.2) * 0.55 + bsHash(floor(p * 5.0)) * 0.45;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.93 + 0.14 * cinders), materialSurface.z);
        }
        // —— 新熔岩 ——
        if (materialSurface.w > 0.001) {
        // 绳状旋纹：以熔岩来处为心的一圈圈弧（往下游凸），再用噪声扭一扭。
        float ropes = sin(length(p - vec2(${LAVA_VENT[0].toFixed(1)}, ${LAVA_VENT[1].toFixed(1)})) * 3.1 + bsNoise(p * 0.45) * 5.0);
        float folds = 0.95 + 0.38 * smoothstep(-0.4, 0.9, ropes) + 0.1 * bsNoise(p * 3.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * folds, materialSurface.w);
        }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.28, wetSand * materialSurface.y);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
        // 熔岩地的裂缝：细细的亮橙线，白天几乎看不见，夜里透出来。
        if (materialSurface.w > 0.001) {
          float crackField = abs(bsNoise(bsWorld.xz * 0.34) - 0.5) + abs(bsNoise(bsWorld.xz * 0.9 + 7.0) - 0.5) * 0.45;
          float crack = 1.0 - smoothstep(0.012, 0.045, crackField);
          totalEmissiveRadiance += vec3(0.014, 0.021, 0.033) * materialSurface.w * bsLavaGlow * (0.7 + 0.3 * bsNoise(bsWorld.xz * 0.5));
          // 夜里写到 HDR（2026-12-16 泛光轮：1.2 → 2.6），泛光把裂缝晕成一张发光的网。
          totalEmissiveRadiance += vec3(1.0, 0.36, 0.06) * crack * materialSurface.w * (0.06 + 2.6 * bsLavaGlow);
        }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
        // 草丛起伏：只改光照法线、不改地面高度（可建面必须正好在 groundSurfaceY）。
        {
          vec2 q = bsWorld.xz;
          float e = 0.18;
          vec3 world = vec3(0.0);
          if (materialSurface.x > 0.001) {
            float c0 = bsTussock(q);
            vec3 bump = vec3(-(bsTussock(q + vec2(e, 0.0)) - c0) / e, 0.0, -(bsTussock(q + vec2(0.0, e)) - c0) / e);
            world += bump * 0.075 * materialSurface.x;
          }
          // 面法线用的屏幕导数必须在分支外取（导数在分支里未定义）。
          vec3 facetNormal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          if (materialSurface.z > 0.001) {
            float cinderBump = bsNoise(q * 2.2);
            vec3 rockBump = vec3(-(bsNoise((q + vec2(e, 0.0)) * 2.2) - cinderBump) / e, 0.0, -(bsNoise((q + vec2(0.0, e)) * 2.2) - cinderBump) / e);
            // Exposed rock uses its triangle plane, as on Jade Peak; turf stays smooth.
            normal = normalize(mix(normal, facetNormal, materialSurface.z * 0.85));
            world += rockBump * 0.03 * materialSurface.z;
          }
          if (materialSurface.w > 0.001) {
            float rope = cos(length(q - vec2(${LAVA_VENT[0].toFixed(1)}, ${LAVA_VENT[1].toFixed(1)})) * 3.1 + bsNoise(q * 0.45) * 5.0);
            vec2 direction = normalize(q - vec2(${LAVA_VENT[0].toFixed(1)}, ${LAVA_VENT[1].toFixed(1)}) + 0.001);
            world += vec3(direction.x, 0.0, direction.y) * rope * materialSurface.w * 0.32;
          }
          normal = normalize(normal + (viewMatrix * vec4(world, 0.0)).xyz);
        }`,
        )
  }
  material.customProgramCacheKey = () => 'black-sand-terrain-v14'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = '黑沙火山岸 · 苔原、火山、黑沙滩与海床'
  mesh.userData.sceneElementId = 'black-sand-terrain'
  return { mesh, geometry, material }
}

/** 半透明海面：俯视透出海床，低角度时菲涅尔项读成水面。北大西洋的冷青灰。 */
function createSea(clock: { value: number }) {
  // Bathymetry comes from the same height field as the visible seabed.
  const depthSize = 256
  const depthPixels = new Uint8Array(depthSize * depthSize * 4)
  for (let z = 0; z < depthSize; z++)
    for (let x = 0; x < depthSize; x++) {
      const depth = Math.max(
        0,
        -blackSandHeight(
          -220 + ((x + 0.5) / depthSize) * 440,
          -220 + ((z + 0.5) / depthSize) * 440,
        ),
      )
      const i = (z * depthSize + x) * 4
      depthPixels[i] = Math.round(Math.min(1, depth / 16) * 255)
      depthPixels[i + 3] = 255
    }
  const depthTexture = new THREE.DataTexture(depthPixels, depthSize, depthSize, THREE.RGBAFormat)
  depthTexture.minFilter = depthTexture.magFilter = THREE.LinearFilter
  depthTexture.needsUpdate = true
  const geometry = new THREE.PlaneGeometry(5200, 5200)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    color: 0x397294,
    transparent: true,
    depthWrite: false,
    // 0.32 时太阳高光是一条条锐利的亮线；0.55 是一片柔和的日光反射。
    roughness: 0.55,
    metalness: 0.06,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.seaTime = clock
    shader.uniforms.seaDepth = { value: depthTexture }
    shader.vertexShader =
      'varying vec3 seaWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nseaWorld = (modelMatrix * vec4(position, 1.0)).xyz;',
      )
    shader.fragmentShader =
      'uniform float seaTime; uniform sampler2D seaDepth; varying vec3 seaWorld;\n' +
      SWASH_GLSL +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          // 海面起伏：两层方向、尺度各不相同的噪声，缓慢漂移，求梯度得法线。
          // 上一版是三道固定方向的正弦波（主波长约 26 单位）：镜头朝着太阳时，高光沿着每道
          // 波峰排成一行行规则的白条纹，铺满整片外海。噪声没有周期，就不会排成格子。
          float near = 1.0 - smoothstep(260.0, 500.0, length(seaWorld.xz));
          // 一个像素覆盖的海面越大（镜头拉远），起伏越弱：细波纹在一个像素里平均掉，
          // 留着就是闪烁和摩尔纹。
          float footprint = max(fwidth(seaWorld.x), fwidth(seaWorld.z));
          float detail = 1.0 - smoothstep(0.6, 2.4, footprint);
          vec2 pA = mat2(0.83, -0.56, 0.56, 0.83) * seaWorld.xz * 0.075 + vec2(seaTime * 0.05, seaTime * 0.02);
          vec2 pB = mat2(0.42, 0.91, -0.91, 0.42) * seaWorld.xz * 0.19 - vec2(seaTime * 0.04, -seaTime * 0.07);
          float e = 0.35;
          float hA = surfNoise(pA), hB = surfNoise(pB);
          vec2 gA = vec2(surfNoise(pA + vec2(e, 0.0)) - hA, surfNoise(pA + vec2(0.0, e)) - hA) / e;
          vec2 gB = vec2(surfNoise(pB + vec2(e, 0.0)) - hB, surfNoise(pB + vec2(0.0, e)) - hB) / e;
          // 链式法则把噪声空间的梯度转回世界（旋转的转置 × 缩放）。
          vec2 grad = transpose(mat2(0.83, -0.56, 0.56, 0.83)) * gA * 0.075 * 0.9
            + transpose(mat2(0.42, 0.91, -0.91, 0.42)) * gB * 0.19 * 0.25 * detail;
          // 离岛越远越平静：远海只剩极轻的起伏，日光反射是一片柔光，不是满海的碎亮纹。
          float calm = 1.0 - 0.75 * smoothstep(120.0, 320.0, length(seaWorld.xz));
          normal = normalize(normal + mat3(viewMatrix) * vec3(-grad.x, 0.0, -grad.y) * 0.75 * calm * near);`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float facing = clamp(abs(normalize(cameraPosition - seaWorld).y), 0.0, 1.0);
          float grazing = pow(1.0 - facing, 2.0);
          float edge = 1.0 - smoothstep(560.0, 780.0, max(abs(seaWorld.x), abs(seaWorld.z)));
          float depth = texture2D(seaDepth, (seaWorld.xz + 220.0) / 440.0).r * 16.0;
          float absorption = 1.0 - exp(-depth * 0.22);
          float seaPatch = surfNoise(seaWorld.xz * vec2(0.035, 0.06) + vec2(seaTime * 0.009, 0.0));
          float ripples = surfNoise(seaWorld.xz * vec2(0.22, 0.85) + vec2(seaTime * 0.035, -seaTime * 0.05));
          // 水色随水深：浅礁上是透亮的绿松石，陆架外落到深蓝。整片一个蓝（上一版）就没有光环。
          vec3 shallowTint = vec3(0.09, 0.46, 0.45);
          vec3 deepTint = vec3(0.012, 0.09, 0.24);
          diffuseColor.rgb = mix(shallowTint, deepTint, smoothstep(0.08, 0.85, absorption));
          diffuseColor.rgb *= 0.92 + 0.1 * seaPatch + 0.07 * ripples;
          diffuseColor.a = mix(0.3, 0.95, max(absorption, grazing * 0.8)) * edge;`,
        )
  }
  material.customProgramCacheKey = () => 'black-sand-sea-v5'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = -0.02
  mesh.renderOrder = 3
  mesh.name = '半透明海面'
  mesh.userData.sceneElementId = 'black-sand-water'
  return { mesh, geometry, material, depthTexture }
}

/**
 * 小湖的水面：一片不规则圆盘，略大于水线，边缘埋进湖岸的土里，所以不用精确裁边。
 * 中心深、边上浅一档；高光很低，北方的静水是暗的、映着天。
 */
function createTarn() {
  const segments = 40
  const positions = [TARN.x, TARN.water, TARN.z],
    colors: number[] = []
  const deep = new THREE.Color(0x1d4450),
    shallow = new THREE.Color(0x3f7378)
  colors.push(deep.r, deep.g, deep.b)
  const indices: number[] = []
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    const radius = tarnRadiusAt(angle)
    positions.push(TARN.x + Math.cos(angle) * radius, TARN.water, TARN.z + Math.sin(angle) * radius)
    colors.push(shallow.r, shallow.g, shallow.b)
    indices.push(0, 1 + ((i + 1) % segments), 1 + i)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.18,
    metalness: 0.15,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = '苔原小湖'
  mesh.receiveShadow = true
  return { mesh, geometry, material }
}

export function createBlackSandWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '黑沙火山岸'
  const clock = { value: 0 }
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  const sea = createSea(clock)
  const surf = createSurf(clock)
  const lava = createBlackSandLava(clock)
  for (const part of [createTerrain(lava.glow, clock), sea, surf, createTarn()]) {
    root.add(part.mesh)
    geometries.push(part.geometry)
    materials.push(part.material)
  }
  const basalt = createBlackSandBasalt(surf.material)
  root.add(basalt.group)
  const flora = createBlackSandFlora()
  root.add(flora.group)
  const rocks = createBlackSandRocks(clock)
  root.add(rocks.group)
  root.add(lava.group)
  const crater = createCraterLava()
  root.add(crater.group)
  const details = createBlackSandDetails(definition)
  root.add(...details.roots)
  const trails = createBlackSandTrails(definition)
  trails.group.userData.sceneElementId = 'black-sand-trails'
  root.add(trails.group)
  const summit = new THREE.Group()
  summit.name = '火山口'
  placeLandmark(summit, definition, 'black-sand-volcano')
  root.add(summit)

  let disposed = false
  /**
   * 泛光（2026-12-16 视觉轮，参照 volcano-run 的 HDR + 多级泛光思路自写）：只在夜里开。
   * 白天被太阳照亮的白色表面在线性 HDR 里能到 2～3，所以阈值随天色从 4 降到 1——
   * 黄昏时只有熔岩够亮，全黑时连熔岩映红的烟和岩也带一点晕。
   */
  const glow = { strength: 0, threshold: 4, radius: 0.55 }
  return {
    root,
    glow,
    update(time) {
      if (disposed || !Number.isFinite(time)) return
      clock.value = time
      // 夜色：日照一弱熔岩就亮起来（黄昏已经看得见），全黑时最亮。
      const night = 1 - THREE.MathUtils.smoothstep(readWorldAmbient(root).daylight, 0.3, 0.8)
      lava.update(time, night)
      crater.update(time, night)
      glow.strength = 0.95 * night * night
      // 黄昏日照仍强（白色表面线性亮度 ~2.3），阈值要等天真黑下来才降。
      glow.threshold = THREE.MathUtils.lerp(4, 1.05, THREE.MathUtils.smoothstep(night, 0.3, 1))
      details.update(night)
    },
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      sea.depthTexture.dispose()
      rocks.dispose()
      basalt.dispose()
      flora.dispose()
      lava.dispose()
      crater.dispose()
      details.dispose()
      trails.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
