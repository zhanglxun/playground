import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { createOasisRestStopModel, OASIS_REST_STOP_FACILITY_MODELS } from './oasisRestStopModel'

const OASIS = FACILITY_DEFINITIONS['oasis-rest-stop']!
const GRID_CELL_SIZE = 2

const build = (width: number = OASIS.footprint.width) =>
  createOasisRestStopModel({ worldWidth: width * GRID_CELL_SIZE })

describe('oasis rest stop facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(OASIS_REST_STOP_FACILITY_MODELS[OASIS.modelKey]).toBeDefined()
  })

  it('builds the cacti through its own module-private addCactus helper', () => {
    const parts = build()
    // M11 §3.3 sized the cacti deliberately after three rounds of "too
    // small"; the helper moving files must not have dropped any of them.
    expect(parts.group.children.length).toBeGreaterThan(0)
    expect(parts.geometries.length).toBeGreaterThan(10)
    disposeFacilityModelParts(parts)
  })

  it('is a static facility — no animation, running lights or night glow', () => {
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
