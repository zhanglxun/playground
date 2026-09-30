import type { CellTerrain, CellTerrainOverride } from '../../domain/world/MapGrid'
import layout from './cliffFortressLayout.json'
import { containsPoint, distanceToPolygon, distanceToSegment } from '../shared/polygonField'
import { baySlopeHeight } from './cliffFortressLand'

export { containsPoint, distanceToSegment }

export type Point = readonly number[]
export const CLIFF_LAYOUT = layout
export const CLIFF_GRID = {
  width: 64,
  height: 96,
  cellSize: 2,
  originWorldX: -48,
  originWorldZ: -112,
  buildableRadius: 200,
}
export function shoreDistance(x: number, z: number): number {
  let distance = Infinity
  for (const polygon of [layout.waterMain, layout.outer, layout.fort])
    distance = Math.min(distance, distanceToPolygon(x, z, polygon))
  return distance
}
/** Complete grid cell footprint must be inland, not only the centre. Scenic rim is reserved. */
export function terrainAt(x: number, z: number): CellTerrain {
  const inland = containsPoint(x, z, layout.main)
  if (!inland)
    return containsPoint(x, z, layout.outer) || containsPoint(x, z, layout.fort)
      ? 'background'
      : 'water'
  if (shoreDistance(x, z) < 4) return 'background'
  // 湾头缓坡不在地面高度上，不能建（地面契约）；村落本来就坐在这里。
  // 按格（2×2）判断：格心在平顶上、一角伸进缓坡的格子也不行。
  for (const [dx, dz] of [
    [0, 0],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    if (baySlopeHeight(x + dx, z + dz) !== undefined) return 'protected'
  // Reservations follow the current exported landmark positions.
  if (
    distanceToSegment(
      x,
      z,
      [layout.runway[0]!, layout.runway[1]! - 22],
      [layout.runway[0]!, layout.runway[1]! + 22],
    ) < 6 ||
    (x > -9 && x < 19 && z > -2 && z < 25) ||
    z > 32
  )
    return 'protected'
  return 'buildable'
}
export function cliffTerrainOverrides(): CellTerrainOverride[] {
  const result: CellTerrainOverride[] = []
  for (let y = 0; y < CLIFF_GRID.height; y++)
    for (let x = 0; x < CLIFF_GRID.width; x++) {
      const wx = CLIFF_GRID.originWorldX + (x + 0.5) * 2,
        wz = CLIFF_GRID.originWorldZ + (y + 0.5) * 2
      const terrain = terrainAt(wx, wz)
      if (terrain !== 'buildable') result.push({ coordinate: { x, y }, terrain })
    }
  return result
}
