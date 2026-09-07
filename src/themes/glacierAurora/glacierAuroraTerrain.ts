import type { CellTerrainOverride, GridCoordinate } from '../../domain/world/MapGrid'

export const MAP_WIDTH = 80
export const MAP_HEIGHT = 80
export const CELL_SIZE = 2
export const ORIGIN_WORLD_X = -80
export const ORIGIN_WORLD_Z = -80

export const GLACIER_TOP_Y = 8
export const GLACIER_WATER_LEVEL = 0
export const GLACIER_RADIUS_X = 60
export const GLACIER_RADIUS_Z = 46
export const GLACIER_EDGE_PROTECTION_WIDTH = 3

export type GlacierAuroraTerrainKind = 'buildable' | 'water' | 'protected'

/**
 * The world-space distance from the island centre to the ice edge at `angle`.
 *
 * Both the grid and the scene geometry consume this function. The base is the
 * polar radius of a 60 x 46 ellipse; two quiet harmonics break its silhouette
 * without turning the shelf into a collection of disconnected floes.
 */
export function glacierRadiusAt(angle: number): number {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const ellipseRadius =
    (GLACIER_RADIUS_X * GLACIER_RADIUS_Z) /
    Math.hypot(GLACIER_RADIUS_Z * cos, GLACIER_RADIUS_X * sin)
  const cove = (center: number, width: number) => {
    const distance = Math.atan2(Math.sin(angle - center), Math.cos(angle - center))
    return Math.exp(-((distance / width) ** 2))
  }
  return (
    ellipseRadius *
    (1 +
      0.05 * Math.sin(angle * 3 + 0.4) +
      0.026 * Math.sin(angle * 7 - 0.8) -
      0.14 * cove(2.5, 0.22) -
      0.1 * cove(0.5, 0.18) +
      // West-south-west: a modest continuous shelf extension replaces the
      // former detached ice arch.  It shares this same outline with the mesh
      // and terrain classifier, so it is real ice-table area rather than a
      // decorative object placed on the sea.
      0.14 * cove(-2.94, 0.28))
  )
}

export function cellCenter(cell: GridCoordinate): { x: number; z: number } {
  return {
    x: ORIGIN_WORLD_X + (cell.x + 0.5) * CELL_SIZE,
    z: ORIGIN_WORLD_Z + (cell.y + 0.5) * CELL_SIZE,
  }
}

export function classifyWorldPoint(x: number, z: number): GlacierAuroraTerrainKind {
  const radius = Math.hypot(x, z)
  const edgeRadius = glacierRadiusAt(Math.atan2(z, x))
  if (radius > edgeRadius) return 'water'

  // These protected areas keep cliffs, fractures and the full ice lip clear of
  // facilities while leaving one uninterrupted central construction surface.
  if (edgeRadius - radius <= GLACIER_EDGE_PROTECTION_WIDTH || z < -24 || z > 28) {
    return 'protected'
  }
  return 'buildable'
}

export function classifyCell(x: number, y: number): GlacierAuroraTerrainKind {
  const center = cellCenter({ x, y })
  return classifyWorldPoint(center.x, center.z)
}

export function createTerrainOverrides(): readonly CellTerrainOverride[] {
  const overrides: CellTerrainOverride[] = []
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      const terrain = classifyCell(x, y)
      if (terrain !== 'buildable') overrides.push({ coordinate: { x, y }, terrain })
    }
  }
  return overrides
}

export function protectedCells(): GridCoordinate[] {
  const cells: GridCoordinate[] = []
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      if (classifyCell(x, y) === 'protected') cells.push({ x, y })
    }
  }
  return cells
}
