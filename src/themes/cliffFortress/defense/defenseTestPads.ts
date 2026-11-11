import type { PadDef } from './defenseData'
import { GROUND_SPACING, buildableCells, groundPadAt } from './defensePads'
import { inMainRegion } from './defenseRoads'
import { farthestPick, patrolLoop } from './defenseSites'
import { shoreDistance } from '../cliffFortressTerrain'

/**
 * 测试用的地面位（全图可建格上的具体几格）。炮位不再是写死的清单，测试要「某处的一座塔」时按位置挑最近的可建格：
 * 确定性、互相拉开 `GROUND_SPACING`，地形或可建区域调整后自动跟着挪。
 */

/** 离 (x, z) 最近的 n 个可建格，互相拉开，避开 `skip` 里的位置。 */
export function cellsNear(
  x: number,
  z: number,
  n: number,
  skip: readonly { x: number; z: number }[] = [],
): PadDef[] {
  const sorted = [...buildableCells()].sort(
    (a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z),
  )
  const out: PadDef[] = []
  for (const p of sorted) {
    if (out.length >= n) break
    const far = (q: { x: number; z: number }) =>
      Math.hypot(q.x - p.x, q.z - p.z) >= GROUND_SPACING + 1
    if (out.every(far) && skip.every(far)) out.push(p)
  }
  return out
}

/** 补给棚选址（机器人与测试共用）：离岸 ≥ 5.5、离巡逻路线 ≤ 9 的可建格里最远点采样撒开 4 个（起点取最北的）。 */
let sheds: PadDef[] | null = null
export function shedSpots(): PadDef[] {
  if (sheds) return sheds
  const loop = patrolLoop()
  // 补给站选在最大的那块连通地面里：车开得到每一个包位（被跑道 / 林地 / 湾头隔开的孤立地块不放补给棚）。
  const cand = buildableCells().filter(
    (c) => shoreDistance(c.x, c.z) >= 5.5 && loop.distance(c.x, c.z) <= 9 && inMainRegion(c.x, c.z),
  )
  const first = cand.reduce((a, b) => (b.z < a.z ? b : a))
  const picked = farthestPick(
    cand.map((c) => [c.x, c.z] as [number, number]),
    4,
    [first.x, first.z],
  )
  return (sheds = picked.map(([x, z]) => groundPadAt(x, z)!))
}

/** 离 `from` 距离在 [min, max] 里的第一块可建格（按离 min 的远近）；避开 `skip`。 */
export function cellAtDistance(
  from: { x: number; z: number },
  min: number,
  max: number,
  skip: readonly { x: number; z: number }[] = [],
): PadDef {
  const hit = buildableCells()
    .filter((c) => {
      const d = Math.hypot(c.x - from.x, c.z - from.z)
      return (
        d >= min &&
        d <= max &&
        skip.every((q) => Math.hypot(q.x - c.x, q.z - c.z) >= GROUND_SPACING + 1)
      )
    })
    .sort(
      (a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z),
    )[0]
  if (!hit) throw new Error(`离 (${from.x}, ${from.z}) ${min}–${max} 的地方没有可建格`)
  return hit
}

const anchors: Record<string, [number, number]> = {
  bay: [-12, 22],
  coast: [8, 62],
  cape: [-16, 46],
  blockBeach: [-14, 14],
  blockShoal: [-8, 36],
  blockSouth: [-4, 47],
  blockBridge: [12, -9],
  blockVillage: [4, 12],
  bridge: [8, -17],
  high: [24, 80],
}

const pick = (key: string, n: number, skip: PadDef[] = []) => cellsNear(...anchors[key]!, n, skip)

const bay = pick('bay', 3)
const coast = pick('coast', 6)
const cape = pick('cape', 2, bay)
const bridge = pick('bridge', 4)
const block1 = pick('blockBeach', 1, bay)
const block2 = pick('blockShoal', 1, [...bay, ...block1])
const block3 = pick('blockSouth', 1, [...bay, ...block1, ...block2, ...coast])
const block4 = pick('blockBridge', 1, bridge)
const block5 = pick('blockVillage', 1, [...bay, ...block1])
const high1 = pick('high', 1, coast)

/**
 * 旧测试里的位 id → 现在的地面位 id（旧 id 是写死的炮位 / 拦截位 / 补给站位；位置大致对应）。
 * 补给站（depot-N）见 `defenseTestKit.ts` 的 `shedSpots`。
 */
export const TP = {
  'bay-1': bay[0]!.id,
  'bay-2': bay[1]!.id,
  'bay-3': bay[2]!.id,
  'coast-1': coast[0]!.id,
  'coast-2': coast[1]!.id,
  'coast-3': coast[2]!.id,
  'coast-4': coast[3]!.id,
  'coast-5': coast[4]!.id,
  'coast-6': coast[5]!.id,
  'cape-1': cape[0]!.id,
  'cape-2': cape[1]!.id,
  'block-1': block1[0]!.id,
  'block-2': block2[0]!.id,
  'block-3': block3[0]!.id,
  'block-4': block4[0]!.id,
  'block-5': block5[0]!.id,
  'bridge-1': bridge[0]!.id,
  'bridge-2': bridge[1]!.id,
  'bridge-3': bridge[2]!.id,
  'bridge-4': bridge[3]!.id,
  'high-1': high1[0]!.id,
  'depot-1': shedSpots()[0]!.id,
  'depot-2': shedSpots()[1]!.id,
  'depot-3': shedSpots()[2]!.id,
  'depot-4': shedSpots()[3]!.id,
}
