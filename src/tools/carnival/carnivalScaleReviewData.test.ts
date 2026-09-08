import { describe, it, expect } from 'vitest'
import { MapGrid } from '../../domain/world/MapGrid'
import { CARNIVAL_SCALE_THEMES, findCarnivalReviewSite } from './carnivalScaleReviewData'

describe('carnival scale review sites', () => {
  for (const theme of CARNIVAL_SCALE_THEMES)
    it(`${theme.id} uses real buildable land`, () => {
      const site = findCarnivalReviewSite(theme)
      const grid = new MapGrid(theme.world.mapGrid)
      for (let z = -9; z <= 9; z += 2)
        for (let x = -9; x <= 9; x += 2) {
          const coordinate = grid.worldToGrid({ x: site.x + x, z: site.z + z })!
          expect(grid.isBuildable(coordinate)).toBe(true)
        }
    })
})
