/**
 * 翡翠孤峰的溪：山涧 → 山脚 → 穿过海岸带 → 溪口入海。
 *
 * 让山、林、海岸有一条连续的成因：B1 的侵蚀沟把水引下来，水在沙滩上冲出一道缺口。
 *
 * **本模块是纯几何，不 import 地形。** 地形要用它开沙滩缺口，它若再去读地形高度，两个
 * 模块就成了循环依赖。折线是一次性从地形上"放水"得到的：从半山腰的沟谷 (a≈−1.0, r=34)
 * 出发沿最陡下降走到山脚，平地段没有梯度，改用一段弯向 a≈−1.06 的过渡曲线接到岸线。
 * `jadePeakTerrain.test.ts` 会验证这条折线仍然顺着地形往下流——地形改了这里就会红。
 *
 * **选址**：默认镜头（自 +x,−z 看）正面，离最近的椰林 5 号 ≥ 22、小舍 ≥ 27、
 * 入口栈道与水屋更远。
 *
 * 契约：海岸带（可建、平）**只上色不改高**；缺口只开在不可建的沙滩坡段。
 */

/** 世界坐标折线，自源头（山腰）到溪口（岸线）。 */
export const JADE_STREAM: readonly (readonly [number, number])[] = [
  [17.2, -26.9], // 源头，h≈20.6
  [18.3, -28.8],
  [20.3, -29.6],
  [21.2, -31.5],
  [23.7, -33.3],
  [26.8, -35.9],
  [29.9, -38.4], // 山脚，h≈3
  [30.5, -39.1],
  [31.6, -41.5],
  [31.7, -45.5],
  [31.6, -50.6],
  [33.2, -55.9],
  [36.3, -61.0],
  [39.2, -66.2], // 进入沙滩坡
  [41.0, -71.6],
  [42.7, -76.2], // 溪口，h≈−0.2
]

const SEGMENTS = JADE_STREAM.slice(1).map((end, i) => {
  const start = JADE_STREAM[i]!
  return { start, end, length: Math.hypot(end[0] - start[0], end[1] - start[1]) }
})
const TOTAL_LENGTH = SEGMENTS.reduce((sum, segment) => sum + segment.length, 0)

/** 溪的半宽：山涧窄、溪口宽。上色用；开缺口时取其一部分。 */
export function jadeStreamHalfWidth(t: number): number {
  return 1.5 + 1.6 * t * t
}

/** 点到折线的最近距离，以及最近点沿折线的归一化位置 t（0 源头，1 溪口）。 */
export function jadeStreamNearest(x: number, z: number): { distance: number; t: number } {
  let best = Infinity
  let bestT = 0
  let travelled = 0
  for (const { start, end, length } of SEGMENTS) {
    const dx = end[0] - start[0]
    const dz = end[1] - start[1]
    const u = Math.max(
      0,
      Math.min(1, ((x - start[0]) * dx + (z - start[1]) * dz) / (length * length)),
    )
    const distance = Math.hypot(x - (start[0] + dx * u), z - (start[1] + dz * u))
    if (distance < best) {
      best = distance
      bestT = (travelled + length * u) / TOTAL_LENGTH
    }
    travelled += length
  }
  return { distance: best, t: bestT }
}

/**
 * 缺口权重（0～1）：沙滩坡段挖河槽用。中线 1，向两侧在半宽处收到 0。
 * 只给沙滩坡调用；海岸带（平）与山体不调用，保持 `groundSurfaceY` 契约。
 */
export function jadeStreamChannel(x: number, z: number): number {
  const { distance, t } = jadeStreamNearest(x, z)
  const half = jadeStreamHalfWidth(t) * 0.9
  const u = Math.max(0, Math.min(1, distance / half))
  return 1 - u * u * (3 - 2 * u)
}

/**
 * 上色因子：`water` 溪水本体，`bank` 两岸的湿土/湿沙。
 * 岸宽随 t 加大，溪口一带岸带最宽，读成冲出来的湿沙扇。
 */
export function jadeStreamTone(x: number, z: number): { water: number; bank: number; t: number } {
  const { distance, t } = jadeStreamNearest(x, z)
  const half = jadeStreamHalfWidth(t)
  const smooth = (edge0: number, edge1: number) => {
    const u = Math.max(0, Math.min(1, (distance - edge0) / (edge1 - edge0)))
    return u * u * (3 - 2 * u)
  }
  const water = 1 - smooth(half * 0.55, half * 0.95)
  const bank = 1 - smooth(half * 0.9, half * (1.5 + 1.8 * t * t * t))
  return { water, bank, t }
}
