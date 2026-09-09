import { expect, it } from 'vitest'
import * as THREE from 'three'
import { buildCarnivalParadePreview } from './carnivalParadePreview'

it('one gallery asset keeps its gate fixed, pauses the orbit and disposes both components once', () => {
  const preview = buildCarnivalParadePreview()
  const gate = preview.group.getObjectByName('carnival-parade-base')!
  const vehicle = preview.group.getObjectByName('carnival-star-moon-float')!
  const initial = vehicle.position.clone()
  preview.update?.(0, 1, true)
  preview.update?.(5, 1, true)
  expect(vehicle.position.distanceTo(initial)).toBeGreaterThan(1)
  expect(gate.position.length()).toBe(0)
  const paused = vehicle.position.clone()
  preview.update?.(12, 0, false)
  expect(vehicle.position.equals(paused)).toBe(true)
  preview.update?.(12.1, 1, true)
  expect(vehicle.position.distanceTo(paused)).toBeLessThan(0.1)
  const resources = new Set<THREE.BufferGeometry | THREE.Material>()
  preview.group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      resources.add(o.geometry)
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) resources.add(m)
    }
  })
  const releases = new Map<object, number>()
  resources.forEach((r) =>
    r.addEventListener('dispose', () => releases.set(r, (releases.get(r) ?? 0) + 1)),
  )
  preview.dispose()
  preview.dispose()
  expect(releases.size).toBe(resources.size)
  expect([...releases.values()].every((n) => n === 1)).toBe(true)
})
