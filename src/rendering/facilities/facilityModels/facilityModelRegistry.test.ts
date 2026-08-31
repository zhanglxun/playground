import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { M3_FACILITY_DEFINITIONS } from '../../../data/m3Facilities'
import type { FacilityDefinition } from '../../../domain/facilities/Facility'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { FACILITY_MODEL_REGISTRY } from './facilityModelRegistry'

/**
 * Guards the migration itself (see
 * docs/planning/L2-设施模型注册表化-实施计划.md §4.2): every registry key must
 * name a facility that actually exists, and every built model must obey the
 * `FacilityModelParts` contract. The complementary "nothing got orphaned"
 * direction — that each of the 14 facilities still renders — stays covered
 * by `PlacedFacilityRenderer.newFacilities.test.ts`, which builds them
 * through the renderer and so exercises the inline fallback chain too.
 */

const ALL_DEFINITIONS: Record<string, FacilityDefinition> = {
  ...FACILITY_DEFINITIONS,
  ...M3_FACILITY_DEFINITIONS,
}

const KNOWN_MODEL_KEYS = new Set(
  Object.values(ALL_DEFINITIONS).map((definition) => definition.modelKey),
)

describe('FACILITY_MODEL_REGISTRY', () => {
  it('has no orphan keys — every registered modelKey belongs to a real facility', () => {
    for (const modelKey of Object.keys(FACILITY_MODEL_REGISTRY)) {
      expect(KNOWN_MODEL_KEYS.has(modelKey), modelKey).toBe(true)
    }
  })

  it('covers all 14 facilities once the migration finishes', () => {
    // Not an assertion on progress — just a tripwire so adding a 15th
    // facility without a builder is noticed here rather than in game.
    expect(KNOWN_MODEL_KEYS.size).toBe(14)
  })

  it('every registered builder produces a non-empty group and disposes cleanly', () => {
    for (const [modelKey, build] of Object.entries(FACILITY_MODEL_REGISTRY)) {
      const definition = Object.values(ALL_DEFINITIONS).find((d) => d.modelKey === modelKey)!
      const parts = build({
        definition,
        worldWidth: definition.footprint.width * 2,
        worldDepth: definition.footprint.height * 2,
        facilityId: `test-${modelKey}`,
      })
      expect(parts.group.children.length, modelKey).toBeGreaterThan(0)
      expect(parts.materials.length, modelKey).toBeGreaterThan(0)
      expect(parts.geometries.length, modelKey).toBeGreaterThan(0)
      expect(() => disposeFacilityModelParts(parts)).not.toThrow()
    }
  })

  it('every animated model exposes its animated root as the camera follow target', () => {
    for (const [modelKey, build] of Object.entries(FACILITY_MODEL_REGISTRY)) {
      const definition = Object.values(ALL_DEFINITIONS).find((d) => d.modelKey === modelKey)!
      const parts = build({
        definition,
        worldWidth: definition.footprint.width * 2,
        worldDepth: definition.footprint.height * 2,
        facilityId: `test-${modelKey}`,
      })
      if (parts.animatedRoot) {
        // Equivalence with the pre-migration `animatedRoot ?? …` fallback in
        // `getFollowWorldPosition`. See the plan's §2.3.
        expect(parts.followTarget, modelKey).toBe(parts.animatedRoot)
      }
      disposeFacilityModelParts(parts)
    }
  })
})
