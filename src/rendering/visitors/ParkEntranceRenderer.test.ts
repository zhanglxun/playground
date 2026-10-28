import * as THREE from 'three'
import { expect, it } from 'vitest'
import { MapGrid } from '../../domain/world/MapGrid'
import { ParkEntranceRenderer } from './ParkEntranceRenderer'

const grid = () =>
  new MapGrid({
    width: 20,
    height: 20,
    cellSize: 2,
    originWorldX: 0,
    originWorldZ: 0,
    buildableRadius: 8,
  })

it('keeps the island gate feet inside the entrance cell and leaves the walking opening clear', () => {
  const renderer = new ParkEntranceRenderer(
    new THREE.Scene(),
    grid(),
    { x: 5, y: 5 },
    3,
    'jade-peak',
  )
  const matrix = new THREE.Matrix4()
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  let disposed = 0
  try {
    renderer.root.traverse((node) => {
      if (!(node instanceof THREE.InstancedMesh)) return
      geometries.add(node.geometry)
      for (const material of Array.isArray(node.material) ? node.material : [node.material])
        materials.add(material)
      node.geometry.computeBoundingBox()
      for (let i = 0; i < node.count; i++) {
        node.getMatrixAt(i, matrix)
        const box = node.geometry.boundingBox!.clone().applyMatrix4(matrix)
        if (box.min.y >= 2.1) continue
        expect(box.min.x >= 0.7 || box.max.x <= -0.7).toBe(true)
        expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x))).toBeLessThanOrEqual(1.001)
        expect(Math.max(Math.abs(box.min.z), Math.abs(box.max.z))).toBeLessThanOrEqual(1)
      }
    })
    for (const resource of [...geometries, ...materials])
      resource.addEventListener('dispose', () => disposed++)
  } finally {
    renderer.dispose()
  }
  expect(disposed).toBe(geometries.size + materials.size)
})

it.each(['guangzhou', 'new-zealand', undefined])('keeps the existing marker for %s', (theme) => {
  const renderer = new ParkEntranceRenderer(new THREE.Scene(), grid(), { x: 5, y: 5 }, 3, theme)
  expect(renderer.root.name).toBe('Park Visitor Entrance')
  expect(renderer.root.children).toHaveLength(4)
  renderer.dispose()
})

it('builds the coral archipelago jetty gate facing the jetty, with the passage left open', () => {
  const renderer = new ParkEntranceRenderer(
    new THREE.Scene(),
    grid(),
    { x: 5, y: 5 },
    1.35,
    'coral-archipelago',
  )
  try {
    expect(renderer.root.name).toContain('珊瑚群岛')
    const matrix = new THREE.Matrix4()
    let parts = 0
    renderer.root.traverse((node) => {
      if (!(node instanceof THREE.InstancedMesh)) return
      node.geometry.computeBoundingBox()
      for (let i = 0; i < node.count; i++) {
        parts++
        node.getMatrixAt(i, matrix)
        const box = node.geometry.boundingBox!.clone().applyMatrix4(matrix)
        // 人走的那一截高度里，门洞（|x| < 1.45）不能有东西挡着。
        if (box.max.y < 0.1 || box.min.y > 2.4) continue
        expect(box.min.x >= 1.45 || box.max.x <= -1.45, `第 ${i} 件挡住了门洞`).toBe(true)
      }
    })
    // 大门：门柱、横梁、瓦顶、招牌、灯笼、花坛、椰树——几百个零件，不是通用门那 4 块。
    expect(parts).toBeGreaterThan(150)
  } finally {
    renderer.dispose()
  }
})
