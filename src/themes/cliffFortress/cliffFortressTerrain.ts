import type { CellTerrain, CellTerrainOverride } from '../../domain/world/MapGrid'
import layout from './cliffFortressLayout.json'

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
export function containsPoint(x: number, z: number, points: readonly Point[]): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, az] = points[i]!,
      [bx, bz] = points[j]!
    if (az! > z !== bz! > z && x < ((bx! - ax!) * (z - az!)) / (bz! - az!) + ax!) inside = !inside
  }
  return inside
}
export function distanceToSegment(x: number, z: number, a: Point, b: Point): number {
  const dx = b[0]! - a[0]!,
    dz = b[1]! - a[1]!
  const t = Math.max(0, Math.min(1, ((x - a[0]!) * dx + (z - a[1]!) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(x - a[0]! - t * dx, z - a[1]! - t * dz)
}
export function shoreDistance(x: number, z: number): number {
  let distance = Infinity
  for (const polygon of [layout.waterMain, layout.outer, layout.fort]) {
    for (let i = 0; i < polygon.length; i++)
      distance = Math.min(
        distance,
        distanceToSegment(x, z, polygon[i]!, polygon[(i + 1) % polygon.length]!),
      )
  }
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
