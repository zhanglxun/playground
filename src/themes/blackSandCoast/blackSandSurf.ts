import * as THREE from 'three'

import {
  beachWeight,
  blackSandBaseHeight,
  blackSandHeight,
  breakerLineAt,
  breakerWeight,
  coastEdgeAt,
  headlandAt,
  lobe,
  shoreAt,
} from './blackSandTerrain'

/**
 * 黑沙白浪（S1 样板的主体）。
 *
 * 参照 `art/Black-Sand-Beach/concept-03-black-sand-surf.png`：
 *
 * 1. **碎浪线**：沙坝外起浪，2～3 道平行的白线向岸推进，越近岸越白、身后拖一片蕾丝。
 * 2. **冲刷**：浪头到岸后推上沙滩成一张**具有连通白筋与不规则开口的白网**，前缘一指一指地伸出去；
 *    退的时候孔越来越大，网碎成蕾丝。
 * 3. **湿光**：浪退之后，那一片沙留着一层冷色的亮光，慢慢干回去。
 * 4. **大浪组**：每 5 道浪里有 1 道冲得更远（黑沙滩出名的"偷袭浪"，纯视觉）。
 *
 * 几何是一圈贴地的带子（翡翠孤峰同款）：沿岸一周，横向从滩上的最大冲程到外海沙坝。
 * 每个顶点带三个数：沿岸弧长（世界单位）、离水线的距离（世界单位，向海为正）、
 * 沙滩权重——所以浪的尺寸都是世界单位，和岛多大无关。岩岸段也在同一条带子上，
 * 只是冲程短、碎浪窄。
 *
 * 两级域扭曲 Voronoi 边界构成连通白筋；波前和湿沙复用同一冲刷场。
 */

/** 每道浪的周期（秒）。 */
export const SURF_PERIOD = 9
/** 每几道浪来一次大浪。 */
export const BIG_WAVE_EVERY = 5
/** 沙滩段：冲刷能推上滩的距离、碎浪带宽度（世界单位）。岩岸段是后一组。 */
export const BEACH_RUNUP = 15
export const BEACH_BREAK = 30
const ROCK_RUNUP = 2.6
const ROCK_BREAK = 6

/** 浪带的横向范围：向陆超出最大冲程留余量，向海超出碎浪带。 */
function stripExtent(weight: number): { landward: number; seaward: number } {
  const runup = THREE.MathUtils.lerp(ROCK_RUNUP, BEACH_RUNUP, weight) * 1.8
  const breakZone = THREE.MathUtils.lerp(ROCK_BREAK, BEACH_BREAK, weight) + 6
  return { landward: runup, seaward: breakZone }
}

export interface SurfStrip {
  geometry: THREE.BufferGeometry
  /** 沿岸总弧长（世界单位）。 */
  length: number
}

/**
 * 浪带几何。从正北（θ = -π/2，火山背后、默认镜头看不到的那侧）起绕一圈，
 * 弧长的接缝就落在那里。
 */
export function buildSurfStrip(segments = 720, rows = 28): SurfStrip {
  const positions: number[] = [],
    surf: number[] = [],
    reference: number[] = [],
    indices: number[] = []
  let arc = 0
  let previous: [number, number] | null = null
  for (let i = 0; i <= segments; i++) {
    const angle = -Math.PI / 2 + (i / segments) * Math.PI * 2
    const scale = lobe(angle)
    const weight = beachWeight(angle)
    const shore = shoreAt(angle) * scale
    const cx = Math.cos(angle),
      cz = Math.sin(angle)
    const here: [number, number] = [cx * shore, cz * shore]
    if (previous) arc += Math.hypot(here[0] - previous[0], here[1] - previous[1])
    previous = here
    const breakers = breakerWeight(angle)
    const breakerLine = breakerLineAt(angle) * scale
    const extent = stripExtent(weight)
    const landward = extent.landward
    // 碎浪线所在的范围也要盖住（沙滩两头之外，浪线还在延伸、淡出）。
    const seaward =
      breakers > 0.01
        ? Math.max(extent.seaward, breakerLine - shore + BEACH_BREAK + 6)
        : extent.seaward
    // 向陆不越过苔原外缘：浪带不能爬到可建地面上。
    const inland = Math.min(landward, shore - coastEdgeAt(angle) * scale - 0.5)
    for (let j = 0; j <= rows; j++) {
      const offset = THREE.MathUtils.lerp(-inland, seaward, j / rows)
      const r = shore + offset
      const x = cx * r,
        z = cz * r
      const h = blackSandHeight(x, z)
      // 岬角上的顶点压回水面附近：被柱头抬高的话，相邻三角会斜拉成一片半透明的斜面。
      const lifted = Math.max(0, headlandAt(x, z) > 0.005 ? blackSandBaseHeight(x, z) : h)
      positions.push(x, lifted + 0.05, z)
      surf.push(arc, offset, weight)
      // 岬角露出水面的地方不画浪：浪带会贴着柱头铺上去。
      const mask = 1 - THREE.MathUtils.smoothstep(h - blackSandBaseHeight(x, z), 0.1, 0.5)
      reference.push(r - breakerLine, breakers, mask)
      if (i < segments && j < rows) {
        const n = i * (rows + 1) + j
        // 绕序朝上（逆时针从上看）：反了会被背面剔除，整条浪带从上面看不见。
        indices.push(n, n + rows + 1, n + 1, n + 1, n + rows + 1, n + rows + 2)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('surf', new THREE.Float32BufferAttribute(surf, 3))
  geometry.setAttribute('surfRef', new THREE.Float32BufferAttribute(reference, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // 浪贴着地，法线一律朝上：滩坡的斜法线会让同一片泡沫一半亮一半暗。
  const normal = geometry.getAttribute('normal')
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0)
  return { geometry, length: arc }
}

/**
 * 绕一块离岸礁岩的一圈浪花（海蚀柱脚下）。共用浪的材质：没有碎浪线，冲刷前缘拍进岩脚里，
 * 露在外面的是一圈开孔的白网。`radiusAt(θ)` 是岩脚在该方位上的半径。
 */
export function buildFoamRing(
  cx: number,
  cz: number,
  radiusAt: (angle: number) => number,
  width = 6,
  segments = 96,
  rows = 8,
): THREE.BufferGeometry {
  const positions: number[] = [],
    surf: number[] = [],
    reference: number[] = [],
    indices: number[] = []
  let arc = 0
  let previous: [number, number] | null = null
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    const r0 = radiusAt(angle)
    const here: [number, number] = [cx + Math.cos(angle) * r0, cz + Math.sin(angle) * r0]
    if (previous) arc += Math.hypot(here[0] - previous[0], here[1] - previous[1])
    previous = here
    for (let j = 0; j <= rows; j++) {
      const offset = (j / rows) * width - 0.6
      const r = r0 + offset
      positions.push(cx + Math.cos(angle) * r, 0.05, cz + Math.sin(angle) * r)
      // 岩岸式的浪（权重 0）：一团团翻腾的白沫沿着一圈此起彼伏，在环的外缘之前就散尽。
      // 上一版给 0.6，走的是沙滩冲刷——每道浪整圈同时冒出一张网，网铺到环的外边缘被几何
      // 一刀切断，截图里就是一圈突然出现、边缘锐利的椭圆。
      surf.push(arc + cx * 3.1, offset, 0)
      reference.push(-1000, 0, 1)
      if (i < segments && j < rows) {
        const n = i * (rows + 1) + j
        indices.push(n, n + rows + 1, n + 1, n + 1, n + rows + 1, n + rows + 2)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('surf', new THREE.Float32BufferAttribute(surf, 3))
  geometry.setAttribute('surfRef', new THREE.Float32BufferAttribute(reference, 3))
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      positions.map((_, k) => (k % 3 === 1 ? 1 : 0)),
      3,
    ),
  )
  geometry.setIndex(indices)
  return geometry
}

/**
 * 某一时刻、某一点的冲刷前缘（离水线的世界距离，负 = 在滩上）。
 * 着色器里是同一个式子；导出给测试核对"浪确实推上了滩、又退了回去"。
 */
export function swashFront(time: number, weight: number, wave = Math.floor(time / SURF_PERIOD)) {
  const cycle = (time / SURF_PERIOD) % 1
  const runup = THREE.MathUtils.lerp(ROCK_RUNUP, BEACH_RUNUP, weight) * waveHeight(wave)
  return -runup * swashReach(cycle)
}

/**
 * 第 n 道浪的相对浪高。与着色器同一个式子：普通浪 0.8～1.12，每 5 道里一道大浪 1.45。
 * 一道浪从头到尾只有这一个"大小"：它在哪里碎、碎得多猛、冲上滩多远，都由它决定。
 */
export function waveHeight(wave: number): number {
  if (wave % BIG_WAVE_EVERY === BIG_WAVE_EVERY - 1) return 1.45
  const s = Math.sin(wave * 12.9898) * 43758.5453
  return 0.8 + 0.32 * (s - Math.floor(s))
}

/**
 * 一道浪从起涌到上岸走几个周期。周期是 9 秒、行程是 2 个周期，所以任何时刻都有两道浪在路上，
 * 第三道正在滩上冲刷——近岸那条的冲刷，就是刚刚走完这段路的那道浪。
 *
 * 上一版碎浪和冲刷各走各的钟（碎浪 11.25 秒一道、冲刷 9 秒一次，5 次冲刷对 4 道浪），
 * 碎浪在离岸 3 个单位处就淡没了，冲刷凭空从水线涌起：浪不送达任何东西，所以没有力量。
 */
export const BORE_TRAVEL = 2

/**
 * 浪还有 `remaining` 个周期到岸时离水线多远（世界单位）。浅水波速 c = √(g·h)，滩坡上 h ∝ 距离，
 * 积分出来距离 ∝ 剩余时间²：外海走得快、越近岸越慢、浪与浪越挤——这是海底在说话。
 * 留一点线性项，到岸时还有余速，交给冲刷接着冲上去。
 */
export function boreDistance(remaining: number): number {
  const u = THREE.MathUtils.clamp(remaining / BORE_TRAVEL, 0, 1)
  return BEACH_BREAK * 0.95 * (0.75 * u * u + 0.25 * u)
}

/** 浪在离水线多远处碎（世界单位）。浪越高、在越深的水里碎（h_b ≈ 0.78·H）：大浪在外海就翻白。 */
export function breakDistance(height: number): number {
  return BEACH_BREAK * 0.3 * Math.pow(height, 1.5)
}

/** 冲刷的推进曲线：前 35% 冲上去（先快后慢），余下慢慢退。 */
export function swashReach(cycle: number): number {
  if (cycle < 0.35) return Math.sin((cycle / 0.35) * (Math.PI / 2))
  return 1 - THREE.MathUtils.smoothstep(cycle, 0.35, 1)
}

/** Terrain and foam share phase, reach and along-shore coordinates. */
const shoreArc = new Float64Array(721)
for (let i = 1; i <= 720; i++) {
  const a = -Math.PI / 2 + ((i - 1) / 720) * Math.PI * 2
  const b = -Math.PI / 2 + (i / 720) * Math.PI * 2
  const ra = shoreAt(a) * lobe(a),
    rb = shoreAt(b) * lobe(b)
  shoreArc[i] =
    shoreArc[i - 1]! +
    Math.hypot(Math.cos(b) * rb - Math.cos(a) * ra, Math.sin(b) * rb - Math.sin(a) * ra)
}
export function shoreCoordinates(x: number, z: number): [number, number, number] {
  const angle = Math.atan2(z, x)
  const u = (((angle + Math.PI / 2) / (Math.PI * 2) + 1) % 1) * 720
  const i = Math.floor(u)
  return [
    THREE.MathUtils.lerp(shoreArc[i]!, shoreArc[i + 1]!, u - i),
    Math.hypot(x, z) - shoreAt(angle) * lobe(angle),
    beachWeight(angle),
  ]
}

export const SWASH_GLSL = /* glsl */ `
float surfHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 surfHash2(vec2 p){
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}
float surfNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(surfHash(i), surfHash(i + vec2(1, 0)), u.x),
             mix(surfHash(i + vec2(0, 1)), surfHash(i + vec2(1, 1)), u.x), u.y);
}
float swashReachGl(float c){
  return c < 0.35 ? sin(c / 0.35 * 1.5707963) : 1.0 - smoothstep(0.35, 1.0, c);
}
float waveHeightGl(float wave){
  float big = step(${(BIG_WAVE_EVERY - 1).toFixed(1)} - 0.5, mod(wave, ${BIG_WAVE_EVERY.toFixed(1)}));
  return mix(0.8 + 0.32 * fract(sin(wave * 12.9898) * 43758.5453), 1.45, big);
}
vec4 swashState(float time, float along, float beach){
  float t = time / ${SURF_PERIOD.toFixed(1)} + sin(along * 0.011) * 0.12 + sin(along * 0.037 + 1.0) * 0.045;
  float cycle = fract(t), wave = floor(t);
  float run = mix(${ROCK_RUNUP.toFixed(2)}, ${BEACH_RUNUP.toFixed(2)}, beach) * waveHeightGl(wave);
  // Continuous shape coordinates; no hard changes at floor(t) along the coast.
  float tongue = surfNoise(vec2(along * 0.13, time * 0.027)) * 0.7 + surfNoise(vec2(along * 0.38, time * 0.041)) * 0.3;
  float front = -run * swashReachGl(cycle) * (0.72 + 0.4 * smoothstep(0.2, 0.85, tongue));
  return vec4(front, run, cycle, t);
}
float swashWet(vec3 coast, float time){
  vec4 state = swashState(time, coast.x, coast.z);
  float permanent = smoothstep(-8.0, -1.0, coast.y);
  float memory = smoothstep(-state.y * 1.1, -state.y * 0.55, coast.y)
    * (1.0 - smoothstep(0.7, 1.0, state.z));
  return max(permanent, memory) * coast.z;
}
`

const SURF_GLSL = /* glsl */ `
uniform float surfTime;
varying vec3 surfData;
varying vec3 surfRefData;
varying vec2 surfWorld;
${SWASH_GLSL}
// 一个像素有多少世界单位。在 main 开头、分支之外算好：屏幕导数在分支里是未定义的。
float surfPx = 0.1;
// 泡沫的「高度」：颜色阶段写，法线阶段对它求屏幕导数、反推世界梯度，给泡沫打光。
float surfFoamHeight = 0.0;
/**
 * 泡沫图案：圆形气泡孔，不是格子网。
 *
 * 上一代用 Voronoi 的 F2-F1 画「白筋」：每个格子都是一个多边形孔、筋宽处处差不多，
 * 一整片就是一张均匀的网——读成渔网、纱布。真实的泡沫是一张气泡筏：泡一个一个破、
 * 大小不一，破开的孔是圆的，孔长大、彼此连通，剩下的才是蕾丝。
 *
 * 这里每个格子放一个泡：位置抖动、各有自己的「破裂时刻」和长大速度。open（老化程度，
 * = 1 - 泡沫量）越过某个泡的破裂时刻，它才开孔，之后半径随 open 长大——所以孔是一个个
 * 冒出来的、大小不一，最后连成片，泡沫靠「孔吞掉筋」消失，而不是变透明。
 * 返回到最近孔边的有符号距离（格子单位），< 0 在孔里。
 */
float surfBubbles(vec2 p, float open){
  vec2 cell = floor(p), local = fract(p);
  float best = 8.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = 0.12 + 0.76 * surfHash2(cell + g);
      float born = surfHash(cell + g + 7.3) * 0.5;
      float grow = 0.6 + 0.9 * surfHash(cell + g + 1.9);
      float radius = max(open - born, 0.0) * grow * 1.35;
      best = min(best, length(g + o - local) - radius);
    }
  return best;
}
/** 两级气泡（大孔 + 细碎小孔），域扭曲后孔排列不成行。返回世界单位的有符号距离。 */
float surfFoamField(vec2 q, float open){
  q += vec2(surfNoise(q * 0.11 + 7.0), surfNoise(q * 0.13 - 9.0)) * 2.4;
  float big = surfBubbles(q * 0.4, open) / 0.4;
  float fine = surfBubbles(q * 1.05 + 13.7, open * 0.92 + 0.04) / 1.05;
  return min(big, fine);
}
/** 「over」合成：把一层（颜色、不透明度）盖到已有的上面。 */
vec4 surfOver(vec4 under, vec3 colour, float alpha){
  float a = alpha + under.a * (1.0 - alpha);
  vec3 c = a > 1e-4 ? (colour * alpha + under.rgb * under.a * (1.0 - alpha)) / a : colour;
  return vec4(c, a);
}
`

export interface SurfMaterialOptions {
  clock: { value: number }
}

/**
 * 黑沙白浪的着色器（第二代）。
 *
 * 用户对第一代的评价是"像一层层铺上去的网状织物 / 白色蒙皮，不是流体，没有波浪翻滚的层次"。
 * 对照几家公开做法（Cyanilux 的 shoreline 拆解、three.js 海岸浪规格里"泡沫是一个连续场、
 * 只在着色时做阈值"、风格化水里"从高度求法线、浪面背光变色、泡沫下压一道阴影"），
 * 第一代缺的是三样东西，不是参数：
 *
 * 1. **一个连续的泡沫量场**。泡沫在浪卷处生成、随水推上滩、随时间老化；同一个像素只有
 *    一个泡沫量，图案只在最后做一次阈值。第一代是五层各自带遮罩的图案拼起来的，
 *    所以读成"一层层铺"。
 * 2. **体积**。泡沫有厚度：浪卷是鼓起来的一条（截面是半圆），薄处透出水的青色、
 *    厚处纯白；高度交给三的光照算明暗，孔边自然下凹。第一代是纯白平贴花。
 * 3. **水本身在动**。浪卷前面是一条被照透的浅青浪面、紧贴卷下一道暗影；冲上滩的前缘
 *    在沙上压出一条深色的湿线。第一代的水是静的，只有白网在动。
 */
export function createSurfMaterial({ clock }: SurfMaterialOptions): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.surfTime = clock
    shader.vertexShader =
      'attribute vec3 surf; attribute vec3 surfRef;\n' +
      'varying vec3 surfData; varying vec3 surfRefData; varying vec2 surfWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nsurfData = surf;\nsurfRefData = surfRef;\nsurfWorld = (modelMatrix * vec4(position, 1.0)).xz;',
      )
    shader.fragmentShader =
      SURF_GLSL +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
      // 不在这里 discard：后面法线阶段要对泡沫高度求屏幕导数，提前丢掉的像素会让
      // 相邻像素的导数无定义。透明像素在法线算完之后再丢。
      surfPx = max(fwidth(surfWorld.x), fwidth(surfWorld.y));
      float along = surfData.x;
      float d = surfData.y;          // 离水线，向海为正
      float beach = surfData.z;
      float runup = mix(${ROCK_RUNUP.toFixed(2)}, ${BEACH_RUNUP.toFixed(2)}, beach);
      // 碎浪带宽**不随方位变**：跟着沙滩权重收窄的话，浪线在沙滩两端会拐个直角。
      float breakZone = ${BEACH_BREAK.toFixed(2)};

      vec4 state = swashState(surfTime, along, beach);
      float front = state.x, maxRun = state.y, cycle = state.z, t = state.w;
      float backwash = smoothstep(0.33, 0.6, cycle);
      float dRef = surfRefData.x;

      // 岩岸段：浪是断续的（岩岸泡沫与海带共用）。
      float broken = mix(smoothstep(0.45, 0.8, surfNoise(vec2(along * 0.045, 2.0)) * 0.55
        + surfNoise(vec2(along * 0.17, 8.0)) * 0.3 + surfNoise(surfWorld * 0.4) * 0.15),
        1.0, smoothstep(0.3, 0.8, beach));

      // ── 沙滩泡沫（第三代，向翡翠孤峰的做法靠拢）：干净、柔边的白色行进浪，没有气泡网格。
      //    黑沙上半透明的白会发灰，所以浪脊核心接近不透明，只有边缘柔化；
      //    浪脊身后的蕾丝用少量大而软的孔，孔随浪老化变多、变大。
      float rel = d - front;                // > 0：在冲刷水体里
      float relS = rel;
      float sheetIn = smoothstep(0.0, 0.5, rel) * (1.0 - smoothstep(3.0, 10.0, d));
      float lacy = surfNoise(vec2(along * 0.42, rel * 0.8) + 5.0) * 0.6
                 + surfNoise(vec2(along * 1.3, rel * 2.2) + 17.0) * 0.4;

      // 1. 冲刷：前缘一道实心白边（指状起伏），身后一张蕾丝筏；退浪时孔变大、筏随水退走。
      float finger = (surfNoise(vec2(along * 0.6, t * 1.6)) - 0.5) * 1.1 * (1.0 - backwash);
      float relF = rel + finger;
      float rimCore = exp(-pow((relF - 0.55) / mix(0.75, 0.4, backwash), 2.0));
      float rimA = smoothstep(0.35, 0.8, rimCore) * (1.0 - 0.6 * backwash);
      float reach = mix(13.0, 6.0, backwash) * (0.7 + 0.5 * surfNoise(vec2(along * 0.11, floor(t) * 1.7)));
      float sheetCover = mix(0.86, 0.22, clamp(relF / reach + backwash * 0.5, 0.0, 1.0));
      float sheetA = (1.0 - smoothstep(sheetCover - 0.1, sheetCover + 0.1, lacy))
        * smoothstep(0.1, 0.7, relF) * (1.0 - smoothstep(reach * 0.8, reach, relF));
      float swashA = max(rimA, sheetA) * mix(0.55, 1.0, broken);

      // 2. 碎浪：与冲刷同一个钟。第 n 道浪在 t = n 时到达水线，那一刻就是第 n 次冲刷的开始——
      //    滩上冲得多远，取决于刚走完这段路的那道浪有多大。任何时刻路上有两道浪（k = 1, 2），
      //    第三道（k = 0）正在滩上冲刷。一道浪的一生：外海一道青色的涌 → 越近越陡越亮 →
      //    在它自己的碎浪点翻白（浪越大碎得越远）→ 白脊一边耗能一边推到岸 → 交给冲刷。
      float boreA = 0.0;
      float face = 0.0;
      for (int k = 1; k <= ${BORE_TRAVEL}; k++) {
        float waveK = floor(t) + float(k);
        float u = (waveK - t) / ${BORE_TRAVEL.toFixed(1)};   // 1 = 刚起涌，0 = 到岸
        float travelled = breakZone * 0.95 * (0.75 * u * u + 0.25 * u);
        float height = waveHeightGl(waveK);
        // 碎浪点：浪高的 1.5 次方，沿岸略有起伏（海底不平），白沫一段段先后翻起来。
        float breakD = breakZone * 0.3 * pow(height, 1.5)
          * (0.85 + 0.3 * surfNoise(vec2(along * 0.07, waveK * 1.9)));
        float broken_k = 1.0 - smoothstep(breakD - 1.5, breakD + 1.5, travelled);
        float sinceBreak = max(breakD - travelled, 0.0);
        // 能量：刚碎时最猛（白脊最宽），一路耗散，但不会在到岸前散尽。
        float burst = exp(-sinceBreak / 4.0);
        float energy = mix(0.62, 1.0, exp(-sinceBreak / 9.0));
        // 浪线的起伏离岸越远越大；到岸时收拢，正好对上冲刷的前缘。
        float dd = d - travelled
          + (surfNoise(vec2(along * 0.05, waveK * 3.7)) - 0.5) * 2.4 * smoothstep(0.0, 0.35, u)
          + sin(along * 0.23 + surfTime * 0.35) * 0.4;
        float crestW = (0.8 + 1.5 * burst * broken_k) * mix(0.75, 1.25, smoothstep(0.8, 1.45, height))
          * (0.75 + 0.5 * surfNoise(vec2(along * 0.28, waveK * 2.9)));
        // 浪脊边缘一团一团地鼓（菜花边），不是等宽的线。
        float bulge = (surfNoise(vec2(along * 0.55, t * 0.52 + float(k) * 3.1)) - 0.5) * 1.6;
        float crest = smoothstep(0.3, 0.75, exp(-pow((dd + bulge) / crestW, 2.0)));
        // 身后的蕾丝：浪越大拖得越长。
        float trail = mix(5.0, 11.0, smoothstep(0.8, 1.45, height));
        float behind = smoothstep(0.2, 1.4, dd) * (1.0 - smoothstep(trail * 0.4, trail, dd));
        float laceK = (1.0 - smoothstep(0.4, 0.55, lacy + (dd - 1.0) * 0.045)) * behind * 0.92;
        // 只在起涌处淡入、在水线上最后一小段交棒；不再半路淡没。
        float envelope = (1.0 - smoothstep(0.9, 1.0, u)) * smoothstep(0.0, 0.03, u);
        float gap = mix(0.15 + 0.85 * smoothstep(-0.6, 0.7, sin(along * 0.17 + float(k) * 2.0 + waveK)
          + sin(along * 0.31 + surfTime * 0.4) * 0.45), 1.0, burst * 0.6);
        // 没碎之前是一道鼓起的涌：离碎浪点越近越陡、越亮（浅水里浪在长高），大浪更显眼。
        float shoal = smoothstep(breakZone * 0.95, breakD, travelled);
        float swellBand = exp(-pow((dd + bulge) / (crestW * 1.8), 2.0)) * envelope * (1.0 - broken_k);
        face = max(face, swellBand * mix(0.35, 1.0, shoal) * min(height, 1.3) * surfRefData.y);
        boreA = max(boreA, max(crest, laceK * energy) * energy * envelope * gap * broken_k * surfRefData.y);
      }
      float solid = clamp(max(swashA, boreA), 0.0, 1.0);
      float thick = 1.0, curl = 0.0, boreRoll = 0.0, rim = 0.0;
      vec3 foamColour = vec3(0.94, 0.97, 0.98);
      float foamAmount = solid;

      // ── 4. 岩岸：拍在礁石上的是一团团翻腾的白沫，不是滩上的气泡筏。
      float rockFoam = 0.0;
      if (beach < 0.75) {
        vec2 rockQ = surfWorld * 0.65;
        rockQ += vec2(surfNoise(surfWorld * 0.24 + surfTime * 0.08),
                      surfNoise(surfWorld * 0.19 - surfTime * 0.07 + 19.0)) * 2.8;
        rockQ += vec2(surfTime * 0.09, -surfTime * 0.06);
        float churn = surfNoise(rockQ) * 0.5 + surfNoise(rockQ * 2.3 + 7.0) * 0.32
          + surfNoise(rockQ * 5.1) * 0.18;
        float impact = 0.5 + 0.5 * sin(surfTime * 1.1 + along * 0.085
          + surfNoise(vec2(along * 0.12, 4.0)) * 4.0);
        float rockFront = -0.6 - impact * 1.7;
        float spread = 1.5 + impact * 2.0 + surfNoise(surfWorld * 0.35) * 1.5;
        float rockBand = smoothstep(rockFront - 0.3, rockFront + 0.6, d)
          * (1.0 - smoothstep(spread * 0.35, spread, d));
        float clumps = smoothstep(0.39, 0.63, churn);
        float spindrift = smoothstep(0.64, 0.79, churn) * (1.0 - smoothstep(1.5, 5.0, d))
          * smoothstep(-0.2, 0.5, d);
        rockFoam = clamp(rockBand * clumps * (0.5 + impact * 0.5) + spindrift * 0.35, 0.0, 1.0)
          * mix(0.22, 1.0, broken);
      }
      float beachSide = smoothstep(0.15, 0.75, beach);
      float foamAlpha = mix(rockFoam, solid * (0.8 + 0.2 * thick), beachSide);

      // ── 5. 水本身：浪面、卷下暗影、冲刷水膜、前缘湿线。都是半透明的色层，泡沫盖在最上面。
      vec4 layer = vec4(0.0);
      layer = surfOver(layer, vec3(0.2, 0.66, 0.66), face * 0.3);
      layer = surfOver(layer, vec3(0.0, 0.06, 0.1), curl * 0.42);
      float film = sheetIn * beach * (1.0 - smoothstep(0.55, 0.95, cycle)) * smoothstep(-0.5, 0.5, -d + 2.0);
      layer = surfOver(layer, vec3(0.04, 0.2, 0.22), film * 0.22);
      float wetLine = exp(-pow((relS + 0.35) / 0.4, 2.0)) * (1.0 - backwash) * beach * step(d, 1.0);
      layer = surfOver(layer, vec3(0.0), wetLine * 0.38);
      // 潮线：大浪推到最远处留下的一条海带与浮石，在冲程之外，不随浪动。
      float strandAt = -runup * 1.5 + sin(along * 0.09) * 1.2 + sin(along * 0.31) * 0.4;
      float strand = exp(-pow((d - strandAt) / 0.28, 2.0)) * beach
        * smoothstep(0.35, 0.6, surfNoise(vec2(along * 0.25, 1.0)))
        * (0.55 + 0.45 * surfNoise(surfWorld * 2.3));
      vec2 pebbleCell = floor(surfWorld * 1.8);
      float pebble = length(fract(surfWorld * 1.8) - (0.2 + 0.6 * surfHash2(pebbleCell)));
      float pumice = step(0.94, surfHash(pebbleCell)) * (1.0 - smoothstep(0.1, 0.22, pebble)) * exp(-pow((d - strandAt) / 0.9, 2.0)) * beach;
      vec3 strandColour = mix(vec3(0.17, 0.1, 0.06), vec3(0.62, 0.6, 0.56), pumice);
      layer = surfOver(layer, strandColour, clamp(strand * 0.85 + pumice * 0.8, 0.0, 1.0));
      vec3 rockColour = vec3(0.9, 0.94, 0.95);
      layer = surfOver(layer, mix(rockColour, foamColour, beachSide), foamAlpha);

      diffuseColor.rgb = layer.rgb;
      diffuseColor.a = layer.a * surfRefData.z * step(0.01, surfRefData.z);
      // 高度：浪卷是鼓起的半圆，泡沫筏有一层厚度、越厚越高；孔是凹下去的。
      // 沙滩泡沫是平的（不做法线打光）；只有岩岸泡沫略有起伏。
      surfFoamHeight = rockFoam * 0.3 * (1.0 - beachSide);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
      // 水色层是湿的、有高光；泡沫是哑光的。
      roughnessFactor = mix(0.32, 0.88, clamp(surfFoamHeight * 3.0, 0.0, 1.0));`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
      {
        // 由泡沫高度的屏幕导数反推世界梯度（解一个 2×2），得到泡沫自己的法线交给光照：
        // 浪卷迎光面亮、背光面泛青灰，孔边一侧亮一侧暗——平贴花就有了体积。
        vec2 dWx = dFdx(surfWorld), dWy = dFdy(surfWorld);
        float dHx = dFdx(surfFoamHeight), dHy = dFdy(surfFoamHeight);
        float det = dWx.x * dWy.y - dWx.y * dWy.x;
        vec2 grad = abs(det) > 1e-8
          ? vec2(dWy.y * dHx - dWx.y * dHy, dWx.x * dHy - dWy.x * dHx) / det
          : vec2(0.0);
        grad = clamp(grad, vec2(-2.5), vec2(2.5));
        normal = normalize((viewMatrix * vec4(normalize(vec3(-grad.x, 1.0, -grad.y)), 0.0)).xyz);
        // 风格化明暗：只靠物理光照，白泡沫在强日光下整片过曝成纯白，体积看不出来。
        // 这里按「泡沫法线迎光 / 平地迎光」的比值再压一道：背光面泛青灰、迎光面保持白。
        #if NUM_DIR_LIGHTS > 0
          vec3 sunView = directionalLights[0].direction;
        #else
          vec3 sunView = normalize((viewMatrix * vec4(0.4, 0.8, 0.3, 0.0)).xyz);
        #endif
        vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        float facing = dot(normal, sunView) / max(dot(upView, sunView), 0.2);
        float foamWeight = clamp(surfFoamHeight * 4.0, 0.0, 1.0);
        vec3 foamLight = mix(vec3(0.46, 0.62, 0.74), vec3(1.0), smoothstep(0.15, 1.0, facing));
        diffuseColor.rgb *= mix(vec3(1.0), foamLight, foamWeight);
      }
      if (diffuseColor.a < 0.01) discard;`,
        )
  }
  material.customProgramCacheKey = () => 'black-sand-surf-v23'
  return material
}

export function createSurf(clock: { value: number }) {
  const { geometry } = buildSurfStrip()
  const material = createSurfMaterial({ clock })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = '黑沙白浪 · 碎浪线、冲刷蕾丝与湿光'
  mesh.renderOrder = 4
  return { mesh, geometry, material }
}
