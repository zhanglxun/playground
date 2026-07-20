import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createDefaultMapGrid } from '../world/createDefaultMapGrid'
import { MapOccupancy } from '../world/MapOccupancy'
import { getCenteredFacilityAnchor, planFacilityPlacement } from './BuildPlacementPlanner'

describe('BuildPlacementPlanner', () => {
  it('centers a carousel footprint around the hovered cell', () => {
    expect(getCenteredFacilityAnchor({ x: 25, y: 25 }, FACILITY_DEFINITIONS.carousel, 0)).toEqual({
      x: 24,
      y: 24,
    })

    const plan = planFacilityPlacement(
      FACILITY_DEFINITIONS.carousel,
      { x: 25, y: 25 },
      0,
      new MapOccupancy(createDefaultMapGrid()),
    )

    expect(plan.cells).toHaveLength(16)
    expect(plan.cells[0]).toEqual({ x: 24, y: 24 })
    expect(plan.cells[15]).toEqual({ x: 27, y: 27 })
    expect(plan.result).toEqual({ valid: true })
  })

  it('updates an asymmetric footprint when rotated', () => {
    const occupancy = new MapOccupancy(createDefaultMapGrid())

    const horizontal = planFacilityPlacement(
      FACILITY_DEFINITIONS.bench,
      { x: 25, y: 25 },
      0,
      occupancy,
    )
    const vertical = planFacilityPlacement(
      FACILITY_DEFINITIONS.bench,
      { x: 25, y: 25 },
      90,
      occupancy,
    )

    expect(horizontal.cells).toEqual([
      { x: 25, y: 25 },
      { x: 26, y: 25 },
    ])
    expect(vertical.cells).toEqual([
      { x: 25, y: 25 },
      { x: 25, y: 26 },
    ])
  })

  it('returns the exact invalid reason at park boundaries', () => {
    const plan = planFacilityPlacement(
      FACILITY_DEFINITIONS.carousel,
      { x: 1, y: 25 },
      0,
      new MapOccupancy(createDefaultMapGrid()),
    )

    expect(plan.result.valid).toBe(false)
    if (plan.result.valid) return
    expect(plan.result.reason).toBe('not-buildable')
  })

  it('reports an occupied preview without changing map occupancy', () => {
    const occupancy = new MapOccupancy(createDefaultMapGrid())
    occupancy.occupy('reserved-area', [{ x: 25, y: 25 }], 'reserved')

    const plan = planFacilityPlacement(
      FACILITY_DEFINITIONS.carousel,
      { x: 25, y: 25 },
      0,
      occupancy,
    )

    expect(plan.result.valid).toBe(false)
    if (plan.result.valid) return
    expect(plan.result.reason).toBe('occupied')
    expect(plan.result.occupant?.entityId).toBe('reserved-area')
    expect(occupancy.getOccupiedCellCount()).toBe(1)
  })

  it('can ignore the moving facility own occupied cells', () => {
    const occupancy = new MapOccupancy(createDefaultMapGrid())
    occupancy.occupy('bench-moving', [{ x: 25, y: 25 }], 'facility')

    const plan = planFacilityPlacement(
      FACILITY_DEFINITIONS.bench,
      { x: 25, y: 25 },
      0,
      occupancy,
      'bench-moving',
    )

    expect(plan.result).toEqual({ valid: true })
  })
})
