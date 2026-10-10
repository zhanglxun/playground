import { CARNIVAL_FACILITY_DEFINITIONS } from '../../../data/carnivalFacilities'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { M3_FACILITY_DEFINITIONS } from '../../../data/m3Facilities'
import { WATER_FACILITY_DEFINITIONS } from '../../../data/waterFacilities'
import { ALPINE_TRANSIT_DEFINITIONS } from '../../../data/alpineTransit'
import type { FacilityDefinition } from '../../../domain/facilities/Facility'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { FACILITY_MODEL_REGISTRY } from './facilityModelRegistry'

/**
 * Guards the migration itself (see
 * docs/planning/milestones/L2-设施模型注册表化-实施计划.md §4.2): every registry key must
 * name a facility that actually exists, and every built model must obey the
 * `FacilityModelParts` contract. The complementary "nothing got orphaned"
 * direction — that each facility still renders — stays covered
 * by `PlacedFacilityRenderer.newFacilities.test.ts`, which builds them
 * through the renderer and so exercises the inline fallback chain too.
 */

const ALL_DEFINITIONS: Record<string, FacilityDefinition> = {
  ...FACILITY_DEFINITIONS,
  ...CARNIVAL_FACILITY_DEFINITIONS,
  ...M3_FACILITY_DEFINITIONS,
  ...WATER_FACILITY_DEFINITIONS,
  ...ALPINE_TRANSIT_DEFINITIONS,
}

/** The two rides deliberately resolved outside the registry — see
 * `PlacedFacilityRenderer.createRendered`. Derived from the facility type
 * rather than the m3 data file, which also holds six facilities that *are*
 * in the registry. */
const M3_MODEL_KEYS = new Set(
  Object.values(ALL_DEFINITIONS)
    .filter(({ type }) => type === 'ferris-wheel' || type === 'roller-coaster')
    .map((definition) => definition.modelKey),
)

const KNOWN_MODEL_KEYS = new Set(
  Object.values(ALL_DEFINITIONS).map((definition) => definition.modelKey),
)

/** 动画根只是容器、运动全在子节点上的动画种类。 */
const CONTAINER_KINDS = new Set(['tow-parasail', 'jet-ski-ride', 'rail-loop', 'aerial-ropeway'])

describe('FACILITY_MODEL_REGISTRY', () => {
  it('has no orphan keys — every registered modelKey belongs to a real facility', () => {
    for (const modelKey of Object.keys(FACILITY_MODEL_REGISTRY)) {
      expect(KNOWN_MODEL_KEYS.has(modelKey), modelKey).toBe(true)
    }
  })

  it('resolves every facility — no modelKey renders an empty model', () => {
    // L2 phase two removed the inline fallback chain, so a facility whose
    // modelKey is in neither the registry nor the M3 set now builds an empty
    // group and renders as nothing in game, with no error. This is the guard
    // for that: adding a 15th facility without a builder fails here.
    const unresolved = [...KNOWN_MODEL_KEYS].filter(
      (modelKey) => !(modelKey in FACILITY_MODEL_REGISTRY) && !M3_MODEL_KEYS.has(modelKey),
    )
    expect(unresolved).toEqual([])
  })

  it('leaves exactly the two M3 large rides outside the registry', () => {
    // They predate the registry, already have an equivalent shape in
    // m3/LargeRideModels.ts and drive their own per-frame update, so
    // PlacedFacilityRenderer resolves them separately. Anything else landing
    // here would be an accidental omission.
    const outside = [...KNOWN_MODEL_KEYS].filter((key) => !(key in FACILITY_MODEL_REGISTRY))
    expect(outside.sort()).toEqual([...M3_MODEL_KEYS].sort())
  })

  it('every registered builder produces a non-empty group and disposes cleanly', () => {
    for (const [modelKey, build] of Object.entries(FACILITY_MODEL_REGISTRY)) {
      const definition = Object.values(ALL_DEFINITIONS).find((d) => d.modelKey === modelKey)!
      const parts = build({
        definition,
        worldWidth: definition.footprint.width * 2,
        worldDepth: definition.footprint.height * 2,
        facilityId: `test-${modelKey}`,
        flightRange: definition.flightRange ?? 0,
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
        flightRange: definition.flightRange ?? 0,
      })
      if (parts.animatedRoot && parts.animation && CONTAINER_KINDS.has(parts.animation.kind)) {
        // 动画根本身不动、只摆放子节点的两种水上设施：跟随目标必须是根下真正在动的
        // 那个部件（伞上的游客、第一台水上摩托），跟随根等于镜头钉在码头外不动。
        let node = parts.followTarget
        while (node && node !== parts.animatedRoot) node = node.parent
        expect(parts.followTarget, modelKey).not.toBe(parts.animatedRoot)
        expect(node, modelKey).toBe(parts.animatedRoot)
      } else if (parts.animatedRoot) {
        // Equivalence with the pre-migration `animatedRoot ?? …` fallback in
        // `getFollowWorldPosition`. See the plan's §2.3.
        expect(parts.followTarget, modelKey).toBe(parts.animatedRoot)
      }
      disposeFacilityModelParts(parts)
    }
  })
})
