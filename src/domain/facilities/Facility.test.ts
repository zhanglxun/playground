import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS, getFacilityDefinition } from '../../data/facilities'
import {
  createFacilityInstance,
  getFacilityOccupiedCells,
  getRotatedFootprint,
  validateFacilityDefinition,
} from './Facility'

describe('Facility', () => {
  it('creates a serializable closed facility instance', () => {
    const definition = getFacilityDefinition('carousel')
    const instance = createFacilityInstance('facility-1', definition, { x: 20, y: 21 }, 90)

    expect(instance).toEqual({
      id: 'facility-1',
      definitionId: 'carousel',
      gridPosition: { x: 20, y: 21 },
      rotation: 90,
      status: 'closed',
      level: 1,
      durability: 100,
      queueVisitorIds: [],
      ridingVisitorIds: [],
      totalRevenue: 0,
    })
  })

  it('swaps footprint dimensions at quarter turns', () => {
    const footprint = { width: 2, height: 1 }

    expect(getRotatedFootprint(footprint, 0)).toEqual({ width: 2, height: 1 })
    expect(getRotatedFootprint(footprint, 90)).toEqual({ width: 1, height: 2 })
    expect(getRotatedFootprint(footprint, 180)).toEqual({ width: 2, height: 1 })
    expect(getRotatedFootprint(footprint, 270)).toEqual({ width: 1, height: 2 })
  })

  it('enumerates occupied cells from the anchor position', () => {
    const definition = getFacilityDefinition('bench')
    const instance = createFacilityInstance('bench-1', definition, { x: 12, y: 9 }, 90)

    expect(getFacilityOccupiedCells(instance, definition)).toEqual([
      { x: 12, y: 9 },
      { x: 12, y: 10 },
    ])
  })

  it('provides configured carousel and bench definitions', () => {
    expect(FACILITY_DEFINITIONS.carousel.footprint).toEqual({ width: 4, height: 4 })
    expect(FACILITY_DEFINITIONS.carousel.buildCost).toBe(100)
    expect(FACILITY_DEFINITIONS.bench.footprint).toEqual({ width: 2, height: 1 })
    expect(FACILITY_DEFINITIONS.bench.buildCost).toBe(20)
  })

  it('rejects invalid facility definitions and instance ids', () => {
    const definition = getFacilityDefinition('bench')

    expect(() => createFacilityInstance('', definition, { x: 1, y: 1 })).toThrow()
    expect(() =>
      validateFacilityDefinition({
        ...definition,
        footprint: { width: 0, height: 1 },
      }),
    ).toThrow(RangeError)
    expect(() => validateFacilityDefinition({ ...definition, refundRate: 1.2 })).toThrow(RangeError)
  })
})
