import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { GUANGZHOU_DECORATIONS } from '../../../themes/guangzhou/guangzhouDecorations'
import { GUANGZHOU_LION_DANCE_DECORATION_MODELS } from './guangzhouLionDanceModels'

describe('Guangzhou lion-dance decoration models', () => {
  it('registers a builder for every lion-dance-playground decoration modelKey', () => {
    const lionDanceModelKeys = Object.values(GUANGZHOU_DECORATIONS)
      .filter((decoration) => decoration.zonePackId === 'lion-dance-playground')
      .map(({ modelKey }) => modelKey)
    expect(lionDanceModelKeys).toHaveLength(6)
    for (const key of lionDanceModelKeys) {
      expect(GUANGZHOU_LION_DANCE_DECORATION_MODELS[key], key).toBeDefined()
    }
  })

  it('every model builds a non-empty group and disposes cleanly, twice in a row without throwing', () => {
    for (const build of Object.values(GUANGZHOU_LION_DANCE_DECORATION_MODELS)) {
      const model = build()
      expect(model.group.children.length).toBeGreaterThan(0)
      model.dispose()
      model.dispose() // idempotent
    }
  })

  it('the lantern string both glows brighter at night and sways over time (animated + nightGlow together)', () => {
    const model = GUANGZHOU_LION_DANCE_DECORATION_MODELS['guangzhou-lantern-string']!()
    const lantern = model.group.children.find((child) => child.type === 'Group')!
    const rotationBefore = lantern.rotation.z

    model.update?.(0, 1)
    const lanternMesh = lantern.children[0] as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >
    const noonIntensity = lanternMesh.material.emissiveIntensity
    model.update?.(0, 0)
    const nightIntensity = lanternMesh.material.emissiveIntensity
    expect(nightIntensity).toBeGreaterThan(noonIntensity)

    model.update?.(1.5, 0)
    expect(lantern.rotation.z).not.toBe(rotationBefore)
    model.dispose()
  })
})
