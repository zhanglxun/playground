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
 * 2. **冲刷**：浪头到岸后推上沙滩成一张**布满大小圆孔的白网**，前缘一指一指地伸出去；
 *    退的时候孔越来越大，网碎成蕾丝。
 * 3. **湿光**：浪退之后，那一片沙留着一层冷色的亮光，慢慢干回去。
 * 4. **大浪组**：每 5 道浪里有 1 道冲得更远（黑沙滩出名的"偷袭浪"，纯视觉）。
 *
 * 几何是一圈贴地的带子（翡翠孤峰同款）：沿岸一周，横向从滩上的最大冲程到外海沙坝。
 * 每个顶点带三个数：沿岸弧长（世界单位）、离水线的距离（世界单位，向海为正）、
 * 沙滩权重——所以浪的尺寸都是世界单位，和岛多大无关。岩岸段也在同一条带子上，
 * 只是冲程短、碎浪窄。
 *
 * 圆孔用**细胞噪声**：每个细胞一个随机点，离点近于半径的地方是孔。孔径按细胞随机，
 * 两档尺度叠加，就是概念图里大孔小孔混在一起的网。
 */

/** 每道浪的周期（秒）。 */
export const SURF_PERIOD = 9
/** 每几道浪来一次大浪。 */
export const BIG_WAVE_EVERY = 5
/** 沙滩段：冲刷能推上滩的距离、碎浪带宽度（世界单位）。岩岸段是后一组。 */
export const BEACH_RUNUP = 12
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
      // 岩岸式的浪：权重 0.6，冲程短、不起碎浪线；参考距离给一个远值关掉碎浪线。
      surf.push(arc + cx * 3.1, offset, 0.6)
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
  const big = wave % BIG_WAVE_EVERY === BIG_WAVE_EVERY - 1 ? 1 : 0
  // 与着色器同一个式子：每道浪大小不一，大浪组固定冲 1.45 倍。
  const s = Math.sin(wave * 12.9898) * 43758.5453
  const variety = 0.8 + 0.32 * (s - Math.floor(s))
  const runup = THREE.MathUtils.lerp(ROCK_RUNUP, BEACH_RUNUP, weight) * (big ? 1.45 : variety)
  return -runup * swashReach(cycle)
}

/** 冲刷的推进曲线：前 35% 冲上去（先快后慢），余下慢慢退。 */
export function swashReach(cycle: number): number {
  if (cycle < 0.35) return Math.sin((cycle / 0.35) * (Math.PI / 2))
  return 1 - THREE.MathUtils.smoothstep(cycle, 0.35, 1)
}

const SURF_GLSL = /* glsl */ `
uniform float surfTime;
varying vec3 surfData;
varying vec3 surfRefData;
varying vec2 surfWorld;

float surfHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 surfHash2(vec2 p){
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}

// 细胞噪声：x = 到最近特征点的距离（以细胞为单位），y = 该细胞的随机数。
vec2 surfCells(vec2 p){
  vec2 cell = floor(p), local = fract(p);
  float best = 8.0; float id = 0.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = surfHash2(cell + g);
      float d = length(g + o - local);
      if (d < best) { best = d; id = surfHash(cell + g + 7.3); }
    }
  return vec2(best, id);
}

float surfNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(surfHash(i), surfHash(i + vec2(1, 0)), u.x),
             mix(surfHash(i + vec2(0, 1)), surfHash(i + vec2(1, 1)), u.x), u.y);
}

// 蕾丝：openness 0 = 实心白，1 = 只剩网。
// 概念图里不是均匀撒孔，而是"一片片开孔的蕾丝，中间隔着实心的白筋"。所以孔的开口度
// 再乘一层分片噪声：panel 是在（沿岸, 离岸）坐标里拉长的低频噪声，片宽约 5、片深约 8。
// 片内孔大而密、几乎连成网；片外几乎实心。约两成细胞不开孔。两档孔径叠加。
float surfLace(vec2 p, vec2 shore, float openness){
  float panel = smoothstep(0.3, 0.7, surfNoise(vec2(shore.x * 0.2, shore.y * 0.13) + 3.7));
  float open = openness * mix(0.5, 1.3, panel);
  vec2 a = surfCells(p * 0.42);
  vec2 b = surfCells(p * 1.05 + 13.1);
  float ra = open * (0.28 + 0.52 * a.y) * step(0.15, a.y);
  float rb = open * (0.14 + 0.42 * b.y) * step(0.2, b.y);
  float holeA = 1.0 - smoothstep(ra - 0.06, ra + 0.06, a.x);
  float holeB = 1.0 - smoothstep(rb - 0.08, rb + 0.08, b.x);
  return (1.0 - holeA) * (1.0 - holeB * 0.85);
}

float swashReachGl(float c){
  return c < 0.35 ? sin(c / 0.35 * 1.5707963) : 1.0 - smoothstep(0.35, 1.0, c);
}
`

export interface SurfMaterialOptions {
  clock: { value: number }
}

/**
 * 浪的材质。泡沫是白，泡沫下面还有一层"水膜 / 湿光"：浪推上来时孔里透着带青的薄水，
 * 浪退之后留一层冷灰的亮光，所以孔不会直接露出干沙。
 */
export function createSurfMaterial({ clock }: SurfMaterialOptions): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: 0xf4f8f7,
    roughness: 0.9,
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
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
      float along = surfData.x;
      float d = surfData.y;          // 离水线，向海为正
      float beach = surfData.z;
      float runup = mix(${ROCK_RUNUP.toFixed(2)}, ${BEACH_RUNUP.toFixed(2)}, beach);
      // 碎浪带宽**不随方位变**：跟着沙滩权重收窄的话，浪线在沙滩两端会拐个直角，
      // 和浪带一起围成一个方框。宽度固定，浪线在沙滩两头渐隐。
      float breakZone = ${BEACH_BREAK.toFixed(2)};

      // 沿岸相位差：整条岸不是同一拍。低频用弧长，高频只做细碎错动。
      float lag = sin(along * 0.011) * 0.35 + sin(along * 0.037 + 1.0) * 0.12;
      float t = surfTime / ${SURF_PERIOD.toFixed(1)} + lag;
      float cycle = fract(t);
      float wave = floor(t);
      float big = step(${(BIG_WAVE_EVERY - 1).toFixed(1)} - 0.5, mod(wave, ${BIG_WAVE_EVERY.toFixed(1)}));
      float reachNow = swashReachGl(cycle);
      // 每道浪大小不一（真实的浪从来不是一个模子），大浪组另算。与 swashFront() 同一个式子。
      float variety = 0.8 + 0.32 * fract(sin(wave * 12.9898) * 43758.5453);
      float maxRun = runup * mix(variety, 1.45, big) * (0.86 + 0.14 * surfNoise(vec2(along * 0.05, wave * 3.1)));
      // 前缘的"舌头"：每道浪各不相同（噪声的第二维随浪号变），有的舌头长、有的短，中间夹着缺口。
      float tongue = surfNoise(vec2(along * 0.16, wave * 7.3)) * 0.65 + surfNoise(vec2(along * 0.45, wave * 2.9)) * 0.35;
      float scallop = smoothstep(0.25, 0.85, tongue);
      float front = -maxRun * reachNow * (0.72 + 0.4 * scallop);
      float backwash = smoothstep(0.35, 0.6, cycle);

      // 1) 冲刷泡沫：前缘到水线之间。退浪时孔变大、整体变淡。
      float onSheet = smoothstep(front - 0.35, front + 0.25, d) * (1.0 - smoothstep(2.5, 6.0, d));
      float edgeRoll = exp(-pow((d - front - 0.5) / 0.7, 2.0)) * (1.0 - backwash * 0.7);
      float age = clamp(0.25 + cycle * 1.1, 0.0, 1.0);
      // 前缘一圈是实心的白（浪头卷起的那道边），往里才开孔。
      float rim = 1.0 - smoothstep(0.4, 2.2, d - front);
      float sheet = onSheet * max(surfLace(surfWorld, vec2(along, d), mix(0.3, 1.0, age)), rim * (1.0 - backwash)) * (1.0 - 0.5 * backwash);

      // 2) 碎浪：3 道浪脊从沙坝向岸推进，到岸时恰好接上这一道冲刷。
      float dRef = surfRefData.x;
      float bores = 0.0;
      for (int k = 0; k < 3; k++) {
        float phase = fract((t + float(k)) / 3.0);
        float waveK = floor((t + float(k)) / 3.0);
        // 浪线不平行：沿岸起伏随浪号变；分段断开，断口位置每道浪不同。
        float p = breakZone * (1.0 - phase) + (surfNoise(vec2(along * 0.04, waveK * 5.1 + float(k))) - 0.5) * 4.0
          + sin(along * 0.19 + float(k)) * 0.5;
        float segment = smoothstep(0.28, 0.5, surfNoise(vec2(along * 0.06 + float(k) * 13.0, waveK * 2.3)));
        float shoal = 1.0 - smoothstep(breakZone * 0.62, breakZone, p);
        // 浪脊是一道有厚度、疙疙瘩瘩的白卷，不是一根细线；身后拖一片开孔的白水。
        float lump = 0.7 + 0.3 * surfNoise(vec2(along * 0.35, float(k) * 9.0 + surfTime * 0.2));
        float crest = exp(-pow((dRef - p) / (0.5 + 0.35 * lump), 2.0)) * lump
          * mix(0.55, 1.0, surfLace(surfWorld * 1.6 + float(k) * 5.0, vec2(along, d), 0.35));
        float trail = smoothstep(p, p + 0.8, dRef) * (1.0 - smoothstep(p + 1.0, p + 6.0, dRef));
        bores += shoal * segment * (crest + trail * surfLace(surfWorld + float(k) * 17.0, vec2(along + float(k) * 31.0, dRef - p), 0.6) * 0.85);
      }
      // 岩岸段不起碎浪线：那里的浪是拍在岸石上碎掉的，以后跟着岸石走。
      bores *= smoothstep(-0.5, 1.5, d) * surfRefData.y;
      // 残余泡沫：碎浪过后浅水里漂着的一条条顺岸的白沫（拉长的噪声），慢慢往岸上漂。
      float drift = surfNoise(vec2(along * 0.12, dRef * 0.9 - surfTime * 0.25)) * 0.7
        + surfNoise(vec2(along * 0.4, dRef * 2.2 + 3.0)) * 0.3;
      float residue = smoothstep(0.62, 0.8, drift) * smoothstep(0.5, 3.0, d)
        * (1.0 - smoothstep(breakZone * 0.55, breakZone * 0.85, dRef)) * surfRefData.y * 0.45;
      bores += residue;

      // 3) 退浪痕：上一道浪推到最远处留下的一条细蕾丝线。
      float mark = exp(-pow((d + maxRun * 0.97) / 0.35, 2.0)) * backwash * (1.0 - cycle) * 0.8
        * surfLace(surfWorld * 1.4, vec2(along, d), 0.8);

      // 岩岸段：浪是断续的，一段有一段没有——均匀的一圈白边正是要避免的。
      float broken = mix(smoothstep(0.45, 0.8, surfNoise(vec2(along * 0.045, 2.0)) * 0.55
        + surfNoise(vec2(along * 0.17, 8.0)) * 0.3 + surfNoise(surfWorld * 0.4) * 0.15),
        1.0, smoothstep(0.3, 0.8, beach));
      float foam = clamp(sheet + edgeRoll * 0.9 + bores + mark, 0.0, 1.0) * broken;
      // 水膜（浪在滩上时孔里透出的薄水）与湿光（浪退后）。
      float film = onSheet * (1.0 - backwash) * step(d, 0.5) * 0.4;
      // 刚退下去的那一片（最远冲程到当前前缘之间）最亮，慢慢干；水线附近常年是湿的。
      // 湿光在周期末尾必须淡到 0：沿岸相位差让某处恰好跨周期，两边一边是上一道浪的末尾、
      // 一边是下一道浪的开头，湿光不归零就会在那里切出一道横穿沙滩的直边。
      float justLeft = smoothstep(-maxRun * 1.08, -maxRun * 0.7, d)
        * (1.0 - smoothstep(front - 0.2, front + 0.4, d)) * backwash * (1.0 - smoothstep(0.7, 1.0, cycle));
      float alwaysWet = smoothstep(-runup * 0.6, -runup * 0.1, d) * 0.1;
      float wet = (justLeft + alwaysWet) * step(d, 0.2);
      // 水膜与湿光跟泡沫一样按"断续"打散：泡沫被去掉的地方只剩一层水膜，会读成一块浅灰的斜片。
      float under = max(film, wet * 0.55) * broken;
      vec3 underColour = mix(vec3(0.53, 0.62, 0.67), vec3(0.24, 0.47, 0.52), film / max(under, 1e-3));
      float alpha = foam + under * (1.0 - foam);
      diffuseColor.rgb = (diffuseColor.rgb * foam + underColour * under * (1.0 - foam)) / max(alpha, 1e-3);
      diffuseColor.a *= alpha * surfRefData.z;
      // 潮线：大浪推到最远处留下的一条海带与浮石，在冲程之外，不随浪动。
      float strandAt = -runup * 1.5 + sin(along * 0.09) * 1.2 + sin(along * 0.31) * 0.4;
      float strand = exp(-pow((d - strandAt) / 0.28, 2.0)) * beach
        * smoothstep(0.35, 0.6, surfNoise(vec2(along * 0.25, 1.0)))
        * (0.55 + 0.45 * surfNoise(surfWorld * 2.3));
      float pumice = step(0.93, surfHash(floor(surfWorld * 3.0))) * exp(-pow((d - strandAt) / 0.9, 2.0)) * beach;
      vec3 strandColour = mix(vec3(0.17, 0.1, 0.06), vec3(0.62, 0.6, 0.56), pumice);
      float strandA = clamp(strand * 0.85 + pumice * 0.8, 0.0, 1.0) * (1.0 - diffuseColor.a) * surfRefData.z;
      diffuseColor.rgb = mix(diffuseColor.rgb, strandColour, strandA / max(diffuseColor.a + strandA, 1e-3));
      diffuseColor.a += strandA;
      if (diffuseColor.a < 0.01) discard;`,
      )
  }
  material.customProgramCacheKey = () => 'black-sand-surf-v11'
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
