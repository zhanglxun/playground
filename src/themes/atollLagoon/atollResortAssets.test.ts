import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { summarizeSceneCost } from '../../rendering/sceneCost'
import { createAtollGarden, createAtollResortDetails, createAtollRockGeometry } from './atollResortAssets'
import { createPalmFrondGeometry, createPalmTrunkGeometry } from './palmGeometry'

describe('atoll resort asset contracts', () => {
  it.each(['hotel', 'jetty', 'boardwalk', 'lighthouse'] as const)('%s details use two landmark-local batches', (kind) => {
    const group = createAtollResortDetails(kind)
    expect(group.position.toArray()).toEqual([0, 0, 0])
    expect(summarizeSceneCost(group).drawCalls).toBe(2)
    group.traverse(object => {
      if (!(object instanceof THREE.InstancedMesh)) return
      expect(Array.from(object.instanceMatrix.array).every(Number.isFinite)).toBe(true)
    })
  })

  it('flowers have multiple leaf-height tiers and move with their landmark', () => {
    const garden = createAtollGarden([{ x: 2, y: 3, z: -1, rocks: true }])
    const leaves = garden.children[0] as THREE.InstancedMesh
    const matrix = new THREE.Matrix4()
    const heights = []
    for (let i = 0; i < leaves.count; i++) {
      leaves.getMatrixAt(i, matrix)
      heights.push(matrix.elements[13]!)
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(.7)
    expect(summarizeSceneCost(garden).drawCalls).toBe(3)
    garden.position.set(20, 4, 7)
    garden.rotation.y = .8
    garden.scale.setScalar(1.2)
    garden.updateMatrixWorld(true)
    const world = new THREE.Vector3().setFromMatrixPosition(leaves.matrixWorld)
    expect(world.toArray()).toEqual([20, 4, 7])
  })

  it('palm and stone geometry have finite normals and positive-area triangles', () => {
    for (const geometry of [createPalmFrondGeometry(), createPalmTrunkGeometry(), createAtollRockGeometry()]) {
      expect(Array.from(geometry.getAttribute('normal').array).every(Number.isFinite)).toBe(true)
      const position = geometry.getAttribute('position')
      const count = geometry.index?.count ?? position.count
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
      for (let i = 0; i < count; i += 3) {
        a.fromBufferAttribute(position, geometry.index?.getX(i) ?? i)
        b.fromBufferAttribute(position, geometry.index?.getX(i + 1) ?? i + 1)
        c.fromBufferAttribute(position, geometry.index?.getX(i + 2) ?? i + 2)
        expect(b.sub(a).cross(c.sub(a)).lengthSq()).toBeGreaterThan(1e-10)
      }
      geometry.dispose()
    }
  })
})
