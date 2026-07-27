import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { WindSwayController } from './WindSwayController'

function instancedField(positions: readonly (readonly [number, number, number])[]) {
  const mesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.2, 0.3, 4, 6),
    new THREE.MeshStandardMaterial(),
    positions.length,
  )
  const matrix = new THREE.Matrix4()
  positions.forEach(([x, y, z], index) => {
    matrix.makeTranslation(x, y, z)
    mesh.setMatrixAt(index, matrix)
  })
  mesh.instanceMatrix.needsUpdate = true
  return mesh
}

/**
 * World position of one instance — instance matrix *and* the mesh's own
 * transform. Measuring in world space is what makes this a regression test for
 * the reported symptom: the old code left instance matrices untouched and
 * rotated the mesh, so an instance-space check would have seen nothing move.
 */
function instancePosition(mesh: THREE.InstancedMesh, index: number) {
  mesh.updateWorldMatrix(true, false)
  const matrix = new THREE.Matrix4()
  mesh.getMatrixAt(index, matrix)
  matrix.premultiply(mesh.matrixWorld)
  return new THREE.Vector3().setFromMatrixPosition(matrix)
}

describe('WindSwayController', () => {
  it('leans loose objects around their own origin', () => {
    const scene = new THREE.Scene()
    const group = new THREE.Group()
    group.userData.isSwayGroup = true
    const tree = new THREE.Mesh(new THREE.BoxGeometry(1, 4, 1), new THREE.MeshStandardMaterial())
    tree.position.set(40, 2, -12)
    group.add(tree)
    scene.add(group)

    const controller = new WindSwayController(scene)
    for (let tick = 0; tick < 6; tick += 1) controller.update(0.4, 'gusty')

    expect(tree.rotation.z).not.toBe(0)
    expect(tree.position.toArray()).toEqual([40, 2, -12])
  })

  it('leans batched foliage about the ground under each instance, not about the batch origin', () => {
    const scene = new THREE.Scene()
    const group = new THREE.Group()
    group.userData.isSwayGroup = true
    // A palm 50 units out in X is what exposed the bug: rotating the whole
    // InstancedMesh about Z lifted it by 50*sin(angle) — metres of vertical
    // travel — instead of tilting it a few degrees in place.
    const field = instancedField([
      [50, 2, -30],
      [-46, 2, 18],
    ])
    group.add(field)
    scene.add(group)

    const controller = new WindSwayController(scene)
    const before = [instancePosition(field, 0), instancePosition(field, 1)]
    let maxVerticalTravel = 0
    let maxHorizontalTravel = 0
    for (let tick = 0; tick < 24; tick += 1) {
      controller.update(0.4, 'gusty')
      for (const index of [0, 1]) {
        const now = instancePosition(field, index)
        maxVerticalTravel = Math.max(maxVerticalTravel, Math.abs(now.y - before[index]!.y))
        maxHorizontalTravel = Math.max(maxHorizontalTravel, Math.abs(now.x - before[index]!.x))
      }
    }

    // A 2-unit-tall pivot leaning by at most 0.24 rad moves its centre well
    // under half a unit either way; the old behaviour moved it by ~12.
    expect(maxVerticalTravel).toBeLessThan(0.5)
    expect(maxHorizontalTravel).toBeLessThan(0.6)
    // …but it does have to actually move, or the field is simply frozen.
    expect(maxHorizontalTravel).toBeGreaterThan(0.05)
  })

  it('keeps the parts of one plant in step while separated plants drift apart', () => {
    const scene = new THREE.Scene()
    const group = new THREE.Group()
    group.userData.isSwayGroup = true
    // Two instances of the same plant (trunk and a frond one unit off-centre)
    // plus a plant twelve units away.
    const field = instancedField([
      [20, 2, 6],
      [21, 4.5, 6],
      [32, 2, 6],
    ])
    group.add(field)
    scene.add(group)

    const controller = new WindSwayController(scene)
    for (let tick = 0; tick < 9; tick += 1) controller.update(0.4, 'gusty')

    const trunkShift = instancePosition(field, 0).x - 20
    const frondShift = instancePosition(field, 1).x - 21
    const neighbourShift = instancePosition(field, 2).x - 32
    expect(Math.abs(frondShift - trunkShift)).toBeLessThan(Math.abs(neighbourShift - trunkShift))
  })
})
