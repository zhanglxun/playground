import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CLIFF_COMBAT_CATALOG } from './cliffCombatCatalog'
import { TIERS, OBSTACLES } from '../themes/cliffFortress/defense/defenseData'

describe('崖岛战斗模型画廊', () => {
  it('covers every defined defense tier and sea obstacle without duplicate IDs', () => {
    const ids = CLIFF_COMBAT_CATALOG.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of Object.keys(TIERS)) expect(ids).toContain(`tier-${id}`)
    for (const id of Object.keys(OBSTACLES)) expect(ids).toContain(`obstacle-${id}`)
  })
  it.each(CLIFF_COMBAT_CATALOG)('$id builds a finite visible model', (item) => {
    const root = item.build()
    const box = new THREE.Box3().setFromObject(root)
    expect(box.isEmpty()).toBe(false)
    expect([...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)).toBe(true)
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose()
        const materials = Array.isArray(object.material) ? object.material : [object.material]
        materials.forEach((material) => material.dispose())
      }
    })
  })
})

it('减面候选保留原模型的整体尺度', () => {
  const candidates = CLIFF_COMBAT_CATALOG.filter(
    (item) => item.id.startsWith('polyfork-') && item.id.endsWith('-reduced'),
  )
  expect(candidates).toHaveLength(11)
  for (const reduced of candidates) {
    const original = CLIFF_COMBAT_CATALOG.find(
      (item) => item.id === reduced.id.replace(/-reduced$/, ''),
    )!
    const a = original.build(),
      b = reduced.build()
    const originalSize = new THREE.Box3().setFromObject(a).getSize(new THREE.Vector3())
    const reducedSize = new THREE.Box3().setFromObject(b).getSize(new THREE.Vector3())
    for (const axis of ['x', 'y', 'z'] as const)
      expect(reducedSize[axis] / originalSize[axis], `${reduced.id} ${axis}`).toBeGreaterThan(0.7)
    for (const root of [a, b])
      root.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose()
          ;(Array.isArray(object.material) ? object.material : [object.material]).forEach(
            (material) => material.dispose(),
          )
        }
      })
  }
})
