import type { ThemePack } from '../../themes/types'
import { MapGrid } from '../../domain/world/MapGrid'
import { SYDNEY_THEME } from '../../themes/sydney/sydneyTheme'
import { GLACIER_AURORA_THEME } from '../../themes/glacierAurora/glacierAuroraTheme'
import { ATOLL_LAGOON_THEME } from '../../themes/atollLagoon/atollLagoonTheme'

export const CARNIVAL_SCALE_THEMES = [
  SYDNEY_THEME,
  GLACIER_AURORA_THEME,
  ATOLL_LAGOON_THEME,
] as const
export const CARNIVAL_SCALE_SAMPLES = [
  { key: 'popcorn-cart', x: -4, z: 4 },
  { key: 'balloon-cart', x: 4, z: 4 },
  { key: 'entrance-gate', x: -4, z: -4 },
  { key: 'circus-tent', x: 4, z: -4 },
] as const

/** Find a real unprotected construction patch; never clear/rewrite theme terrain.
 * Keep identical relative sample positions in all three worlds. */
export function findCarnivalReviewSite(theme: ThemePack): { x: number; z: number } {
  const grid = new MapGrid(theme.world.mapGrid)
  let best: { x: number; z: number } | null = null
  let bestDistance = Infinity
  for (let y = 5; y < grid.height - 5; y++) {
    for (let x = 5; x < grid.width - 5; x++) {
      const position = grid.gridToWorld({ x, y })
      const distance = position.x ** 2 + position.z ** 2
      if (distance >= bestDistance) continue
      let clear = true
      for (let dz = -5; dz <= 4 && clear; dz++)
        for (let dx = -5; dx <= 4; dx++) {
          if (!grid.isBuildable({ x: x + dx, y: y + dz })) {
            clear = false
            break
          }
        }
      if (clear) {
        best = { x: position.x - grid.cellSize / 2, z: position.z - grid.cellSize / 2 }
        bestDistance = distance
      }
    }
  }
  if (!best) throw new Error(`${theme.branding.cityName} 找不到尺度审核需要的 10×10 连续可建区域`)
  return best
}
