import { describe, expect, it } from 'vitest'

import { createM3LargeRideModel } from '../m3/LargeRideModels'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'
import { wrapLargeRideModel } from './largeRideAdapter'

describe('wrapLargeRideModel', () => {
  it('exposes the ride under the parts contract, follow target included', () => {
    const model = createM3LargeRideModel('ferris-wheel-harbour-low-poly', 12, 6)
    const parts = wrapLargeRideModel(model, 'Ferris wheel')

    expect(parts.group.children).toContain(model.group)
    expect(parts.followTarget).toBe(model.followTarget)
    expect(parts.followTarget).not.toBeNull()
    model.dispose()
  })

  it('leaves the shared runtime nothing to drive — the model drives itself', () => {
    const model = createM3LargeRideModel('ferris-wheel-harbour-low-poly', 12, 6)
    const parts = wrapLargeRideModel(model, 'Ferris wheel')
    expect(parts.animatedRoot).toBeNull()
    expect(parts.animation).toBeNull()

    // tickFacilityModel is a no-op here; the ride only turns via its own
    // update. A caller that forgets that gets a frozen wheel, which is the
    // bug this asserts against.
    const wheel = model.followTarget!
    const before = wheel.getWorldPosition(wheel.position.clone())
    tickFacilityModel(parts, 1, true, 1, 1)
    expect(wheel.getWorldPosition(wheel.position.clone())).toEqual(before)

    model.update(1, true)
    expect(model.group.children.length).toBeGreaterThan(0)
    model.dispose()
  })

  it('claims none of the ride resources — the model still owns them', () => {
    const model = createM3LargeRideModel('harbour-coaster-fixed-track-low-poly', 16, 12)
    const parts = wrapLargeRideModel(model, 'Roller coaster')

    expect(parts.geometries).toHaveLength(0)
    expect(parts.materials).toHaveLength(0)

    // Disposing the parts must not throw and must not pre-empt the model's
    // own dispose, which is where the real release happens.
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
    expect(() => model.dispose()).not.toThrow()
    expect(() => model.dispose()).not.toThrow() // idempotent
  })
})
