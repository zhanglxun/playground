import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { CLOCK_TOWER_FACILITY_MODELS, createClockTowerModel } from './clockTowerModel'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'

const TOWER = FACILITY_DEFINITIONS['clock-tower']!
const GRID_CELL_SIZE = 2
const build = () => createClockTowerModel({ worldWidth: TOWER.footprint.width * GRID_CELL_SIZE })

describe('clock tower facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(CLOCK_TOWER_FACILITY_MODELS[TOWER.modelKey]).toBeDefined()
  })

  it('stands tall enough to work as a wayfinding landmark', () => {
    // Its whole reason to exist is being visible from across the park, so
    // height is the one property worth locking down.
    const parts = build()
    const box = new THREE.Box3().setFromObject(parts.group)
    expect(box.max.y).toBeGreaterThan(9)
    disposeFacilityModelParts(parts)
  })

  it('carries a dial on all four sides', () => {
    // A clock has no counter or door, so no side is "the front" — a tower
    // that only tells the time one way is useless as a landmark.
    const parts = build()
    const dials = parts.group.getObjectByName('Clock Tower Dials')!
    const faceCentres = dials.children.filter(
      (child) =>
        child instanceof THREE.Mesh &&
        child.geometry instanceof THREE.CylinderGeometry &&
        child.geometry.parameters.height < 0.15,
    )
    const sides = new Set(
      faceCentres.map((mesh) => `${Math.sign(mesh.position.x)}:${Math.sign(mesh.position.z)}`),
    )
    expect(sides.size).toBe(4)
    disposeFacilityModelParts(parts)
  })

  it('lights its dials after dark, and only after dark', () => {
    const parts = build()
    expect(parts.nightGlow).not.toBeNull()
    // A public facility never reports `running`, so `idleFactor` alone gates
    // the glow — 1 makes it a pure night light.
    expect(parts.nightGlow!.idleFactor).toBe(1)

    tickFacilityModel(parts, 0.016, false, 1, 1)
    expect(parts.nightGlow!.lanternMaterial!.emissiveIntensity).toBeGreaterThan(0.1)
    tickFacilityModel(parts, 0.016, false, 0, 1)
    expect(parts.nightGlow!.lanternMaterial!.emissiveIntensity).toBeCloseTo(0, 10)
    disposeFacilityModelParts(parts)
  })

  it('is static — a public facility never reports running, so animation would never play', () => {
    const parts = build()
    expect(parts.animation).toBeNull()
    expect(parts.animatedRoot).toBeNull()
    expect(parts.followTarget).toBeNull()
    disposeFacilityModelParts(parts)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
    expect(parts.nightGlow).toBeNull()
  })
})
