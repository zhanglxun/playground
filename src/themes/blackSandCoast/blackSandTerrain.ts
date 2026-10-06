import * as THREE from 'three'
import type { CellTerrain, CellTerrainOverride } from '../../domain/world/MapGrid'
import { headlandFactor, headlandProfile } from './blackSandHeadland'
import { lavaFactor, lavaProfile } from './blackSandLava'

/**
 * 黑沙火山岸的地形：一个高度场函数（翡翠孤峰同一套路，见 `jadePeakTerrain.ts`）。
 *
 * 岛是**以原点为心的星形**：岸线是方位角的函数。这样浪带、湿沙、潮线都能按"方位 × 离水线
 * 距离"参数化，和翡翠孤峰的岸浪同构。坐标约定：`+z` 是南（默认镜头从南边看过来），
 * `+x` 是东。方位角 `θ = atan2(z, x)`，南 = π/2。
 *
 * 剖面（按方位不同，自岛心向外）：
 * ```
 *   火山          北端一座矮而宽的盾形火山，浅火山口
 *   r < edge      苔原平地，GROUND_Y（可建）
 *   edge～shore   南岸：30 单位宽的黑沙缓坡；其余：7 单位的低矮岩岸
 *   shore 之外    南岸：浅而宽的沙质陆架，外侧一道沙坝（碎浪线在它上面起）
 *                 其余：较快降到深水
 * ```
 *
 * 设计与概念图见 `docs/design/specs/黑沙火山岸-场景设计.md`。
 */

/** 可建地面高度。和翡翠孤峰一样压到 3：陆地只比水面高一点，沙滩才缓。 */
export const GROUND_Y = 3

const ABYSS_Y = -13

/** 苔原外缘的基准半径（形状半径，乘上 `lobe` 才是世界半径）。 */
const COAST_EDGE = 108
const BEACH_WIDTH = 30
const ROCKY_WIDTH = 7
/** 南岸往里收的深度：沙滩是一道浅弯，不是平直的一条。 */
const BAY_PULL = 9

/** 火山：中心、火山口边缘半径、山脚半径、相对地面的高度、火山口深度。 */
/**
 * 火山：中心、火山口边缘半径、山脚半径、相对地面的高度、火山口深度。
 *
 * 2026-10-03 对标概念图重排：火山要**又大又宽、压在岛的北缘**，北坡直接落进海里；
 * 放在岛内当一个独立圆锥（之前 z=-57、高 18）会读成"草地上摆了个物件"。
 */
export const VOLCANO = { x: -4, z: -72, rim: 15, foot: 50, height: 23, crater: 5 } as const

/**
 * 苔原上的岩组（受保护的小土丘 + 一簇石头）。
 *
 * 概念图里内陆的石头是**成簇、靠岸**的；上一版六块大石均匀撒在平地中间，读成草地上的波点。
 * 这里沿岸内侧 14～20 单位放六簇（避开沙滩、岬角、熔岩、火山），再在平地上留两簇。
 */
export const TUNDRA_OUTCROPS: readonly (readonly [number, number])[] = [
  ...[-2.75, -2.2, -0.95, -0.42, 0.5, 2.88].map((angle, i) => {
    const r = (coastEdgeAt(angle) - 15 - (i % 2) * 4) * lobe(angle)
    return [Math.round(Math.cos(angle) * r), Math.round(Math.sin(angle) * r)] as const
  }),
  // 平地上的几簇：分散在整片苔原上，彼此隔开，给大片留空的草地一点节奏。
  [-38, 18],
  [40, -14],
  [-64, -8],
  [64, 20],
  [8, 44],
  [-34, 44],
]
export function tundraOutcropRelief(x: number, z: number): number {
  let relief = 0
  for (const [cx, cz] of TUNDRA_OUTCROPS) {
    if (Math.abs(x - cx) > 4.6 || Math.abs(z - cz) > 4.6) continue
    const d = Math.hypot(x - cx, z - cz)
    if (d < 4.6) relief = Math.max(relief, 0.7 * (1 - THREE.MathUtils.smoothstep(d, 0.6, 4.6)))
  }
  return relief
}

/**
 * 苔原中间的一汪小湖（tjörn）：开场镜头正中原本是一整片空草地。不规则的浅碗，
 * 湖面在 `TARN.water`，湖岸一圈低于可建面所以不可建，草丛会自己长上去（见 flora）。
 */
export const TARN = { x: 4, z: 20, radius: 5.2, depth: 1.5, water: GROUND_Y - 0.32 } as const

/** 湖岸半径随方位起伏，不是正圆。 */
export function tarnRadiusAt(angle: number): number {
  return TARN.radius * (1 + 0.16 * Math.sin(angle * 3 + 1.1) + 0.08 * Math.sin(angle * 5 - 0.7))
}

export function tarnDepression(x: number, z: number): number {
  const dx = x - TARN.x,
    dz = z - TARN.z
  if (Math.abs(dx) > TARN.radius * 1.3 || Math.abs(dz) > TARN.radius * 1.3) return 0
  const d = Math.hypot(dx, dz) / tarnRadiusAt(Math.atan2(dz, dx))
  return d >= 1 ? 0 : TARN.depth * (1 - THREE.MathUtils.smoothstep(d, 0.25, 1))
}

/** 岛形：几个低频谐波，不加噪声。 */
export function lobe(angle: number): number {
  return (
    1 +
    0.09 * Math.sin(angle * 2 + 2.3) +
    0.06 * Math.sin(angle * 3 - 0.4) +
    0.04 * Math.sin(angle * 5 + 1.9) +
    (1 - beachWeight(angle)) *
      THREE.MathUtils.smoothstep(
        Math.abs(Math.atan2(Math.sin(angle - 0.12), Math.cos(angle - 0.12))),
        0.45,
        0.65,
      ) *
      (0.018 * Math.sin(angle * 9 + 0.6) + 0.009 * Math.sin(angle * 17 - 1.1))
  )
}

/**
 * 黑沙滩的方位权重（0～1）：南岸一段，西端止于石柱岬角，东端在东南。
 * 两端 0.18 弧度的过渡，岩岸与沙滩之间没有硬接缝。
 */
export function beachWeight(angle: number): number {
  // 把角度挪到以南（π/2）为中心的 (-π, π]。
  let a = angle - (Math.PI / 2 + 0.02)
  a = Math.atan2(Math.sin(a), Math.cos(a))
  return 1 - THREE.MathUtils.smoothstep(Math.abs(a), 0.5, 0.68)
}

/** 苔原外缘（形状半径）。沙滩段往里收成浅弯。 */
export function coastEdgeAt(angle: number): number {
  const w = beachWeight(angle)
  return COAST_EDGE - BAY_PULL * w * (0.6 + 0.4 * Math.cos((angle - Math.PI / 2) * 2.4))
}

/**
 * 碎浪线的参考岸线（形状半径）：按"整条岸都是沙滩"算的水线。
 *
 * 碎浪线如果按真实水线等距画，沙滩两头水线往里一收，浪线就跟着拐直角、把沙滩框起来。
 * 外海的浪不认识岸线的拐角：它们沿这条平滑参考线排开，在沙滩两头延伸出去、淡掉。
 */
export function breakerLineAt(angle: number): number {
  return COAST_EDGE - BAY_PULL * (0.6 + 0.4 * Math.cos((angle - Math.PI / 2) * 2.4)) + BEACH_WIDTH
}

/** 碎浪线的方位权重：比沙滩略宽，浪线在沙滩两头之外再淡出一段。 */
export function breakerWeight(angle: number): number {
  let a = angle - (Math.PI / 2 + 0.02)
  a = Math.atan2(Math.sin(a), Math.cos(a))
  return 1 - THREE.MathUtils.smoothstep(Math.abs(a), 0.42, 0.95)
}

/** 水线（形状半径）。 */
export function shoreAt(angle: number): number {
  const w = beachWeight(angle)
  return coastEdgeAt(angle) + THREE.MathUtils.lerp(ROCKY_WIDTH, BEACH_WIDTH, w)
}

export function shapedRadius(x: number, z: number): number {
  return Math.hypot(x, z) / lobe(Math.atan2(z, x))
}

/** 某方位上形状半径 → 世界半径的换算系数。 */
export function worldScaleAt(angle: number): number {
  return lobe(angle)
}

/** Shared warped polar coordinates keep crater colour, gullies and relief aligned. */
export function volcanoCoordinates(x: number, z: number): { d: number; theta: number } {
  const dx = (x - VOLCANO.x) / 1.1
  const dz = (z - VOLCANO.z) / 0.85
  const theta = Math.atan2(dz, dx)
  const shoulder = 1 + 0.065 * Math.sin(theta * 3 + 0.4) + 0.035 * Math.sin(theta * 7 - 0.8)
  return { d: Math.hypot(dx, dz) / shoulder, theta }
}

/**
 * 火山外坡上的放射沟（-1 沟底 … +1 沟脊）与旧熔岩舌（0～1）。
 *
 * 沟距不等（相位里叠了两个谐波），两档尺度；熔岩舌是三条朝南（朝默认镜头）的窄带，
 * 从口沿下来，越过山脚一点再收成圆头。配色与高度都读这两个数，沟与色带对得上。
 */
export function volcanoSurface(x: number, z: number): { flute: number; flow: number; u: number } {
  const { d, theta } = volcanoCoordinates(x, z)
  const u = (d - VOLCANO.rim) / (VOLCANO.foot - VOLCANO.rim)
  if (u <= 0 || u >= 1.12) return { flute: 0, flow: 0, u }
  const main = Math.sin(
    theta * 11 + 2.2 * Math.sin(theta * 3 + 0.6) + 0.9 * Math.sin(theta * 5 - 1.1) + u * 1.2,
  )
  const fine = Math.sin(theta * 27 + 1.4 * Math.sin(theta * 4) + u * 3)
  const flute =
    (Math.sign(main) * Math.abs(main) ** 0.7 * 0.8 + fine * 0.2) *
    THREE.MathUtils.smoothstep(u, 0.04, 0.22)
  let flow = 0
  for (const [centre, width, length] of [
    [Math.PI / 2 - 0.35, 0.09, 0.8],
    [Math.PI / 2 + 0.22, 0.07, 0.7],
    [Math.PI / 2 + 0.75, 0.1, 0.85],
  ] as const) {
    let a = theta - centre
    a = Math.atan2(Math.sin(a), Math.cos(a))
    // 越往下越宽一点，末端是圆头。
    const w = width * (0.7 + 0.6 * u)
    flow = Math.max(
      flow,
      (1 - THREE.MathUtils.smoothstep(Math.abs(a), w * 0.6, w)) *
        (1 - THREE.MathUtils.smoothstep(u, length - 0.1, length)),
    )
  }
  return { flute, flow, u }
}

/** 火山高出地面的部分（≥ 0）。浅火山口、盾形外坡、放射沟、旧熔岩舌。 */
export function volcanoRelief(x: number, z: number): number {
  const { d, theta } = volcanoCoordinates(x, z)
  if (d < VOLCANO.rim) {
    // 火山口：碗底比口沿低 `crater`，口沿处正好接上外坡顶。口沿内侧陡。
    const u = d / VOLCANO.rim
    const innerU = u + 0.04 * Math.sin(theta * 7 + 1.3) * Math.sin(Math.PI * u)
    const innerProfile =
      innerU < 0.4
        ? 0.02 * (innerU / 0.4) ** 2
        : innerU < 0.64
          ? THREE.MathUtils.lerp(0.02, 0.22, (innerU - 0.4) / 0.24)
          : innerU < 0.76
            ? THREE.MathUtils.lerp(0.22, 0.26, (innerU - 0.64) / 0.12)
            : THREE.MathUtils.lerp(0.26, 1, (innerU - 0.76) / 0.24)
    return (
      VOLCANO.height -
      VOLCANO.crater * (1 - innerProfile) +
      (0.65 * Math.sin(theta * 3) + 0.3 * Math.sin(theta * 7)) * u ** 3
    )
  }
  const { flute, flow, u } = volcanoSurface(x, z)
  if (u >= 1.12) return 0
  // Broken slope planes: steep upper scoria, a shoulder and a shallow apron.
  // Angularly varying break positions prevent concentric terrace rings.
  const slopeU = u + 0.035 * Math.sin(theta * 7 + 0.8) * Math.sin(Math.PI * Math.min(u, 1))
  const profile =
    slopeU < 0.2
      ? THREE.MathUtils.lerp(1, 0.63, slopeU / 0.2)
      : slopeU < 0.52
        ? THREE.MathUtils.lerp(0.63, 0.24, (slopeU - 0.2) / 0.32)
        : slopeU < 0.82
          ? THREE.MathUtils.lerp(0.24, 0.04, (slopeU - 0.52) / 0.3)
          : Math.max(0, THREE.MathUtils.lerp(0.04, 0, (slopeU - 0.82) / 0.18))
  const relief =
    (VOLCANO.height + 0.65 * Math.sin(theta * 3) + 0.3 * Math.sin(theta * 7)) * profile +
    flute * 1.8 * profile ** 0.5 +
    flow * 0.9 * (1 - u * 0.5)
  return Math.max(0, relief)
}

/** 地面高度，不含石柱带下的压低（石柱的柱头高度按它取）。 */
export function blackSandSurfaceHeight(x: number, z: number): number {
  const angle = Math.atan2(z, x)
  const r = shapedRadius(x, z)
  const edge = coastEdgeAt(angle)
  const base = baseHeight(x, z, angle, r, edge)
  const frame = { edge, shore: shoreAt(angle) }
  let h = base
  const factor = headlandFactor(angle, r, frame)
  // 岬角只抬高、不压低：朝沙滩那一侧的剖面低于沙滩时，压下去的沙滩会被海水漫过。
  if (factor > 0) h += (Math.max(base, headlandProfile(angle, r, frame, GROUND_Y)) - base) * factor
  // 熔岩三角洲：比苔原低一截、伸进海里，外缘一道低崖。
  const lava = lavaFactor(angle, r, frame)
  if (lava > 0) h += (lavaProfile(angle, r, frame, x, z) - h) * lava
  return h
}

/** 没有岬角时的地面高度（浪带沿它铺：岬角上的那段浪被石柱挡住，不能被抬到柱头上）。 */
export function blackSandBaseHeight(x: number, z: number): number {
  const angle = Math.atan2(z, x)
  return baseHeight(x, z, angle, shapedRadius(x, z), coastEdgeAt(angle))
}

/** 某点的岬角抬升系数（0～1）。 */
export function headlandAt(x: number, z: number): number {
  const angle = Math.atan2(z, x)
  const r = shapedRadius(x, z)
  return headlandFactor(angle, r, { edge: coastEdgeAt(angle), shore: shoreAt(angle) })
}

/** 某点的熔岩地权重（0～1）。 */
export function lavaAt(x: number, z: number): number {
  const angle = Math.atan2(z, x)
  const r = shapedRadius(x, z)
  return lavaFactor(angle, r, { edge: coastEdgeAt(angle), shore: shoreAt(angle) })
}

/** 石柱带下面把地面压低 2.4：柱缝里不能冒出地面来。 */
export function columnSink(x: number, z: number): number {
  const angle = Math.atan2(z, x)
  const r = shapedRadius(x, z)
  const edge = coastEdgeAt(angle)
  const factor = headlandFactor(angle, r, { edge, shore: shoreAt(angle) })
  return (
    2.4 *
    THREE.MathUtils.smoothstep(factor, 0.02, 0.05) *
    THREE.MathUtils.smoothstep(r, edge - 10, edge - 9)
  )
}

/** 任意点的地面高度，水面在 0。含石柱岬角（柱带下压低 2.4）。 */
export function blackSandHeight(x: number, z: number): number {
  return blackSandSurfaceHeight(x, z) - columnSink(x, z)
}

function baseHeight(x: number, z: number, angle: number, r: number, edge: number): number {
  const shore = shoreAt(angle)
  const w = beachWeight(angle)
  // 火山的北坡一直延伸到岩岸、落进海里（概念图里火山压在岛缘），所以只在水线附近收掉。
  const volcano = volcanoRelief(x, z) * (1 - THREE.MathUtils.smoothstep(r, edge - 1, shore))

  if (r < edge) return GROUND_Y + volcano + tundraOutcropRelief(x, z) - tarnDepression(x, z)
  if (r < shore) {
    const t = (r - edge) / (shore - edge)
    // 沙滩：smoothstep 剖面，靠水线一端越来越平，浪才铺得开。岩岸：上缘一折就下去。
    const sand = GROUND_Y * (1 - THREE.MathUtils.smoothstep(t, 0, 1)) - 0.25 * t
    const rock = (GROUND_Y + volcano) * (1 - Math.pow(t, 0.7)) - 0.4 * t
    return THREE.MathUtils.lerp(rock, sand, w)
  }
  const out = r - shore
  // 沙质陆架：宽、浅，在 15 单位外有一道沙坝（碎浪线从它上面起）。
  const shelf =
    THREE.MathUtils.lerp(-0.25, -2.8, THREE.MathUtils.smoothstep(out, 0, 26)) +
    1.1 * Math.exp(-(((out - 15) / 4) ** 2))
  const sandFloor = THREE.MathUtils.lerp(shelf, ABYSS_Y, THREE.MathUtils.smoothstep(out, 30, 70))
  // 岩岸外一圈浅礁台：12～16 单位宽、1～2 深，透过海面是一圈绿松石色的浅水——
  // 概念图（以及翡翠孤峰）最抓眼的就是这圈浅水光环。礁台上有深浅斑块（水下岩块）。
  const reefPatch =
    0.5 * Math.sin(x * 0.21 + Math.sin(z * 0.17) * 2) * Math.sin(z * 0.19 - x * 0.07)
  const shelfWidth = 13 + 3 * Math.sin(angle * 5 + 1.2)
  const rockFloor = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(-0.4, -1.7, THREE.MathUtils.smoothstep(out, 0, shelfWidth)) +
      reefPatch * 0.5,
    ABYSS_Y,
    THREE.MathUtils.smoothstep(out, shelfWidth, shelfWidth + 30),
  )
  // 海床的方位过渡比沙滩本身宽得多：按沙滩权重硬切，陆架两侧会是两条笔直的径向边，
  // 全景里读成一块方形浅水。
  return THREE.MathUtils.lerp(rockFloor, sandFloor, seabedWeight(angle))
}

/** 沙质陆架的方位权重：比 {@link beachWeight} 宽而软。 */
export function seabedWeight(angle: number): number {
  let a = angle - (Math.PI / 2 + 0.02)
  a = Math.atan2(Math.sin(a), Math.cos(a))
  return 1 - THREE.MathUtils.smoothstep(Math.abs(a), 0.3, 1.25)
}

export const BLACK_SAND_GRID = {
  width: 176,
  height: 176,
  cellSize: 2,
  originWorldX: -176,
  originWorldZ: -176,
  buildableRadius: 300,
}

export function cellCentre(x: number, y: number): [number, number] {
  return [
    BLACK_SAND_GRID.originWorldX + (x + 0.5) * BLACK_SAND_GRID.cellSize,
    BLACK_SAND_GRID.originWorldZ + (y + 0.5) * BLACK_SAND_GRID.cellSize,
  ]
}

/** 地形分类由高度场推导：整格四角都在 `GROUND_Y` 上才可建。 */
export function blackSandTerrainAt(worldX: number, worldZ: number): CellTerrain {
  const half = BLACK_SAND_GRID.cellSize / 2
  let lowest = Infinity,
    highest = -Infinity
  for (const dx of [-half, half])
    for (const dz of [-half, half]) {
      const h = blackSandHeight(worldX + dx, worldZ + dz)
      lowest = Math.min(lowest, h)
      highest = Math.max(highest, h)
    }
  if (highest <= -0.15) return 'water'
  if (lowest < GROUND_Y - 0.01 || highest > GROUND_Y + 0.01) return 'background'
  return 'buildable'
}

export function blackSandTerrainOverrides(): CellTerrainOverride[] {
  const result: CellTerrainOverride[] = []
  for (let y = 0; y < BLACK_SAND_GRID.height; y++)
    for (let x = 0; x < BLACK_SAND_GRID.width; x++) {
      const terrain = blackSandTerrainAt(...cellCentre(x, y))
      if (terrain !== 'buildable') result.push({ coordinate: { x, y }, terrain })
    }
  return result
}

/** 可建格、陆地格（高于水面）与两者之比。 */
export function blackSandBuildableStats(): { buildable: number; land: number; ratio: number } {
  let buildable = 0,
    land = 0
  for (let y = 0; y < BLACK_SAND_GRID.height; y++)
    for (let x = 0; x < BLACK_SAND_GRID.width; x++) {
      const [wx, wz] = cellCentre(x, y)
      // Count the visible cliff footprint, not its hidden substrate lowered beneath columns.
      if (blackSandSurfaceHeight(wx, wz) > 0) land++
      if (blackSandTerrainAt(wx, wz) === 'buildable') buildable++
    }
  return { buildable, land, ratio: buildable / land }
}
