import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createFacilityInstance } from '../facilities/Facility'
import { createDefaultMapGrid } from './createDefaultMapGrid'
import { MapOccupancy, PlacementError } from './MapOccupancy'

describe('MapOccupancy', () => {
  it('occupies and releases every cell in a facility footprint', () => {
    const occupancy = new MapOccupancy(createDefaultMapGrid())
    const carousel = createFacilityInstance('carousel-1', FACILITY_DEFINITIONS.carousel, {
      x: 23,
      y: 23,
    })

    occupancy.occupyFacility(carousel, FACILITY_DEFINITIONS.carousel)

    expect(occupancy.getOccupiedCellCount()).toBe(16)
    expect(occupancy.getOccupant({ x: 23, y: 23 })).toEqual({
      entityId: 'carousel-1',
      kind: 'facility',
    })
    expect(occupancy.getOccupant({ x: 26, y: 26 })).toEqual({
      entityId: 'carousel-1',
      kind: 'facility',
    })
    expect(occupancy.release('carousel-1')).toBe(true)
    expect(occupancy.getOccupiedCellCount()).toBe(0)
    expect(occupancy.release('carousel-1')).toBe(false)
  })

  it('reports overlaps with the occupying entity', () => {
    const occupancy = new MapOccupancy(createDefaultMapGrid())
    const carousel = createFacilityInstance('carousel-1', FACILITY_DEFINITIONS.carousel, {
      x: 23,
      y: 23,
    })
    occupancy.occupyFacility(carousel, FACILITY_DEFINITIONS.carousel)

    expect(occupancy.checkPlacement([{ x: 24, y: 24 }])).toEqual({
      valid: false,
      reason: 'occupied',
      coordinate: { x: 24, y: 24 },
      occupant: { entityId: 'carousel-1', kind: 'facility' },
    })
  })

  it('distinguishes map bounds from non-buildable park cells', () => {
    const occupancy = new MapOccupancy(createDefaultMapGrid())

    expect(occupancy.checkPlacement([{ x: 50, y: 25 }])).toEqual({
      valid: false,
      reason: 'out-of-bounds',
      coordinate: { x: 50, y: 25 },
    })
    expect(occupancy.checkPlacement([{ x: 4, y: 25 }])).toEqual({
      valid: false,
      reason: 'not-buildable',
      coordinate: { x: 4, y: 25 },
    })
  })

  it('does not leave partial occupancy when placement fails', () => {
    const occupancy = new MapOccupancy(createDefaultMapGrid())
    occupancy.occupy('reserved-1', [{ x: 25, y: 25 }], 'reserved')

    expect(() =>
      occupancy.occupy(
        'facility-2',
        [
          { x: 20, y: 20 },
          { x: 25, y: 25 },
        ],
        'facility',
      ),
    ).toThrow(PlacementError)
    expect(occupancy.getOccupant({ x: 20, y: 20 })).toBeNull()
    expect(occupancy.getOccupiedCellCount()).toBe(1)
  })

  it('rejects duplicate entity occupancy and mismatched definitions', () => {
    const occupancy = new MapOccupancy(createDefaultMapGrid())
    occupancy.occupy('reserved-1', [{ x: 25, y: 25 }], 'reserved')

    expect(() => occupancy.occupy('reserved-1', [{ x: 26, y: 25 }], 'reserved')).toThrow()

    const bench = createFacilityInstance('bench-1', FACILITY_DEFINITIONS.bench, {
      x: 20,
      y: 20,
    })
    expect(() => occupancy.occupyFacility(bench, FACILITY_DEFINITIONS.carousel)).toThrow()
  })
})
