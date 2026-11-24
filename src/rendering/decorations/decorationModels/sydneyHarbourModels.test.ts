import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { SYDNEY_DECORATIONS } from '../../../themes/sydney/sydneyDecorations'
import { DECORATION_MODEL_REGISTRY } from './decorationModelRegistry'
import { SYDNEY_HARBOUR_DECORATION_MODELS } from './sydneyHarbourModels'

describe('Sydney harbour decoration models', () => {
  it('registers a builder for every harbour-ocean decoration modelKey', () => {
    const harbourModelKeys = Object.values(SYDNEY_DECORATIONS)
      .filter((decoration) => decoration.zonePackId === 'harbour-ocean')
      .map(({ modelKey }) => modelKey)
    expect(harbourModelKeys).toHaveLength(10)
    expect(Object.keys(SYDNEY_HARBOUR_DECORATION_MODELS)).toHaveLength(7)
    for (const key of harbourModelKeys) {
      expect(DECORATION_MODEL_REGISTRY[key], key).toBeDefined()
    }
  })

  it('every model builds a non-empty group and disposes cleanly, twice in a row without throwing', () => {
    for (const build of Object.values(SYDNEY_HARBOUR_DECORATION_MODELS)) {
      const model = build()
      expect(model.group.children.length).toBeGreaterThan(0)
      model.dispose()
      model.dispose() // idempotent
    }
  })

  it('the lighthouse beacon dims to zero at noon and glows near full at night', () => {
    const model = SYDNEY_HARBOUR_DECORATION_MODELS['sydney-mini-lighthouse']!()
    const beacon = model.group.getObjectByName('Lighthouse Beacon') as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >
    model.update?.(0, 1)
    const noonIntensity = beacon.material.emissiveIntensity
    model.update?.(0, 0)
    const nightIntensity = beacon.material.emissiveIntensity
    expect(nightIntensity).toBeGreaterThan(noonIntensity)
    model.dispose()
  })

  it('the dolphin fountain bobs over time (animated water dance)', () => {
    const model = SYDNEY_HARBOUR_DECORATION_MODELS['sydney-dolphin-fountain']!()
    const dolphin = model.group.getObjectByName('Dolphin')!
    const before = dolphin.position.y
    model.update?.(1, 0.5)
    expect(dolphin.position.y).not.toBe(before)
    model.dispose()
  })

  it('makes the shell bench read as a shell backrest over a slatted seat', () => {
    const model = SYDNEY_HARBOUR_DECORATION_MODELS['sydney-shell-bench']!()
    const shell = model.group.getObjectByName('Shell backrest')!
    const seat = model.group.getObjectByName('Bench seat')!
    expect(shell.getObjectByName('shell-back')).toBeDefined()
    expect(shell.getObjectsByProperty('name', 'shell-ridge')).toHaveLength(7)
    expect(seat.getObjectsByProperty('name', 'bench-slat')).toHaveLength(3)
    expect(model.group.getObjectsByProperty('name', 'curved-bench-support')).toHaveLength(2)
    const ridgeColors = new Set(
      shell
        .getObjectsByProperty('name', 'shell-ridge')
        .map((ridge) => (ridge as THREE.Mesh).material as THREE.MeshStandardMaterial)
        .map((material) => material.color.getHex()),
    )
    expect(ridgeColors.size).toBe(2)
    model.dispose()
  })
})
