import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { createToiletModel, TOILET_FACILITY_MODELS } from './toiletModel'

const TOILET = FACILITY_DEFINITIONS['toilet']!
const GRID_CELL_SIZE = 2

const buildToilet = (width: number = TOILET.footprint.width) =>
  createToiletModel({ worldWidth: width * GRID_CELL_SIZE })

describe('toilet facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(TOILET_FACILITY_MODELS[TOILET.modelKey]).toBeDefined()
  })

  it('builds the block, roof and the koala facade group', () => {
    const parts = buildToilet()
    expect(parts.group.getObjectByName('Toilet koala face and cubicles')).toBeDefined()
    expect(parts.group.children.length).toBeGreaterThan(2)
    disposeFacilityModelParts(parts)
  })

  it('is a static prop — no animation, running lights or night glow', () => {
    const parts = buildToilet()
    expect(parts.animatedRoot).toBeNull()
    expect(parts.animation).toBeNull()
    expect(parts.followTarget).toBeNull()
    expect(parts.runningLights).toHaveLength(0)
    expect(parts.nightGlow).toBeNull()
    disposeFacilityModelParts(parts)
  })

  it('scales with its reserved footprint rather than using fixed dimensions', () => {
    const width = (parts: ReturnType<typeof buildToilet>) => {
      const geometry = parts.geometries[0]!
      geometry.computeBoundingBox()
      const box = geometry.boundingBox!
      return box.max.x - box.min.x
    }
    const small = buildToilet(1)
    const large = buildToilet(4)
    expect(width(large)).toBeCloseTo(width(small) * 4, 6)
    disposeFacilityModelParts(small)
    disposeFacilityModelParts(large)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = buildToilet()
    expect(parts.materials).toHaveLength(4)
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
