import { MapGrid } from './MapGrid'

/** Stable rectangular grid used by isolated domain and renderer tests. */
export function createDefaultMapGrid(): MapGrid {
  return new MapGrid({
    width: 50,
    height: 50,
    cellSize: 2,
    originWorldX: -50,
    originWorldZ: -50,
    buildableRadius: 42,
    buildableHalfWidth: 48,
    buildableHalfDepth: 42,
  })
}
