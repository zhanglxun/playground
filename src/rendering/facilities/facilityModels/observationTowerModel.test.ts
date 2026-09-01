import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { OBSERVATION_TOWER_CYCLE_SECONDS } from '../motionProfiles'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'
import {
  createObservationTowerModel,
  OBSERVATION_TOWER_FACILITY_MODELS,
} from './observationTowerModel'

const TOWER = FACILITY_DEFINITIONS['observation-tower']!
const GRID_CELL_SIZE = 2

const build = () =>
  createObservationTowerModel({ worldWidth: TOWER.footprint.width * GRID_CELL_SIZE })

describe('observation tower facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(OBSERVATION_TOWER_FACILITY_MODELS[TOWER.modelKey]).toBeDefined()
  })

  it('exposes the deck as both animated root and camera follow target', () => {
    const parts = build()
    expect(parts.animatedRoot).not.toBeNull()
    expect(parts.followTarget).toBe(parts.animatedRoot)
    disposeFacilityModelParts(parts)
  })

  it('declares the vertical-bob animation with a height curve', () => {
    const parts = build()
    expect(parts.animation?.kind).toBe('vertical-bob')
    disposeFacilityModelParts(parts)
  })

  it('lifts the deck while running and holds it when parked', () => {
    const parts = build()
    const deck = parts.animatedRoot!
    const restY = deck.position.y

    // Positioned by cycle fraction, not a wall-clock guess — a whole number
    // of seconds can coincide with the cycle's own ground hold.
    tickFacilityModel(parts, OBSERVATION_TOWER_CYCLE_SECONDS * 0.45, true, 1, 1)
    expect(deck.position.y).toBeGreaterThan(restY)

    const raised = deck.position.y
    tickFacilityModel(parts, OBSERVATION_TOWER_CYCLE_SECONDS * 0.3, false, 1, 1)
    expect(deck.position.y).toBe(raised)
    disposeFacilityModelParts(parts)
  })

  it('keeps its beacons dim until a visitor is aboard', () => {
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
