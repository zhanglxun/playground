import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { MapGrid } from '../../domain/world/MapGrid'
import type { RoadCell } from '../../domain/world/RoadNetwork'
import { getRoadStyle, ROAD_STYLES, type RoadStyleId } from '../../domain/world/RoadStyle'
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

function styledRoad(style: RoadStyleId, ...coordinates: [number, number][]): RoadCell[] {
  return road(...coordinates).map((cell) => ({ ...cell, style }))
}

function findInstanced(root: THREE.Object3D, name: string): THREE.InstancedMesh | undefined {
  let found: THREE.InstancedMesh | undefined
  root.traverse((object) => {
    if (object.name === name && object instanceof THREE.InstancedMesh) found = object
  })
  return found
}

function countRenderables(root: THREE.Object3D): number {
  let renderable = 0
  root.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) renderable += 1
  })
  return renderable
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

    const paving = findInstanced(renderer.root, 'Road Paving (walkway)')
    const curbs = findInstanced(renderer.root, 'Road Trim (walkway)')
    expect(paving?.count).toBe(5)
    expect(curbs).toBeDefined()

    // 整张路网只提交两次，与路的长度无关
    expect(countRenderables(renderer.root)).toBe(2)
  })

  it('没有样式字段的道路格按步行道渲染（老存档兼容）', () => {
    const { renderer } = createRenderer()
    renderer.sync(road([2, 2]))
    expect(findInstanced(renderer.root, 'Road Paving (walkway)')?.count).toBe(1)
  })

  it('路缘只长在路网外沿，直路内部的格间不长路缘', () => {
    const { renderer } = createRenderer()
    renderer.sync(road([2, 2], [3, 2], [4, 2]))

    const curbs = findInstanced(renderer.root, 'Road Trim (walkway)')!
    // 3 格直路：两条长边各 3 段 + 两个端头各 1 段 = 8。若把格间也算成边界会多出 4 段。
    expect(curbs.count).toBe(8)
  })

  it('单格路的四面都有路缘', () => {
    const { renderer } = createRenderer()
    renderer.sync(road([5, 5]))
    expect(findInstanced(renderer.root, 'Road Trim (walkway)')!.count).toBe(4)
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

    const pavingTop = instanceBoxes(findInstanced(renderer.root, 'Road Paving (walkway)')!)[0]!.max
      .y
    const curbTop = instanceBoxes(findInstanced(renderer.root, 'Road Trim (walkway)')!)[0]!.max.y

    expect(pavingTop).toBeCloseTo(GROUND_SURFACE_Y + 0.14, 5)
    expect(curbTop).toBeCloseTo(GROUND_SURFACE_Y + 0.2, 5)
    expect(curbTop - pavingTop).toBeGreaterThan(0.03)
  })

  it('转角上两段垂直路缘对接而不是相交', () => {
    const { renderer } = createRenderer()
    renderer.sync(road([5, 5]))

    const boxes = instanceBoxes(findInstanced(renderer.root, 'Road Trim (walkway)')!)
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
    for (const box of instanceBoxes(findInstanced(renderer.root, 'Road Trim (walkway)')!)) {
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

    expect(countRenderables(renderer.root)).toBe(0)
  })

  describe('多样式', () => {
    it('每档样式自成一批，批次数只和样式档数有关、和路网规模无关', () => {
      const { renderer } = createRenderer()
      renderer.sync([
        ...styledRoad('walkway', [1, 1], [2, 1], [3, 1]),
        ...styledRoad('grass-path', [1, 3], [2, 3], [3, 3], [4, 3]),
        ...styledRoad('boardwalk', [1, 5], [2, 5]),
      ])

      expect(findInstanced(renderer.root, 'Road Paving (walkway)')?.count).toBe(3)
      expect(findInstanced(renderer.root, 'Road Paving (grass-path)')?.count).toBe(4)
      expect(findInstanced(renderer.root, 'Road Paving (boardwalk)')?.count).toBe(2)

      // 步行道：铺装 + 路缘 = 2；草径：铺装 + 踏石 = 2；木栈道：铺装 + 木栏 + 板缝 = 3
      const before = countRenderables(renderer.root)
      expect(before).toBe(7)

      // 把每一档都加长一倍，提交数一个不涨
      renderer.sync([
        ...styledRoad('walkway', [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1]),
        ...styledRoad('grass-path', [1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [7, 3], [8, 3]),
        ...styledRoad('boardwalk', [1, 5], [2, 5], [3, 5], [4, 5]),
      ])
      expect(countRenderables(renderer.root)).toBe(before)
    })

    it('草径没有镶边，靠"没有硬边"和步行道拉开差别', () => {
      const { renderer } = createRenderer()
      renderer.sync(styledRoad('grass-path', [5, 5]))
      expect(findInstanced(renderer.root, 'Road Trim (grass-path)')).toBeUndefined()
      expect(findInstanced(renderer.root, 'Road Inlay (grass-path)')?.count).toBe(
        getRoadStyle('grass-path').inlay!.count,
      )
    })

    /**
     * 三档共存时最容易出的事故就是某两个高度撞在一起变成闪烁带，所以把"所有会互相
     * 遮挡的水平面都两两不同高"直接钉成断言，而不是靠每次改配置时人眼复核。
     */
    it('三档之间、以及每档内部的各层顶面高度两两错开', () => {
      const tops = new Set<number>()
      for (const style of ROAD_STYLES) {
        const surfaceTop = style.surface.topY
        tops.add(Number(surfaceTop.toFixed(4)))
        if (style.trim) tops.add(Number(style.trim.height.toFixed(4)))
        if (style.inlay) tops.add(Number((surfaceTop + style.inlay.thickness).toFixed(4)))
        // 建造网格线画在 +0.035，任何一层都不许落在上面
        expect(surfaceTop).not.toBeCloseTo(0.035, 4)
        // 块体底面必须悬在地面之上，不与地面共面
        expect(style.surface.thickness).toBeLessThan(surfaceTop)
      }
      const expected =
        ROAD_STYLES.length +
        ROAD_STYLES.filter((style) => style.trim).length +
        ROAD_STYLES.filter((style) => style.inlay).length
      expect(tops.size).toBe(expected)
    })

    it('贴花底面贴合铺装顶面、顶面高出，不与铺装共面', () => {
      const { renderer } = createRenderer()
      renderer.sync(styledRoad('boardwalk', [5, 5]))
      const style = getRoadStyle('boardwalk')
      const pavingTop = GROUND_SURFACE_Y + style.surface.topY
      for (const box of instanceBoxes(findInstanced(renderer.root, 'Road Inlay (boardwalk)')!)) {
        expect(box.min.y).toBeCloseTo(pavingTop, 5)
        expect(box.max.y).toBeGreaterThan(pavingTop + 1e-4)
      }
    })

    it('贴花与镶边都压在本格之内', () => {
      const { renderer, grid } = createRenderer()
      renderer.sync([...styledRoad('boardwalk', [5, 5]), ...styledRoad('grass-path', [8, 8])])
      const half = grid.cellSize / 2 + 1e-6
      for (const [name, coordinate] of [
        ['Road Inlay (boardwalk)', { x: 5, y: 5 }],
        ['Road Trim (boardwalk)', { x: 5, y: 5 }],
        ['Road Inlay (grass-path)', { x: 8, y: 8 }],
      ] as const) {
        const world = grid.gridToWorld(coordinate)
        for (const box of instanceBoxes(findInstanced(renderer.root, name)!)) {
          expect(box.min.x, name).toBeGreaterThanOrEqual(world.x - half)
          expect(box.max.x, name).toBeLessThanOrEqual(world.x + half)
          expect(box.min.z, name).toBeGreaterThanOrEqual(world.z - half)
          expect(box.max.z, name).toBeLessThanOrEqual(world.z + half)
        }
      }
    })
  })
})

it('aligns parade ribbons with straight roads and leaves corners clear, ignoring other road styles', () => {
  const { renderer } = createRenderer()
  try {
    for (const vertical of [false, true]) {
      renderer.sync([
        ...styledRoad('parade-lane', [3, 3], vertical ? [3, 4] : [4, 3]),
        ...styledRoad('walkway', vertical ? [4, 3] : [3, 4]),
      ])
      const inlays = findInstanced(renderer.root, 'Road Inlay (parade-lane)')!
      expect(inlays.count).toBe(4)
      for (const bounds of instanceBoxes(inlays)) {
        const size = bounds.getSize(new THREE.Vector3())
        expect(vertical ? size.z : size.x).toBeGreaterThan(vertical ? size.x : size.z)
      }
    }
    renderer.sync(styledRoad('parade-lane', [3, 3], [4, 3], [4, 4]))
    expect(findInstanced(renderer.root, 'Road Inlay (parade-lane)')!.count).toBe(4)
  } finally {
    renderer.dispose()
  }
})
