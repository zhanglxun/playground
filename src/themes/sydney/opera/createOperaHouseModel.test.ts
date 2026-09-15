import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

import { createOperaHouseModel } from './createOperaHouseModel'

describe('Opera House background prop', () => {
  it('stays within the geometry and material budget without textures or degenerate faces', () => {
    const model = createOperaHouseModel()
    let triangles = 0
    let meshes = 0
    model.group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      meshes++
      const positions = node.geometry.getAttribute('position')
      const normals = node.geometry.getAttribute('normal')
      expect(normals.count).toBe(positions.count)
      for (let i = 0; i < normals.count; i++) {
        expect(new THREE.Vector3().fromBufferAttribute(normals, i).length()).toBeCloseTo(1, 3)
      }
      const indices = node.geometry.index
      const count = indices?.count ?? positions.count
      triangles += count / 3
      expect(node.material.map).toBeNull()
      expect(node.material.transparent).toBe(false)
      const a = new THREE.Vector3()
      const b = new THREE.Vector3()
      const c = new THREE.Vector3()
      for (let i = 0; i < count; i += 3) {
        a.fromBufferAttribute(positions, indices?.getX(i) ?? i)
        b.fromBufferAttribute(positions, indices?.getX(i + 1) ?? i + 1).sub(a)
        c.fromBufferAttribute(positions, indices?.getX(i + 2) ?? i + 2).sub(a)
        expect(b.cross(c).lengthSq()).toBeGreaterThan(1e-10)
      }
    })
    expect(meshes).toBeLessThanOrEqual(3)
    // Blender-authored solid shells and edge ribs replace the old 1,300-face
    // approximation. Keep a bounded landmark budget and three material batches.
    expect(triangles).toBeLessThanOrEqual(12000)
    model.dispose()
  })

  it('keeps the scene footprint and releases owned resources exactly once', () => {
    const model = createOperaHouseModel({ scale: 0.38 })
    const scene = new THREE.Scene()
    scene.add(model.group)
    const size = new THREE.Box3().setFromObject(model.group).getSize(new THREE.Vector3())
    expect(size.x).toBeCloseTo(19)
    expect(size.z).toBeCloseTo(12.16)
    expect(size.y).toBeLessThan(8.6)
    const disposals = model.group.children.flatMap((node) => {
      const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
      return [vi.spyOn(mesh.geometry, 'dispose'), vi.spyOn(mesh.material, 'dispose')]
    })
    model.dispose()
    model.dispose()
    disposals.forEach((dispose) => expect(dispose).toHaveBeenCalledTimes(1))
    expect(model.group.parent).toBeNull()
    expect(model.group.children).toHaveLength(0)
  })
})
