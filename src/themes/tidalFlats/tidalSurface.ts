import * as THREE from 'three'

import { smoothstep, wobble } from '../shared/proceduralMath'
import { TIDE_GLSL, type TideState } from './tidalTide'
import {
  CREEK_AREA,
  HIGH_TIDE,
  LOW_TIDE,
  flatU,
  flatUndulation,
  marshEnd,
  shoreAt,
  tidalCreeks,
  tidalHeight,
  zoneWeights,
} from './tidalTerrain'

/**
 * 潮汐滩涂的地表：一张采样网格 + 一个着色器。
 *
 * 顶点色只负责"干的时候是什么颜色"（分区、盐沼的老嫩渐变、泥的冷暖斑），所有跟潮水有关的
 * 东西——湿痕、积水、白沫、天色倒影、水光闪点——都在着色器里由 `TideState` 实时算出来。
 *
 * 色板见设计稿 §4：泥沙浊水是 60% 的低饱和暖灰褐，天色倒影与高地草绿 30%，盐沼绯红 10%。
 * 明度是骨架：湿泥最暗、干泥与沙居中、倒影与积水最亮。
 */

const C = {
  grass: new THREE.Color(0x7f9a5c),
  grassDry: new THREE.Color(0x98a265),
  stone: new THREE.Color(0x8d8a82),
  reed: new THREE.Color(0xc6a76a),
  marshGreen: new THREE.Color(0x6f8a4c),
  suaedaOld: new THREE.Color(0x77294a),
  suaeda: new THREE.Color(0xa3303a),
  suaedaYoung: new THREE.Color(0xc4573c),
  mud: new THREE.Color(0x9e8e7a),
  mudCool: new THREE.Color(0x908676),
  sand: new THREE.Color(0xd8c8a6),
  rock: new THREE.Color(0x7d756c),
  seabed: new THREE.Color(0x5d5a4c),
}

/** 盐沼横向的颜色：海堤脚是芦苇的稻草金，往外经一窄条绿，转紫红、绯红，最外缘是橙红的嫩梢。 */
function marshColour(target: THREE.Color, x: number, z: number): THREE.Color {
  const s = shoreAt(x, z)
  const t = THREE.MathUtils.clamp((s - 4) / (marshEnd(x) - 4), 0, 1)
  // 每段交界都用噪声推开几个单位，不出现平行于海堤的等高线。
  const n = 0.06 * wobble(x * 1.4, z, 0.19) + 0.04 * wobble(x, z * 1.3, 0.47)
  const k = t + n
  target.copy(C.reed)
  target.lerp(C.marshGreen, smoothstep(k, 0.12, 0.2))
  target.lerp(C.suaedaOld, smoothstep(k, 0.22, 0.32))
  target.lerp(C.suaeda, smoothstep(k, 0.38, 0.6))
  target.lerp(C.suaedaYoung, smoothstep(k, 0.82, 1.0))
  return target
}

const tmp = new THREE.Color()

function surfaceColour(target: THREE.Color, x: number, z: number, h: number) {
  const w = zoneWeights(x, z)
  target.setRGB(0, 0, 0)
  const add = (colour: THREE.Color, k: number) => {
    if (k <= 0) return
    target.r += colour.r * k
    target.g += colour.g * k
    target.b += colour.b * k
  }
  add(tmp.copy(C.grass).lerp(C.grassDry, smoothstep(wobble(x, z, 0.031), 0.2, 0.9) * 0.6), w.upland)
  add(C.stone, w.revetment)
  add(marshColour(tmp, x, z), w.marsh)
  // 泥：大块冷暖斑（靠岸的偏暖、外段偏冷），±5% 以内，远看是一张有呼吸的灰褐。
  const u = flatU(x, z)
  add(
    tmp
      .copy(C.mud)
      .lerp(C.mudCool, THREE.MathUtils.clamp(u * 0.9 + 0.25 * wobble(x + 9, z, 0.023), 0, 1)),
    w.mud,
  )
  add(C.sand, w.sand)
  add(C.rock, w.rock)
  const total = w.upland + w.revetment + w.marsh + w.mud + w.sand + w.rock
  if (total > 0) target.multiplyScalar(1 / total)
  // 外海的海床：只透过深水看到一点，压成暗橄榄。
  if (h < LOW_TIDE - 0.5) target.lerp(C.seabed, smoothstep(LOW_TIDE - 0.5 - h, 0, 3))
  return { w, u }
}

function sampleAxis(
  fine: readonly [number, number, number][],
  coarse: readonly number[],
): number[] {
  const values = new Set<number>(coarse)
  for (const [from, to, step] of fine)
    for (let v = from; v <= to + 1e-6; v += step) values.add(Math.round(v * 1000) / 1000)
  return [...values].sort((a, b) => a - b)
}

const TERRAIN_GLSL = /* glsl */ `
varying vec3 tfWorld;
varying vec4 tfZoneA;
varying vec4 tfZoneB;
uniform sampler2D tfCreek;
uniform float tfTime;
uniform vec3 tfMirror;
uniform vec3 tfSunDir;
uniform vec3 tfSunColor;
uniform float tfGlint;
float tfHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tfNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(tfHash(i), tfHash(i + vec2(1, 0)), u.x), mix(tfHash(i + vec2(0, 1)), tfHash(i + vec2(1, 1)), u.x), u.y);
}
// 研究报告 §5：同一张噪声用两种缩放、两个旋转角各采一次再混合，去掉平铺感。
float tfDual(vec2 p, float scale){
  vec2 a = mat2(0.8, -0.6, 0.6, 0.8) * p * scale;
  vec2 b = mat2(0.36, 0.93, -0.93, 0.36) * p * scale * 0.39 + 17.0;
  return tfNoise(a) * 0.55 + tfNoise(b) * 0.45;
}
// 沙纹：不对称的波痕（迎水坡缓、背水坡陡），方向被低频噪声扭弯。
float tfRipple(vec2 p){
  float warp = tfNoise(p * 0.18) * 3.0 + tfNoise(p * 0.5 + 9.0) * 0.8;
  float phase = fract((p.x * 0.42 + p.y * 1.25) * 1.1 + warp);
  return smoothstep(0.0, 0.72, phase) * (1.0 - smoothstep(0.72, 1.0, phase));
}
// 碱蓬簇：约 0.8 单位一丛的圆垫。
float tfClump(vec2 p){
  vec2 cell = floor(p * 1.25);
  vec2 centre = 0.25 + 0.5 * vec2(tfHash(cell), tfHash(cell + 4.7));
  float r = 0.28 + 0.16 * tfHash(cell + 2.3);
  return 1.0 - smoothstep(r * 0.55, r, length(fract(p * 1.25) - centre));
}
`

export interface TidalSurface {
  mesh: THREE.Mesh
  geometry: THREE.BufferGeometry
  material: THREE.MeshStandardMaterial
  creekTexture: THREE.DataTexture
  update(state: TideState, time: number): void
}

export function createTidalSurface(): TidalSurface {
  // 高地是平的、远处是海，只有盐沼到外缘沙脊需要细网格（潮沟壁要采得到）。
  const xs = sampleAxis(
    [
      [-266, -190, 2],
      [-190, 190, 1.35],
      [190, 266, 2],
    ],
    [-860, -560, -420, -330, 330, 420, 560, 860],
  )
  const zs = sampleAxis(
    [
      [-236, -128, 6],
      [-128, -100, 3],
      [-100, -90, 1.5],
      [-90, 64, 1],
      [64, 108, 1.5],
      // 外海海床被几乎不透明的浊水盖住，网格可以很粗。
      [108, 196, 4],
    ],
    [-860, -520, -380, -300, 240, 300, 380, 860],
  )
  const positions: number[] = [],
    colors: number[] = [],
    zoneA: number[] = [],
    zoneB: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  for (const z of zs)
    for (const x of xs) {
      const h = tidalHeight(x, z)
      positions.push(x, h, z)
      const { w, u } = surfaceColour(colour, x, z, h)
      colors.push(colour.r, colour.g, colour.b)
      // 积水洼：泥滩起伏的洼处，退潮后存一汪水。
      const pool = w.mud * smoothstep(-flatUndulation(x, z), 0.05, 0.12) * smoothstep(u, 0.08, 0.2)
      zoneA.push(w.upland, w.revetment, w.marsh, w.rock)
      zoneB.push(w.mud, w.sand, THREE.MathUtils.clamp(u, -1, 2), pool)
    }
  const nx = xs.length
  for (let row = 0; row < zs.length - 1; row++)
    for (let col = 0; col < nx - 1; col++) {
      const a = row * nx + col,
        b = a + 1,
        c = a + nx,
        d = c + 1
      if ((row + col) % 2) indices.push(a, c, d, a, d, b)
      else indices.push(a, c, b, b, c, d)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('zoneA', new THREE.Float32BufferAttribute(zoneA, 4))
  geometry.setAttribute('zoneB', new THREE.Float32BufferAttribute(zoneB, 4))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // 外圈巨型四边形插值出的法线会拉出斜向亮带；那里是平的高地或深海。
  const position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal')
  for (let i = 0; i < normal.count; i++)
    if (Math.abs(position.getX(i)) > 270 || position.getZ(i) > 200 || position.getZ(i) < -240)
      normal.setXYZ(i, 0, 1, 0)

  // 潮沟图：R = 沟心剖面，G = 两岸湿泥带。细沟（几何采不到的）全靠它画出来。
  const { field } = tidalCreeks()
  const pixels = new Uint8Array(field.width * field.height * 4)
  for (let i = 0; i < field.width * field.height; i++) {
    pixels[i * 4] = Math.round(field.core[i]! * 255)
    pixels[i * 4 + 1] = Math.round(field.bank[i]! * 255)
    pixels[i * 4 + 3] = 255
  }
  const creekTexture = new THREE.DataTexture(pixels, field.width, field.height, THREE.RGBAFormat)
  creekTexture.minFilter = THREE.LinearFilter
  creekTexture.magFilter = THREE.LinearFilter
  creekTexture.wrapS = creekTexture.wrapT = THREE.ClampToEdgeWrapping
  creekTexture.needsUpdate = true

  const uniforms = {
    tfTide: { value: 0 },
    tfTheta: { value: 0 },
    tfTime: { value: 0 },
    tfCreek: { value: creekTexture },
    tfMirror: { value: new THREE.Color() },
    tfSunDir: { value: new THREE.Vector3(0, 1, 0) },
    tfSunColor: { value: new THREE.Color() },
    tfGlint: { value: 0 },
  }
  const creekMin = `vec2(${CREEK_AREA.minX.toFixed(1)}, ${CREEK_AREA.minZ.toFixed(1)})`
  const creekSize = `vec2(${(CREEK_AREA.maxX - CREEK_AREA.minX).toFixed(1)}, ${(CREEK_AREA.maxZ - CREEK_AREA.minZ).toFixed(1)})`

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      'attribute vec4 zoneA; attribute vec4 zoneB; varying vec3 tfWorld; varying vec4 tfZoneA; varying vec4 tfZoneB;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntfWorld = (modelMatrix * vec4(position, 1.0)).xyz; tfZoneA = zoneA; tfZoneB = zoneB;',
      )
    shader.fragmentShader =
      TIDE_GLSL +
      TERRAIN_GLSL +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
        vec2 p = tfWorld.xz;
        float y = tfWorld.y;
        float upland = tfZoneA.x, revet = tfZoneA.y, marsh = tfZoneA.z, rock = tfZoneA.w;
        float mud = tfZoneB.x, sand = tfZoneB.y, flatPos = tfZoneB.z, pool = tfZoneB.w;
        vec2 creekUv = (p - ${creekMin}) / ${creekSize};
        vec4 creek = texture2D(tfCreek, creekUv);
        float inside = step(0.0, creekUv.x) * step(creekUv.x, 1.0) * step(0.0, creekUv.y) * step(creekUv.y, 1.0);
        float core = creek.r * inside * (mud + sand + marsh);
        float bank = creek.g * inside * (mud + sand + marsh);
        float tfDepth = tfTide - y;
        // —— 湿痕：这一点露出水面多久了（潮相弧度），解析地算，不回读纹理 ——
        float exposed = tfExposedFor(y);
        float wet = tfDepth > 0.0 ? 1.0 : exp(-exposed / 0.42);
        // 外段泥滩永远是湿的（每天只晒几个小时）；沟两岸一圈也总是湿的。
        float lowFlat = 1.0 - smoothstep(0.0, 1.25, y - ${LOW_TIDE.toFixed(3)});
        wet = max(wet, (mud + sand * 0.6) * (0.12 + 0.3 * lowFlat));
        wet = max(wet, bank * 0.75 * (mud + sand));
        // 积水：潮沟里留着的一线水、泥滩洼处的水洼。只在露出水面时算（水下由海面负责）。
        // 潮沟与水洼分开算：2026-12-01 第三轮验收，潮沟里的积水和水洼一样强地映天色，
        // 一条条细沟读成发白的亮线。真实的潮沟退潮后积的是一线浑水，比两岸的湿泥还暗，
        // 只隐约透一点天光；明亮的天色倒影只留给开阔的水洼。
        float exposedNow = step(tfDepth, 0.0) * (1.0 - smoothstep(${HIGH_TIDE.toFixed(2)} - 0.1, ${HIGH_TIDE.toFixed(2)} + 0.15, y));
        float creekWater = smoothstep(0.35, 0.75, core) * exposedNow;
        float poolWater = pool * smoothstep(0.4, 0.62, tfDual(p, 0.09) + pool * 0.4) * exposedNow;
        // 刚退潮时水洼是满的，晒久了缩小（水洼边缘往里收）。
        poolWater *= smoothstep(0.0, 0.25, 1.0 - exposed / 3.2 + poolWater * 0.4);
        float standing = max(creekWater, poolWater);
        // —— 泥 ——
        if (mud > 0.001) {
          float mottle = tfDual(p, 0.35);
          float fine = tfNoise(p * 3.1);
          // 研究报告 §5 的"假侧光"：取噪声梯度朝一个固定方向点乘，平光下也有起伏。
          float gx = tfDual(p + vec2(0.3, 0.0), 0.35) - mottle;
          float gz = tfDual(p + vec2(0.0, 0.3), 0.35) - mottle;
          float sideLight = clamp(dot(vec2(gx, gz), vec2(0.95, -0.7)) * 4.0, -0.5, 0.5);
          vec3 m = diffuseColor.rgb * (0.94 + 0.1 * mottle + 0.04 * fine + 0.08 * sideLight);
          // 细流纹：外段泥滩上顺坡的一道道浅沟，水从这里汇进潮沟。
          float rill = abs(tfNoise(vec2(p.x * 0.95, p.y * 0.07) + tfNoise(p * 0.11) * 2.0) - 0.5);
          float rills = (1.0 - smoothstep(0.012, 0.05, rill)) * smoothstep(0.25, 0.55, flatPos) * (1.0 - core);
          m *= 1.0 - 0.18 * rills;
          // 蟹洞：靠岸的上段泥滩，一个个小黑点。
          vec2 holeCell = floor(p * 1.7);
          vec2 holeCentre = 0.2 + 0.6 * vec2(tfHash(holeCell + 1.7), tfHash(holeCell + 8.3));
          float hole = (1.0 - smoothstep(0.035, 0.07, length(fract(p * 1.7) - holeCentre)))
            * step(0.55, tfHash(holeCell + 3.9)) * (1.0 - smoothstep(0.08, 0.38, flatPos));
          m *= 1.0 - 0.55 * hole;
          diffuseColor.rgb = mix(diffuseColor.rgb, m, mud);
        }
        // —— 沙脊 ——
        if (sand > 0.001) {
          float ripple = tfRipple(p);
          vec3 sd = diffuseColor.rgb * (0.9 + 0.16 * ripple + 0.05 * tfHash(floor(p * 6.0)));
          // 波痕槽里存着水，是暗的。
          sd *= 1.0 - 0.12 * (1.0 - ripple) * wet;
          diffuseColor.rgb = mix(diffuseColor.rgb, sd, sand);
        }
        // —— 盐沼：一丛丛碱蓬，丛间露出湿泥 ——
        if (marsh > 0.001) {
          float clump = tfClump(p);
          float patchy = tfDual(p, 0.12);
          vec3 tuft = diffuseColor.rgb * (0.88 + 0.28 * clump + 0.12 * patchy);
          // 丛间的泥：越靠泥滩一侧，丛越稀、泥露得越多。
          float sparse = smoothstep(0.55, 1.0, marsh) ;
          vec3 gap = vec3(0.30, 0.26, 0.23);
          tuft = mix(gap, tuft, clamp(clump * 1.4 + sparse * 0.55 + patchy * 0.25, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, tuft, marsh);
        }
        // —— 海堤块石：错缝砌，勾缝暗 ——
        if (revet > 0.001) {
          float row = floor(y / 0.34);
          float colIdx = floor((p.x + row * 0.55) / 0.95);
          vec2 inStone = vec2(fract((p.x + row * 0.55) / 0.95), fract(y / 0.34));
          float joint = 1.0 - smoothstep(0.03, 0.09, min(min(inStone.x, 1.0 - inStone.x), min(inStone.y, 1.0 - inStone.y) * 0.6));
          vec3 stone = diffuseColor.rgb * (0.86 + 0.24 * tfHash(vec2(row, colIdx)));
          stone *= 1.0 - 0.45 * joint;
          diffuseColor.rgb = mix(diffuseColor.rgb, stone, revet);
        }
        // —— 高地：草的冷暖斑 ——
        if (upland > 0.001) {
          float g = tfDual(p, 0.08);
          vec3 grass = diffuseColor.rgb * (0.92 + 0.14 * g) * mix(vec3(0.96, 1.0, 0.98), vec3(1.05, 1.02, 0.9), smoothstep(0.4, 0.8, tfNoise(p * 0.03)));
          // 草丛斑：约 0.7 单位一丛的深浅（拉近读成一簇簇草，远看是细颗粒）。
          vec2 tuftCell = floor(p * 1.4);
          vec2 tuftCentre = 0.25 + 0.5 * vec2(tfHash(tuftCell + 2.3), tfHash(tuftCell + 6.1));
          float tuft = 1.0 - smoothstep(0.2, 0.42, length(fract(p * 1.4) - tuftCentre));
          grass *= 1.0 + (tfHash(tuftCell + 4.4) < 0.5 ? -0.07 : 0.05) * tuft;
          // 野花：白三叶与蒲公英黄，都是小圆点，只在几片区域里成片出现（宁少勿多）。
          vec2 flowerCell = floor(p * 2.6);
          vec2 flowerCentre = 0.2 + 0.6 * vec2(tfHash(flowerCell + 1.3), tfHash(flowerCell + 9.1));
          float flowerDot = 1.0 - smoothstep(0.08, 0.15, length(fract(p * 2.6) - flowerCentre));
          float meadow = smoothstep(0.58, 0.72, tfNoise(p * 0.025 + 20.0) * 0.7 + tfNoise(p * 0.08) * 0.3);
          float roll = tfHash(flowerCell + 5.5);
          grass = mix(grass, vec3(0.86, 0.86, 0.8), flowerDot * meadow * step(0.62, roll));
          grass = mix(grass, vec3(0.88, 0.7, 0.16), flowerDot * meadow * step(0.9, roll) * step(roll, 0.97));
          diffuseColor.rgb = mix(diffuseColor.rgb, grass, upland);
        }
        // —— 礁石：高潮线以下是深色水渍、藤壶白点；以上有一点橙黄地衣 ——
        if (rock > 0.001) {
          vec3 r = diffuseColor.rgb * (0.86 + 0.24 * tfNoise(p * 1.4));
          float below = 1.0 - smoothstep(${HIGH_TIDE.toFixed(2)} - 0.05, ${HIGH_TIDE.toFixed(2)} + 0.25, y);
          r = mix(r, r * vec3(0.5, 0.52, 0.46), below);
          vec2 bc = floor(p * 5.0);
          float barnacle = (1.0 - smoothstep(0.08, 0.16, length(fract(p * 5.0) - 0.5))) * step(0.6, tfHash(bc)) * below * (1.0 - smoothstep(0.0, 0.6, tfDepth));
          r = mix(r, vec3(0.8, 0.78, 0.72), barnacle * 0.7);
          float lichen = smoothstep(0.62, 0.72, tfNoise(p * 0.9 + 4.0)) * (1.0 - below);
          r = mix(r, vec3(0.75, 0.55, 0.2), lichen * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, r, rock);
        }
        // —— 潮沟：沟底最暗，两岸一圈湿泥 ——
        diffuseColor.rgb *= 1.0 - 0.16 * bank;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.185, 0.17), smoothstep(0.15, 0.9, core) * 0.6);
        // —— 湿：明度压到 55%，略偏冷（设计稿 §4.2 干泥 → 湿泥）——
        float wetSurface = wet * (mud + sand + rock + marsh * 0.5 + revet * 0.6);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.68, 0.69, 0.72), wetSurface);
        // 积水本身：映天的薄水，颜色往天色靠，泥色压下去。
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, poolWater);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.125, 0.11), creekWater * 0.8);
        // —— 白沫线：涨潮推进的水线一圈蕾丝；退潮后留下几道正在消散的残迹 ——
        float lace = tfNoise(p * 1.9 + vec2(tfTime * 0.15, -tfTime * 0.1)) * 0.6 + tfNoise(p * 5.3 - tfTime * 0.2) * 0.4;
        float lineOffset = (tfDepth - 0.012) / 0.022;
        float waterline = exp(-lineOffset * lineOffset);
        float rising = 1.0 - smoothstep(0.0, 1.0, float(tfTheta < 3.14159));
        float residue = exp(-exposed / 0.06) * step(tfDepth, 0.0) * (1.0 - rising);
        float foam = smoothstep(0.42, 0.68, lace) * (waterline * (0.55 + 0.45 * rising) + residue * 0.5);
        foam *= (mud + sand + rock * 0.6) * (1.0 - smoothstep(0.5, 0.9, core));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.83, 0.77), clamp(foam, 0.0, 0.9));
        // —— 高潮漂积线：最高潮位那一圈留下的碎海草与芦苇屑，一道断断续续的深褐细线 ——
        float strandOffset = (y - ${HIGH_TIDE.toFixed(3)} - 0.02) / 0.035;
        float strand = exp(-strandOffset * strandOffset) * (mud + sand + marsh * 0.5) * step(tfDepth, 0.0);
        float flecks = step(0.55, tfNoise(p * 4.0 + 3.0)) * smoothstep(0.3, 0.7, tfNoise(p * 0.6));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.12), strand * flecks * 0.7);
        float tfStanding = standing;
        float tfCreekWater = creekWater;
        float tfPoolWater = poolWater;
        float tfWet = wetSurface;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.62, tfWet);
          roughnessFactor = mix(roughnessFactor, 0.48, tfCreekWater);
          roughnessFactor = mix(roughnessFactor, 0.3, tfPoolWater);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
        {
          // 只改光照法线，不改高度（可建面必须正好在 groundSurfaceY）。
          vec3 bump = vec3(0.0);
          float e = 0.12;
          if (sand > 0.001) {
            float r0 = tfRipple(p);
            bump += vec3(-(tfRipple(p + vec2(e, 0.0)) - r0) / e, 0.0, -(tfRipple(p + vec2(0.0, e)) - r0) / e) * 0.05 * sand * (1.0 - tfStanding);
          }
          if (marsh > 0.001) {
            float c0 = tfClump(p);
            bump += vec3(-(tfClump(p + vec2(e, 0.0)) - c0) / e, 0.0, -(tfClump(p + vec2(0.0, e)) - c0) / e) * 0.06 * marsh;
          }
          if (mud > 0.001) {
            float m0 = tfDual(p, 0.9);
            bump += vec3(-(tfDual(p + vec2(e, 0.0), 0.9) - m0) / e, 0.0, -(tfDual(p + vec2(0.0, e), 0.9) - m0) / e) * 0.018 * mud * (1.0 - tfStanding);
          }
          vec3 facetNormal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          if (rock > 0.001) normal = normalize(mix(normal, facetNormal, rock * 0.8));
          normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz);
          // 积水是平的镜面：法线回正。
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), tfPoolWater * 0.9));
        }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
        {
          // 天色倒影：正交相机看过去的入射角是固定的，就用一个常数菲涅尔项。
          // 积水最亮，湿泥次之，干泥没有。
          // 2026-12-01 用户验收：湿泥在光照下发白。原因是大片湿泥同时叠了天色倒影（加法、不看
          // 光照）和低粗糙度的太阳高光，整片泥被抬成灰白。倒影只留给积水，湿泥只给一点点。
          float mirrorK = 0.1 * tfWet + 0.12 * tfCreekWater + 0.45 * tfPoolWater;
          totalEmissiveRadiance += tfMirror * mirrorK;
          // 水光闪点（研究报告 §5 的微晶闪烁，改成湿面上的水光）：哈希挑出约 5% 的小格子，
          // 给一个随机倾斜的小镜面，反射方向对准太阳才亮。点是圆的、很细（见粒子效果的反馈）。
          vec2 cell = floor(p * 7.0);
          float pick = tfHash(cell + 0.37);
          if (pick < 0.06 && tfGlint > 0.001) {
            vec3 tilt = vec3(tfHash(cell + 3.1) - 0.5, 0.0, tfHash(cell + 7.3) - 0.5) * 0.7;
            vec3 facet = normalize(normal + (viewMatrix * vec4(tilt, 0.0)).xyz);
            vec3 viewV = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
            vec3 sunV = normalize((viewMatrix * vec4(tfSunDir, 0.0)).xyz);
            float spec = pow(max(dot(reflect(-viewV, facet), sunV), 0.0), 90.0);
            vec2 centre = 0.25 + 0.5 * vec2(tfHash(cell + 1.9), tfHash(cell + 5.1));
            float dotShape = 1.0 - smoothstep(0.05, 0.11, length(fract(p * 7.0) - centre));
            float twinkle = 0.6 + 0.4 * sin(tfTime * 2.3 + pick * 80.0);
            totalEmissiveRadiance += tfSunColor * spec * dotShape * twinkle * tfGlint * 3.0 * max(tfWet * (1.0 - tfCreekWater), tfPoolWater);
          }
        }`,
        )
  }
  material.customProgramCacheKey = () => 'tidal-flats-terrain-v6'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.name = '潮汐滩涂 · 高地、海堤、盐沼、泥滩与潮沟'
  mesh.userData.sceneElementId = 'tidal-flats-terrain'
  return {
    mesh,
    geometry,
    material,
    creekTexture,
    update(state, time) {
      uniforms.tfTide.value = state.level
      uniforms.tfTheta.value = state.theta
      uniforms.tfTime.value = time
      uniforms.tfMirror.value.copy(state.mirror)
      uniforms.tfSunDir.value.copy(state.sunDir)
      uniforms.tfSunColor.value.copy(state.sunColor)
      uniforms.tfGlint.value = state.sunGlint
    },
  }
}
