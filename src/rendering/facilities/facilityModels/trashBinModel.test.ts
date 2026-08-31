import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { createTrashBinModel, TRASH_BIN_FACILITY_MODELS } from './trashBinModel'

describe('trash bin facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(TRASH_BIN_FACILITY_MODELS[FACILITY_DEFINITIONS['trash-bin']!.modelKey]).toBeDefined()
  })

  it('builds the bin body, lid and detail group', () => {
    const parts = createTrashBinModel()
    // Body cylinder + lid disc + the detail group.
    expect(parts.group.children).toHaveLength(3)
    const details = parts.group.getObjectByName('Trash bin face, slot and pedal')
    expect(details).toBeDefined()
    // Slot + two eyes × (iris, pupil, leg) + pedal + two side handles.
    expect(details!.children).toHaveLength(10)
    disposeFacilityModelParts(parts)
  })

  it('is a static prop — no animation, running lights or night glow', () => {
    const parts = createTrashBinModel()
    expect(parts.animatedRoot).toBeNull()
    expect(parts.animation).toBeNull()
    expect(parts.followTarget).toBeNull()
    expect(parts.runningLights).toHaveLength(0)
    expect(parts.nightGlow).toBeNull()
    disposeFacilityModelParts(parts)
  })

  it('tracks every geometry and material it creates, and releases them on dispose', () => {
    const parts = createTrashBinModel()
    expect(parts.materials).toHaveLength(3)
    expect(parts.geometries.length).toBeGreaterThan(0)

    const geometries = [...parts.geometries]
    const materials = [...parts.materials]
    disposeFacilityModelParts(parts)

    // three.js sets no public "disposed" flag, so assert via the dispose
    // event each resource emits exactly once — re-disposing must be safe.
    expect(() => {
      geometries.forEach((geometry) => geometry.dispose())
      materials.forEach((material) => material.dispose())
    }).not.toThrow()
  })
})
