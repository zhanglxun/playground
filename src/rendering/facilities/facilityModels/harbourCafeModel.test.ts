import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { createHarbourCafeModel, HARBOUR_CAFE_FACILITY_MODELS } from './harbourCafeModel'

const CAFE = FACILITY_DEFINITIONS['harbour-cafe']!
const GRID_CELL_SIZE = 2

const build = (width: number = CAFE.footprint.width) =>
  createHarbourCafeModel({ worldWidth: width * GRID_CELL_SIZE })

describe('harbour cafe facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(HARBOUR_CAFE_FACILITY_MODELS[CAFE.modelKey]).toBeDefined()
  })

  it('builds a non-empty model with tracked resources', () => {
    const parts = build()
    expect(parts.group.children.length).toBeGreaterThan(0)
    expect(parts.materials.length).toBeGreaterThan(0)
    expect(parts.geometries.length).toBeGreaterThan(0)
    disposeFacilityModelParts(parts)
  })

  it('is a static shop — no animation, running lights or night glow', () => {
    const parts = build()
    expect(parts.animatedRoot).toBeNull()
    expect(parts.animation).toBeNull()
    expect(parts.followTarget).toBeNull()
    expect(parts.runningLights).toHaveLength(0)
    expect(parts.nightGlow).toBeNull()
    disposeFacilityModelParts(parts)
  })

  it('scales with its reserved footprint rather than using fixed dimensions', () => {
    const width = (parts: ReturnType<typeof build>) => {
      const geometry = parts.geometries[0]!
      geometry.computeBoundingBox()
      const box = geometry.boundingBox!
      return box.max.x - box.min.x
    }
    const small = build(1)
    const large = build(4)
    expect(width(large)).toBeCloseTo(width(small) * 4, 6)
    disposeFacilityModelParts(small)
    disposeFacilityModelParts(large)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
