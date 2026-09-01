import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { DROP_TOWER_CYCLE_SECONDS } from '../motionProfiles'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'
import { createDropTowerModel, DROP_TOWER_FACILITY_MODELS } from './dropTowerModel'

const TOWER = FACILITY_DEFINITIONS['drop-tower']!
const GRID_CELL_SIZE = 2

const build = () => createDropTowerModel({ worldWidth: TOWER.footprint.width * GRID_CELL_SIZE })

describe('drop tower facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(DROP_TOWER_FACILITY_MODELS[TOWER.modelKey]).toBeDefined()
  })

  it('exposes the gondola as both animated root and camera follow target', () => {
    const parts = build()
    expect(parts.animatedRoot).not.toBeNull()
    expect(parts.followTarget).toBe(parts.animatedRoot)
    disposeFacilityModelParts(parts)
  })

  it('declares the vertical-bob animation', () => {
    const parts = build()
    expect(parts.animation?.kind).toBe('vertical-bob')
    disposeFacilityModelParts(parts)
  })

  it('climbs while running and holds its pose when parked', () => {
    const parts = build()
    const gondola = parts.animatedRoot!
    const restY = gondola.position.y

    // Land in the hold-at-top phase rather than a wall-clock guess: the
    // cycle opens with a ground hold, so a round number of seconds can
    // legitimately leave the gondola still parked at the bottom.
    tickFacilityModel(parts, DROP_TOWER_CYCLE_SECONDS * 0.45, true, 1, 1)
    expect(gondola.position.y).toBeGreaterThan(restY)

    const raised = gondola.position.y
    tickFacilityModel(parts, DROP_TOWER_CYCLE_SECONDS * 0.3, false, 1, 1)
    expect(gondola.position.y).toBe(raised)
    disposeFacilityModelParts(parts)
  })

  it('keeps the crown beacon and gondola lights dim until a visitor is riding', () => {
    const parts = build()
    expect(parts.runningLights.length).toBeGreaterThan(0)

    tickFacilityModel(parts, 0.016, false, 1, 1)
    for (const light of parts.runningLights) {
      expect(light.material.emissiveIntensity).toBe(light.dimIntensity)
    }
    tickFacilityModel(parts, 0.016, true, 1, 1)
    for (const light of parts.runningLights) {
      expect(light.material.emissiveIntensity).toBe(light.litIntensity)
    }
    disposeFacilityModelParts(parts)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
