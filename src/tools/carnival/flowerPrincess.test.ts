import * as THREE from 'three'
import { expect, it } from 'vitest'
import { buildCarnivalModel } from './carnivalModels'

it('princess performs a seamless loop on stage and resumes after pausing without a jump', () => {
  const model = buildCarnivalModel('star-moon-float')
  try {
    const names = ['princess-performance', 'princess-greeting-arm', 'princess-singing-arm']
    const nodes = names.map((name) => model.group.getObjectByName(name)!)
    const pose = () => nodes.map((node) => node.quaternion.toArray())
    const anchor = model.group.getObjectByName('flower-princess')!
    const start = anchor.position.clone()
    model.update?.(0, 1, true)
    const initial = pose()
    model.update?.(1, 1, true)
    expect(pose()).not.toEqual(initial)
    model.update?.(8, 1, true)
    pose().forEach((q, i) => q.forEach((v, j) => expect(v).toBeCloseTo(initial[i]![j]!, 6)))
    const before = pose()
    model.update?.(50, 1, false)
    expect(pose()).toEqual(before)
    model.update?.(50, 1, true)
    expect(pose()).toEqual(before)
    for (let t = 50; t < 58; t += 0.25) {
      model.update?.(t, 1, true)
      const bounds = new THREE.Box3().setFromObject(anchor)
      expect(bounds.min.y).toBeGreaterThan(1.18)
      expect(Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x))).toBeLessThan(1)
      expect(anchor.position.equals(start)).toBe(true)
    }
  } finally {
    model.dispose()
  }
})
