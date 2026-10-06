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
vec4 swashState(float time, float along, float beach){
  float t = time / ${SURF_PERIOD.toFixed(1)} + sin(along * 0.011) * 0.12 + sin(along * 0.037 + 1.0) * 0.045;
  float cycle = fract(t), wave = floor(t);
  float big = step(${(BIG_WAVE_EVERY - 1).toFixed(1)} - 0.5, mod(wave, ${BIG_WAVE_EVERY.toFixed(1)}));
  float variety = 0.8 + 0.32 * fract(sin(wave * 12.9898) * 43758.5453);
  float run = mix(${ROCK_RUNUP.toFixed(2)}, ${BEACH_RUNUP.toFixed(2)}, beach) * mix(variety, 1.45, big);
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
// 一个像素有多少世界单位。在 main 开头、分支之外算好：屏幕导数在分支里是未定义的，
// 而泡沫网只在分支里算（性能），所以抗锯齿和远近判断都读这个全局量。
float surfPx = 0.1;
// 加权 Voronoi 的 F2-F1：格子边界上为 0，往格子中心变大。**不再整除 F2**：
// 全归一化的量在三格交汇处整片偏小，白筋一加粗，交点就鼓成一颗颗四角星；只除以 √F2。
float surfEdge(vec2 p){
  vec2 cell = floor(p), local = fract(p);
  float first = 8.0, second = 8.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = surfHash2(cell + g);
      float d = length(g + o - local) * (0.72 + 0.56 * surfHash(cell + g + 17.1));
      if (d < first) { second = first; first = d; }
      else second = min(second, d);
    }
  // 半归一化：交汇处略粗（真实泡沫的三叉交点是一小团），又不至于鼓成星形。
  return (second - first) * inversesqrt(max(second, 0.05)) * 0.75;
}
/**
 * 一层泡沫：「shore」 是这层自己的坐标系（沿岸、离它的浪头多远——跟着水走），
 * 「openness」 是老化程度（0 = 刚碎开的厚白水，1 = 快散的蕾丝），「cover」 是这层的覆盖量。
 *
 * **泡沫消散靠白筋变细、断开，不靠变透明**。上一版用透明度淡出：整张网保持原粗细、
 * 一起变成半透明，两层不同坐标的网叠在一起，就是一张网的"重影"。这里覆盖量只控制
 * 白筋粗细，覆盖越少筋越细，各段粗细不一，所以细的先断——蕾丝是一段一段碎掉的。
 * 刚碎开的浪另有一层半透明白水"浆"垫在网下面，越老越薄。
 */
float surfLace(vec2 p, vec2 shore, float openness, float cover){
  vec2 q = vec2(shore.x, shore.y * 1.15);
  q += vec2(surfNoise(p * 0.12 + 7.0), surfNoise(p * 0.14 - 9.0)) * 3.0;
  // 第二级小扭曲：格子边不再是直线，白筋是弯的——直边多边形读成碎玻璃。
  q += vec2(surfNoise(q * 0.6 + 4.1), surfNoise(q * 0.55 - 2.7)) * 0.45;
  // 老泡沫成片、成条：沿岸拉长的大斑块之间露出清水。刚碎开的白水仍是满铺的。
  float foamPatch = smoothstep(0.3, 0.62, surfNoise(q * vec2(0.045, 0.11) + 5.3) * 0.7 + surfNoise(q * 0.2 - 1.7) * 0.3);
  cover *= mix(1.0, foamPatch, smoothstep(0.25, 0.8, openness));
  // 约 3 个单位一个孔：全景下孔是看得见的，不是一层灰纱。
  float edge = surfEdge(q * 0.34);
  float strandVar = 0.45 + 1.1 * surfNoise(q * 0.42 + 2.3);
  float width = mix(0.5, 0.1, openness) * cover * strandVar;
  // 软边：至少 0.05 个格子宽的过渡，远处再按像素加宽；剪纸一样的硬边是不自然的来源之一。
  float aa = 0.05 + 0.07 * openness + surfPx * 0.34 * 1.6;
  float strand = width > 0.0 ? 1.0 - smoothstep(width - aa, width + aa, edge) : 0.0;
  // 快散的蕾丝又薄又软：只有一张网，变淡不会再出重影；不变淡的话细筋是一道道发亮的裂纹。
  strand *= (0.86 + 0.14 * surfNoise(p * 3.1)) * mix(1.0, 0.6, openness * openness);
  float body = cover * (1.0 - openness) * (1.0 - openness) * 0.5;
  return max(strand, body);
}
`

export interface SurfMaterialOptions {
  clock: { value: number }
}

/**
 * 白水前缘逐渐破裂为开孔残沫；湿沙由地形材质使用共享冲程函数绘制。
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
      // 性能：浪带覆盖大片屏幕，大部分像素最后是透明的。每一层泡沫都先算便宜的范围，
      // 范围外直接跳过（尤其是泡沫网——一张网查 9 个格子）。画面与不跳过时一致。
      surfPx = max(fwidth(surfWorld.x), fwidth(surfWorld.y));
      if (surfRefData.z < 0.01) discard;
      float along = surfData.x;
      float d = surfData.y;          // 离水线，向海为正
      float beach = surfData.z;
      float runup = mix(${ROCK_RUNUP.toFixed(2)}, ${BEACH_RUNUP.toFixed(2)}, beach);
      // 碎浪带宽**不随方位变**：跟着沙滩权重收窄的话，浪线在沙滩两端会拐个直角，
      // 和浪带一起围成一个方框。宽度固定，浪线在沙滩两头渐隐。
      float breakZone = ${BEACH_BREAK.toFixed(2)};

      vec4 state = swashState(surfTime, along, beach);
      float front = state.x, maxRun = state.y, cycle = state.z, t = state.w;
      float backwash = smoothstep(0.33, 0.6, cycle);

      // 离浪头多远（向海为正）。泡沫图案用它而不是固定的地面坐标采样：上一版图案钉在地上、
      // 只有遮罩在滑，眼睛读到的是"一张静止的网在出现和消失"，所以看着不动。
      float rel = d - front;
      // —— 实心白：冲刷浪头与碎浪浪脊。它们是整条的白卷，不是网。
      float lipWidth = 1.3 + 1.4 * surfNoise(vec2(along * 0.28, t * 2.0));
      float lip = smoothstep(-0.3, 0.1, rel) * (1.0 - smoothstep(lipWidth * 0.45, lipWidth, rel));
      lip *= (0.8 + 0.2 * surfNoise(vec2(along * 1.3, rel * 2.0))) * mix(1.0, 0.15, backwash);

      // —— 各层泡沫的覆盖量。每层有自己的坐标系（跟着自己的水走），所以**同一个像素只让
      // 一层说了算**：新的盖住旧的（碎浪 > 冲刷 > 残沫/退浪痕），被盖住的那层覆盖量减掉。
      // 上一版五层直接相加，两张不同坐标、各自在动的网叠在一起，就是截图里的重影。
      float dRef = surfRefData.x;
      float boreMask = smoothstep(-0.5, 1.5, d) * surfRefData.y;
      float crests = 0.0, trailCover = 0.0, trailY = 0.0, trailOpen = 0.0, trailSeed = 0.0;
      for (int k = 0; k < 3; k++) {
        if (boreMask < 0.001) break;
        float phase = fract((t + float(k)) / 3.0);
        float waveK = floor((t + float(k)) / 3.0);
        float p = breakZone * (1.0 - phase) + (surfNoise(vec2(along * 0.04, waveK * 5.1 + float(k))) - 0.5) * 4.0
          + sin(along * 0.19 + float(k)) * 0.5;
        float segment = 0.35 + 0.65 * smoothstep(0.28, 0.5, surfNoise(vec2(along * 0.06 + float(k) * 13.0, waveK * 2.3)));
        float shoal = 1.0 - smoothstep(breakZone * 0.66, breakZone, p);
        float env = shoal * segment * boreMask;
        if (env < 0.001) continue;
        float lump = 0.65 + 0.35 * surfNoise(vec2(along * 0.3, float(k) * 9.0 + surfTime * 0.25));
        float crest = (1.0 - smoothstep(0.0, 1.0 + 1.3 * lump, abs(dRef - p - 0.4))) * lump;
        crest *= 0.75 + 0.25 * surfNoise(vec2(along * 1.1, (dRef - p) * 1.5));
        crests = max(crests, env * crest);
        // 浪脊身后拖的白水：三道浪的尾巴前后不重叠（相隔约 10 单位、尾长 8），取最强的一道。
        float trail = env * smoothstep(p, p + 0.8, dRef) * (1.0 - smoothstep(p + 2.0, p + 8.0, dRef));
        if (trail > trailCover) {
          trailCover = trail;
          trailY = dRef - p;
          trailOpen = 0.35 + 0.5 * smoothstep(p + 1.0, p + 7.0, dRef);
          trailSeed = float(k) * 31.0 + waveK * 7.0;
        }
      }
      float solid = max(lip, crests);

      float sheetCover = smoothstep(-0.1, 0.5, rel) * (1.0 - smoothstep(5.0, 10.0, d))
        * (1.0 - 0.5 * backwash) * (1.0 - trailCover) * (1.0 - solid);
      float age = smoothstep(0.5, 10.0, rel) * 0.75 + backwash * 0.5;
      float leftBehind = smoothstep(-maxRun * 0.95, -maxRun * 0.6, d) * smoothstep(0.1, 0.8, rel);
      float keep = smoothstep(0.45, 0.65, surfNoise(vec2(along * 0.18, d * 0.25 + t * 1.3)));
      float residueCover = leftBehind * backwash * (1.0 - smoothstep(0.75, 1.0, cycle)) * keep * 0.85;
      // 退浪痕：上一道浪推到最远处留下的一条细白线，断断续续、边缘软。它是线，不是网——
      // 用网去截一条 0.35 宽的窄带，只剩下一个个孤立的筋段，看着像刻在沙上的符号。
      float markLine = exp(-pow((d + maxRun * 0.97 + 0.35 * sin(along * 0.43) + 0.2 * sin(along * 1.3)) / 0.3, 2.0));
      float markBreaks = smoothstep(0.3, 0.55, surfNoise(vec2(along * 0.12, t * 3.1)) * 0.7 + surfNoise(vec2(along * 0.5, 2.0)) * 0.3);
      float mark = markLine * markBreaks * backwash * (1.0 - cycle) * 0.75 * (1.0 - solid);
      solid = max(solid, mark);
      float staticCover = residueCover * (1.0 - sheetCover) * (1.0 - solid);

      float lace = 0.0;
      if (trailCover > 0.001)
        lace = max(lace, surfLace(surfWorld, vec2(along + trailSeed, trailY), trailOpen, trailCover));
      if (sheetCover > 0.001)
        lace = max(lace, surfLace(surfWorld, vec2(along, rel), clamp(0.1 + age, 0.0, 0.96), sheetCover));
      if (staticCover > 0.001)
        lace = max(lace, surfLace(surfWorld, vec2(along, d * 0.6), 0.9, staticCover));

      // 岩岸段：浪是断续的，一段有一段没有——均匀的一圈白边正是要避免的。
      float broken = mix(smoothstep(0.45, 0.8, surfNoise(vec2(along * 0.045, 2.0)) * 0.55
        + surfNoise(vec2(along * 0.17, 8.0)) * 0.3 + surfNoise(surfWorld * 0.4) * 0.15),
        1.0, smoothstep(0.3, 0.8, beach));
      float foam = max(solid, lace) * broken;
      // Rock impact foam is aerated clumps and torn streaks, not the beach's cell lace.
      // World-space turbulence also avoids stretching identical holes along the shore strip.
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
      foam = mix(rockFoam, foam, smoothstep(0.15, 0.75, beach));
      // Wetness belongs to the underlying sand material; no tinted transparent
      // sheet whose edge can expose the strip triangulation.
      diffuseColor.a *= foam * surfRefData.z;
      // 潮线：大浪推到最远处留下的一条海带与浮石，在冲程之外，不随浪动。
      float strandAt = -runup * 1.5 + sin(along * 0.09) * 1.2 + sin(along * 0.31) * 0.4;
      float strand = exp(-pow((d - strandAt) / 0.28, 2.0)) * beach
        * smoothstep(0.35, 0.6, surfNoise(vec2(along * 0.25, 1.0)))
        * (0.55 + 0.45 * surfNoise(surfWorld * 2.3));
      vec2 pebbleCell = floor(surfWorld * 1.8);
      float pebble = length(fract(surfWorld * 1.8) - (0.2 + 0.6 * surfHash2(pebbleCell)));
      float pumice = step(0.94, surfHash(pebbleCell)) * (1.0 - smoothstep(0.1, 0.22, pebble)) * exp(-pow((d - strandAt) / 0.9, 2.0)) * beach;
      vec3 strandColour = mix(vec3(0.17, 0.1, 0.06), vec3(0.62, 0.6, 0.56), pumice);
      float strandA = clamp(strand * 0.85 + pumice * 0.8, 0.0, 1.0) * (1.0 - diffuseColor.a) * surfRefData.z;
      diffuseColor.rgb = mix(diffuseColor.rgb, strandColour, strandA / max(diffuseColor.a + strandA, 1e-3));
      diffuseColor.a += strandA;
      if (diffuseColor.a < 0.01) discard;`,
      )
  }
  material.customProgramCacheKey = () => 'black-sand-surf-v19'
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
