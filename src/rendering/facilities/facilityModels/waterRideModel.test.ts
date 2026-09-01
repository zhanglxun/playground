import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'
import { createWaterRideModel, WATER_RIDE_FACILITY_MODELS } from './waterRideModel'

const RIDE = FACILITY_DEFINITIONS['water-ride']!
const GRID_CELL_SIZE = 2

const build = () =>
  createWaterRideModel({
    worldWidth: RIDE.footprint.width * GRID_CELL_SIZE,
    worldDepth: RIDE.footprint.height * GRID_CELL_SIZE,
  })

describe('water ride facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(WATER_RIDE_FACILITY_MODELS[RIDE.modelKey]).toBeDefined()
  })

  it('exposes the boat as both animated root and camera follow target', () => {
    const parts = build()
    expect(parts.animatedRoot).not.toBeNull()
    expect(parts.followTarget).toBe(parts.animatedRoot)
    disposeFacilityModelParts(parts)
  })

  it('declares the orbit-path animation sized from its own footprint', () => {
    const parts = build()
    expect(parts.animation?.kind).toBe('orbit-path')
    const animation = parts.animation as Extract<typeof parts.animation, { kind: 'orbit-path' }>
    expect(animation.semiAxisX).toBeGreaterThan(0)
    expect(animation.semiAxisZ).toBeGreaterThan(0)
    disposeFacilityModelParts(parts)
  })

  it('carries the boat around the channel while running, and parks it otherwise', () => {
    const parts = build()
    const boat = parts.animatedRoot!
    const start = boat.position.clone()

    tickFacilityModel(parts, 5, true, 1, 1)
    expect(boat.position.distanceTo(start)).toBeGreaterThan(0)

    const moving = boat.position.clone()
    tickFacilityModel(parts, 5, false, 1, 1)
    expect(boat.position.equals(moving)).toBe(true)
    disposeFacilityModelParts(parts)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(parts.geometries.length).toBeGreaterThan(0)
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
