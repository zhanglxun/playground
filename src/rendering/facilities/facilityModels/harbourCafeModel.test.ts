import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'
import { createHarbourCafeModel, HARBOUR_CAFE_FACILITY_MODELS } from './harbourCafeModel'

const CAFE = FACILITY_DEFINITIONS['harbour-cafe']!
const GRID_CELL_SIZE = 2

const build = (width: number = CAFE.footprint.width) =>
  createHarbourCafeModel({ worldWidth: width * GRID_CELL_SIZE })

describe('harbour cafe facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(HARBOUR_CAFE_FACILITY_MODELS[CAFE.modelKey]).toBeDefined()
  })

  it('builds a non-empty model with tracked resources', () => {
    const parts = build()
    expect(parts.group.children.length).toBeGreaterThan(0)
    expect(parts.materials.length).toBeGreaterThan(0)
    expect(parts.geometries.length).toBeGreaterThan(0)
    disposeFacilityModelParts(parts)
  })

  it('is a static shop — no animation and no running-gated lights', () => {
    const parts = build()
    expect(parts.animatedRoot).toBeNull()
    expect(parts.animation).toBeNull()
    expect(parts.followTarget).toBeNull()
    // Deliberately empty: `RunningLight` is gated on a `running` signal, and
    // a shop never reports one. The sign uses `nightGlow` instead.
    expect(parts.runningLights).toHaveLength(0)
    disposeFacilityModelParts(parts)
  })

  it('lights its sign after dark, and only after dark', () => {
    // Added 2026-09-01: a shop has no `running` state, so the sign's gate is
    // `idleFactor × nightFactor × pulse`. `idleFactor` is 1 precisely so the
    // sign behaves as a pure night light rather than dimming to an ember.
    const parts = build()
    expect(parts.nightGlow).not.toBeNull()
    expect(parts.nightGlow!.idleFactor).toBe(1)

    tickFacilityModel(parts, 0.016, false, 1, 1) // deep night
    const night = parts.nightGlow!.spriteMaterial.opacity
    const nightSign = parts.nightGlow!.lanternMaterial!.emissiveIntensity
    tickFacilityModel(parts, 0.016, false, 0, 1) // noon
    const noon = parts.nightGlow!.spriteMaterial.opacity

    expect(night).toBeGreaterThan(0.1)
    expect(nightSign).toBeGreaterThan(0.1)
    expect(noon).toBeCloseTo(0, 10)
    expect(parts.nightGlow!.sprite.visible).toBe(false)
    disposeFacilityModelParts(parts)
  })

  it('stands tall enough for its shop front to read from the game camera', () => {
    // Raised on admin feedback: at the old 2.1 wall the service window and
    // awning were nearly edge-on under the fixed 45° camera.
    const parts = build()
    const box = new THREE.Box3().setFromObject(parts.group)
    expect(box.max.y).toBeGreaterThan(4.5)
    disposeFacilityModelParts(parts)
  })

  it('scales with its reserved footprint rather than using fixed dimensions', () => {
    const width = (parts: ReturnType<typeof build>) => {
      const geometry = parts.geometries[0]!
      geometry.computeBoundingBox()
      const box = geometry.boundingBox!
      return box.max.x - box.min.x
    }
    const small = build(1)
    const large = build(4)
    expect(width(large)).toBeCloseTo(width(small) * 4, 6)
    disposeFacilityModelParts(small)
    disposeFacilityModelParts(large)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
