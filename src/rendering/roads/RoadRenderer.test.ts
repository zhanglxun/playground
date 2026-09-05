import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { MapGrid } from '../../domain/world/MapGrid'
import type { RoadCell } from '../../domain/world/RoadNetwork'
import { RoadRenderer } from './RoadRenderer'

const GROUND_SURFACE_Y = 0.5

function createRenderer() {
  const grid = new MapGrid({
    width: 20,
    height: 20,
    cellSize: 2,
    originWorldX: 0,
    originWorldZ: 0,
    buildableRadius: 8,
  })
  const scene = new THREE.Scene()
  return { renderer: new RoadRenderer(grid, scene, GROUND_SURFACE_Y), grid }
}

function road(...coordinates: [number, number][]): RoadCell[] {
  return coordinates.map(([x, y]) => ({ coordinate: { x, y } }) as RoadCell)
}

function findInstanced(root: THREE.Object3D, name: string): THREE.InstancedMesh | undefined {
  let found: THREE.InstancedMesh | undefined
  root.traverse((object) => {
    if (object.name === name && object instanceof THREE.InstancedMesh) found = object
  })
  return found
}

/** 逐实例解出世界包围盒（局部即世界——路网根节点没有额外变换）。 */
function instanceBoxes(mesh: THREE.InstancedMesh): THREE.Box3[] {
  mesh.geometry.computeBoundingBox()
  const base = mesh.geometry.boundingBox!
  const matrix = new THREE.Matrix4()
  return Array.from({ length: mesh.count }, (_, index) => {
    mesh.getMatrixAt(index, matrix)
    return base.clone().applyMatrix4(matrix)
  })
}

describe('RoadRenderer', () => {
  it('铺装与路缘各一个实例化批次，不是每格一个 Mesh', () => {
    const { renderer } = createRenderer()
    // 一条 5 格直路
    renderer.sync(road([2, 2], [3, 2], [4, 2], [5, 2], [6, 2]))

    const paving = findInstanced(renderer.root, 'Road Paving')
    const curbs = findInstanced(renderer.root, 'Road Curbs')
    expect(paving?.count).toBe(5)
    expect(curbs).toBeDefined()

    // 整张路网只提交两次，与路的长度无关
    let renderable = 0
    renderer.root.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) renderable += 1
    })
    expect(renderable).toBe(2)
  })

  it('路缘只长在路网外沿，直路内部的格间不长路缘', () => {
    const { renderer } = createRenderer()
    renderer.sync(road([2, 2], [3, 2], [4, 2]))

    const curbs = findInstanced(renderer.root, 'Road Curbs')!
    // 3 格直路：两条长边各 3 段 + 两个端头各 1 段 = 8。若把格间也算成边界会多出 4 段。
    expect(curbs.count).toBe(8)
  })

  it('单格路的四面都有路缘', () => {
    const { renderer } = createRenderer()
    renderer.sync(road([5, 5]))
    expect(findInstanced(renderer.root, 'Road Curbs')!.count).toBe(4)
  })

  /**
   * 这一条守的是**闪烁**，不是整洁。
   *
   * 正交相机下两个精确共面的面会打架成一条闪烁带（环礁的 groundSurfaceY 事故、宽幅地板
   * 同向近端对齐都是同一个病）。路缘顶面必须和路面顶面明确错开，转角处两段垂直路缘也
   * 不能重叠——它们顶面同高，一旦相交，重叠区就是一对共面的面。
   */
  it('路缘顶面高于路面顶面，且两者不共面', () => {
    const { renderer } = createRenderer()
    renderer.sync(road([5, 5]))

    const pavingTop = instanceBoxes(findInstanced(renderer.root, 'Road Paving')!)[0]!.max.y
    const curbTop = instanceBoxes(findInstanced(renderer.root, 'Road Curbs')!)[0]!.max.y

    expect(pavingTop).toBeCloseTo(GROUND_SURFACE_Y + 0.14, 5)
    expect(curbTop).toBeCloseTo(GROUND_SURFACE_Y + 0.2, 5)
    expect(curbTop - pavingTop).toBeGreaterThan(0.03)
  })

  it('转角上两段垂直路缘对接而不是相交', () => {
    const { renderer } = createRenderer()
    renderer.sync(road([5, 5]))

    const boxes = instanceBoxes(findInstanced(renderer.root, 'Road Curbs')!)
    for (let a = 0; a < boxes.length; a += 1) {
      for (let b = a + 1; b < boxes.length; b += 1) {
        const overlap = boxes[a]!.clone().intersect(boxes[b]!)
        if (overlap.isEmpty()) continue
        const size = overlap.getSize(new THREE.Vector3())
        // 允许端头恰好贴合（某一维为 0），但不允许出现有面积的重叠
        expect(
          Math.min(size.x, size.z),
          `路缘 ${a} 与 ${b} 在水平面上重叠了 ${size.x}×${size.z}`,
        ).toBeLessThan(1e-6)
      }
    }
  })

  it('路缘压在本格之内，不越界侵入相邻的可建造格', () => {
    const { renderer, grid } = createRenderer()
    renderer.sync(road([5, 5]))

    const world = grid.gridToWorld({ x: 5, y: 5 })
    const half = grid.cellSize / 2 + 1e-6
    for (const box of instanceBoxes(findInstanced(renderer.root, 'Road Curbs')!)) {
      expect(box.min.x).toBeGreaterThanOrEqual(world.x - half)
      expect(box.max.x).toBeLessThanOrEqual(world.x + half)
      expect(box.min.z).toBeGreaterThanOrEqual(world.z - half)
      expect(box.max.z).toBeLessThanOrEqual(world.z + half)
    }
  })

  it('拆光路后场上不留任何路面或路缘', () => {
    const { renderer } = createRenderer()
    renderer.sync(road([1, 1], [1, 2]))
    renderer.sync([])

    let renderable = 0
    renderer.root.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) renderable += 1
    })
    expect(renderable).toBe(0)
  })
})
