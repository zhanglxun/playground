import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'
import { createParaglidingModel, PARAGLIDING_FACILITY_MODELS } from './paraglidingModel'

const PARAGLIDING = FACILITY_DEFINITIONS['paragliding']!
const GRID_CELL_SIZE = 2

const build = () =>
  createParaglidingModel({
    worldWidth: PARAGLIDING.footprint.width * GRID_CELL_SIZE,
    worldDepth: PARAGLIDING.footprint.height * GRID_CELL_SIZE,
  })

describe('paragliding facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(PARAGLIDING_FACILITY_MODELS[PARAGLIDING.modelKey]).toBeDefined()
  })

  it('exposes the glider as both animated root and camera follow target', () => {
    // The renderer's `followTarget ??= animatedRoot` fallback only covers the
    // inline builders, so a migrated ride must set this itself or camera
    // follow silently breaks. See the plan §0.
    const parts = build()
    expect(parts.animatedRoot).not.toBeNull()
    expect(parts.followTarget).toBe(parts.animatedRoot)
    disposeFacilityModelParts(parts)
  })

  it('declares the orbit-path animation the shared runtime knows how to drive', () => {
    const parts = build()
    expect(parts.animation?.kind).toBe('orbit-path')
    disposeFacilityModelParts(parts)
  })

  it('circles while running and holds its pose when parked', () => {
    const parts = build()
    const glider = parts.animatedRoot!
    const start = glider.position.clone()

    tickFacilityModel(parts, 4, true, 1, 1)
    expect(glider.position.distanceTo(start)).toBeGreaterThan(0)

    const airborne = glider.position.clone()
    tickFacilityModel(parts, 4, false, 1, 1)
    expect(glider.position.equals(airborne)).toBe(true)
    disposeFacilityModelParts(parts)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(parts.materials.length).toBeGreaterThan(0)
    expect(parts.geometries.length).toBeGreaterThan(0)
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
