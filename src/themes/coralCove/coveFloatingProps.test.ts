import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CoveModelContext, islandHeight } from './coveGeometry'
import { createCoveFloatingProps } from './coveFloatingProps'
import { boatPose } from './createCoralCoveWorld'
import { createCoveNavigation } from './coveNavigation'

describe('flag buoys and bottle', () => {
  it('uses three shared draws and finite deterministic bounded water motion', () => {
    const ctx = new CoveModelContext(),
      props = createCoveFloatingProps(ctx)
    const meshes = props.root.children as THREE.InstancedMesh[]
    expect(meshes).toHaveLength(3)
    const capture = () => meshes.flatMap((mesh) => [...mesh.instanceMatrix.array])
    props.update(21)
    const expected = capture()
    props.update(900)
    props.update(Number.NaN)
    props.update(-1)
    props.update(21)
    expect(capture()).toEqual(expected)
    expect(expected.every(Number.isFinite)).toBe(true)
    const matrix = new THREE.Matrix4(),
      center = new THREE.Vector3()
    for (const t of [0, 11, 40, 90, 900]) {
      props.update(t)
      for (const mesh of meshes)
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix)
          center.setFromMatrixPosition(matrix)
          expect(islandHeight(center.x, center.z)).toBeLessThan(-0.6)
          expect(center.y).toBeGreaterThan(-0.6)
          expect(center.y).toBeLessThan(1.4)
        }
    }
    meshes.forEach((mesh) => mesh.dispose())
    ctx.dispose()
  })

  it('leaves hull clearance around both the default spawn and preview patrol', () => {
    const ctx = new CoveModelContext(),
      props = createCoveFloatingProps(ctx)
    const matrix = new THREE.Matrix4(),
      center = new THREE.Vector3()
    const start = createCoveNavigation().pose
    for (const time of [0, 20, 50]) {
      props.update(time)
      for (const mesh of props.root.children as THREE.InstancedMesh[])
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix)
          center.setFromMatrixPosition(matrix)
          expect(Math.hypot(center.x - start.x, center.z - start.z)).toBeGreaterThan(2.2)
          for (let t = 0; t < 75; t += 0.25) {
            const boat = boatPose(t)
            expect(Math.hypot(center.x - boat.x, center.z - boat.z)).toBeGreaterThan(2.2)
          }
        }
    }
    props.root.children.forEach((mesh) => (mesh as THREE.InstancedMesh).dispose())
    ctx.dispose()
  })
})
