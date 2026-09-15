import type { GridCoordinate } from '../world/MapGrid'
import type { RoadCell } from '../world/RoadNetwork'
export const paradeCellKey = ({ x, y }: GridCoordinate) => `${x}:${y}`
export const adjacentCells = ({ x, y }: GridCoordinate): GridCoordinate[] => [
  { x: x + 1, y },
  { x, y: y + 1 },
  { x: x - 1, y },
  { x, y: y - 1 },
]
export type ParadeRouteResult =
  | { valid: true; cells: GridCoordinate[]; message: string }
  | { valid: false; cells: GridCoordinate[]; message: string }
/** Only the component touching the entrance is bound. Stable ordering survives save/reload. */
export function extractParadeRoute(
  roads: readonly RoadCell[],
  entrance: GridCoordinate,
  reverse = false,
): ParadeRouteResult {
  const lanes = new Map(
    roads
      .filter((r) => r.style === 'parade-lane')
      .map((r) => [paradeCellKey(r.coordinate), r.coordinate]),
  )
  const start = paradeCellKey(entrance)
  if (!lanes.has(start))
    return { valid: false, cells: [entrance], message: '起点门的入口旗前需要一格巡游车道。' }
  const seen = new Set([start]),
    cells: GridCoordinate[] = [{ ...entrance }]
  for (let i = 0; i < cells.length; i++)
    for (const next of adjacentCells(cells[i]!)) {
      const key = paradeCellKey(next)
      if (lanes.has(key) && !seen.has(key)) {
        seen.add(key)
        cells.push(next)
      }
    }
  const blocks = cells.filter(({ x, y }) =>
    [
      { x: x + 1, y },
      { x, y: y + 1 },
      { x: x + 1, y: y + 1 },
    ].every((c) => seen.has(paradeCellKey(c))),
  )
  if (blocks.length)
    return {
      valid: false,
      cells: blocks.flatMap(({ x, y }) => [
        { x, y },
        { x: x + 1, y },
        { x, y: y + 1 },
        { x: x + 1, y: y + 1 },
      ]),
      message: '巡游车道不能铺成 2×2 实心块，请保留单格宽闭环。',
    }
  const open = cells.filter(
    (c) => adjacentCells(c).filter((n) => seen.has(paradeCellKey(n))).length < 2,
  )
  if (open.length)
    return {
      valid: false,
      cells: open,
      message: '巡游车道尚未闭合，红色标记处的车道只接了一格，需要再接一格才能围成环。',
    }
  const crossing = cells.filter(
    (c) => adjacentCells(c).filter((n) => seen.has(paradeCellKey(n))).length > 2,
  )
  if (crossing.length)
    return {
      valid: false,
      cells: crossing,
      message:
        '巡游车道在红色标记处与自身或另一段车道交叉了，系统暂不支持车道立交，请改线避开、留出至少一格间隔。',
    }
  const ordered: GridCoordinate[] = [{ ...entrance }]
  let previous = start
  const first = adjacentCells(entrance).filter((n) => seen.has(paradeCellKey(n)))[reverse ? 1 : 0]!
  let current = first
  while (paradeCellKey(current) !== start) {
    ordered.push(current)
    const next = adjacentCells(current).find(
      (n) => seen.has(paradeCellKey(n)) && paradeCellKey(n) !== previous,
    )!
    previous = paradeCellKey(current)
    current = next
  }
  return { valid: true, cells: ordered, message: `已绑定 ${ordered.length} 格闭环车道。` }
}
