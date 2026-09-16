import * as THREE from 'three'
import { expect, it } from 'vitest'
import { createAtollBoatHull, createAtollBuoyBody } from './atollBoatGeometry'
import { ATOLL_LAGOON_THEME } from './atollLagoonTheme'
import { createAtollLagoonWorld } from './createAtollLagoonWorld'

it('keeps hull, open cockpit and buoy colours finite and compact', () => {
  for (const geometry of [createAtollBoatHull(), createAtollBuoyBody()]) {
    const p = geometry.getAttribute('position')
    expect(p.count / 3).toBeLessThan(120)
    expect(geometry.getAttribute('color').count).toBe(p.count)
    expect(Array.from(geometry.getAttribute('normal').array).every(Number.isFinite)).toBe(true)
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3()
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i)
      b.fromBufferAttribute(p, i + 1)
      c.fromBufferAttribute(p, i + 2)
      expect(b.sub(a).cross(c.sub(a)).lengthSq()).toBeGreaterThan(1e-12)
    }
    geometry.dispose()
  }
})
it('points each bow in the direction of travel and places the leading foam ahead', () => {
  const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
  const boats = runtime.root.children.find((o) => o.userData.sceneElementId === 'atoll-sailboats')!
  runtime.update(20)
  const before = boats.children.map((o) => o.position.clone())
  runtime.update(20.01)
  const wake = runtime.root.getObjectByName(
    'Bounded world-space sailboat wake',
  ) as THREE.InstancedMesh
  const m = new THREE.Matrix4()
  boats.children.forEach((boat, i) => {
    const velocity = boat.position.clone().sub(before[i]!).normalize()
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(boat.quaternion)
    expect(velocity.dot(forward)).toBeGreaterThan(0.97)
    wake.getMatrixAt(i * 12, m)
    const bow = new THREE.Vector3().setFromMatrixPosition(m).sub(boat.position)
    expect(bow.dot(forward)).toBeGreaterThan(1.5)
  })
  runtime.dispose()
})
