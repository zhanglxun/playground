import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { RED_ROCK_CANYON_THEME } from './redRockCanyonTheme'
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  RED_ROCK_TERRAIN_FIELD,
  buildableCellStats,
  classifyCell,
} from './redRockCanyonTerrain'
import { MapGrid, type GridCoordinate } from '../../domain/world/MapGrid'
import { BUILDABLE_TERRACE_LEVELS, TERRACE_STEP_HEIGHT } from '../shared/terraceTerrain'
import { validateThemePack } from '../validateThemePack'

/**
 * 红岩峡谷是**草稿主题**（在 `DRAFT_THEMES` 里，不进 `themeRegistry`），所以跑在
 * `themeRegistry` 上的那些跨主题闸门覆盖不到它——校验必须在这里显式跑一遍。
 * 见 `drafts.ts` 的那张对照表。
 */
describe('红岩峡谷 · ThemePack 契约', () => {
  it('通过 validateThemePack', () => {
    expect(() => validateThemePack(RED_ROCK_CANYON_THEME)).not.toThrow()
  })

  it('地形覆盖与层号一致——两份真相漂移是这类主题的经典事故', () => {
    const grid = new MapGrid(RED_ROCK_CANYON_THEME.world.mapGrid)
    const protectedCells = new Set(
      RED_ROCK_CANYON_THEME.scene.protectedZones.flatMap((zone) =>
        zone.cells.map(({ x, y }) => `${x}:${y}`),
      ),
    )
    for (let y = 0; y < MAP_HEIGHT; y += 1) {
      for (let x = 0; x < MAP_WIDTH; x += 1) {
        if (protectedCells.has(`${x}:${y}`)) continue
        const expected = classifyCell(x, y)
        expect(grid.getTerrain({ x, y }), `格 (${x}, ${y})`).toBe(expected)
      }
    }
  })

  it('可建的正好是 0 层——v1 台顶与谷底都上不去', () => {
    const grid = new MapGrid(RED_ROCK_CANYON_THEME.world.mapGrid)
    for (let y = 0; y < MAP_HEIGHT; y += 1) {
      for (let x = 0; x < MAP_WIDTH; x += 1) {
        if (!grid.isBuildable({ x, y })) continue
        expect(BUILDABLE_TERRACE_LEVELS).toContain(RED_ROCK_TERRAIN_FIELD.levelAt(x, y))
      }
    }
  })

  it('留下的建设空间不少于 60%——检查清单 §3 的硬指标', () => {
    expect(buildableCellStats().ratio).toBeGreaterThanOrEqual(0.6)
  })

  it('入口与初始道路都在可建的平原上，且连成一条', () => {
    const grid = new MapGrid(RED_ROCK_CANYON_THEME.world.mapGrid)
    const roads = RED_ROCK_CANYON_THEME.initialState.roads
    expect(grid.isBuildable(RED_ROCK_CANYON_THEME.world.entrance)).toBe(true)
    for (const road of roads) expect(grid.isBuildable(road)).toBe(true)
    for (let i = 1; i < roads.length; i += 1) {
      const step = Math.abs(roads[i]!.x - roads[i - 1]!.x) + Math.abs(roads[i]!.y - roads[i - 1]!.y)
      expect(step).toBe(1)
    }
  })

  it('所有可建格从入口一路连通——v1 没有坡道，被地形切开的格子永远走不到', () => {
    // 连通是二维的：孤峰确实会切断某一行，但平原从下方绕了过去。逐行数段会误报。
    const grid = new MapGrid(RED_ROCK_CANYON_THEME.world.mapGrid)
    const reachable = new Set<string>()
    const entrance = RED_ROCK_CANYON_THEME.world.entrance
    const queue: GridCoordinate[] = [{ x: entrance.x, y: entrance.y }]
    reachable.add(`${queue[0]!.x}:${queue[0]!.y}`)
    while (queue.length > 0) {
      const { x, y } = queue.pop()!
      for (const next of [
        { x: x + 1, y },
        { x: x - 1, y },
        { x, y: y + 1 },
        { x, y: y - 1 },
      ]) {
        const key = `${next.x}:${next.y}`
        if (reachable.has(key) || !grid.isInBounds(next) || !grid.isBuildable(next)) continue
        reachable.add(key)
        queue.push(next)
      }
    }

    const orphans: string[] = []
    for (let y = 0; y < MAP_HEIGHT; y += 1) {
      for (let x = 0; x < MAP_WIDTH; x += 1) {
        if (grid.isBuildable({ x, y }) && !reachable.has(`${x}:${y}`)) orphans.push(`${x}:${y}`)
      }
    }
    expect(orphans, `${orphans.length} 个可建格与入口不连通`).toEqual([])
  })
})

describe('红岩峡谷 · 岩拱与它的保护区', () => {
  it('岩拱落在地图之内', () => {
    // 2026-09-06 实测：在编辑器里拖动地标可以把它拖出地图（拖到过 x=63.8，而地图
    // x 只到 56）。出图之后 `cameraFocusTargetId` 会把开局镜头对到图外，保护区也
    // 无处安放，而没有任何既有闸门会拦——`sceneLandmarkAlignment.test.ts` 只遍历
    // `themeRegistry`，草稿主题不在里面。
    const grid = new MapGrid(RED_ROCK_CANYON_THEME.world.mapGrid)
    const placement = RED_ROCK_CANYON_THEME.world.landmarks.find(
      ({ id }) => id === 'red-rock-arch',
    )!
    const cell = grid.worldToGrid({ x: placement.position[0], z: placement.position[2] })
    expect(
      cell,
      `岩拱在 (${placement.position[0]}, ${placement.position[2]}) 已经出了地图`,
    ).not.toBeNull()
  })

  it('保护区跟着地标走，并且盖得住岩拱的包围盒', () => {
    const world = RED_ROCK_CANYON_THEME.createWorld(RED_ROCK_CANYON_THEME.world)
    world.root.updateMatrixWorld(true)
    let arch: THREE.Object3D | undefined
    world.root.traverse((object) => {
      if (object.userData.sceneElementId === 'red-rock-arch') arch = object
    })
    const box = new THREE.Box3().setFromObject(arch!)
    const { cellSize, originWorldX, originWorldZ } = RED_ROCK_CANYON_THEME.world.mapGrid
    const grid = new MapGrid(RED_ROCK_CANYON_THEME.world.mapGrid)

    // 断言的是**真正在意的那件事**：岩拱压到的每一格都盖不了东西。
    //
    // 上一版断言的是「每一格都在保护区里」，太窄——岩拱边缘会探进地图最外圈的不可建
    // 留白，那几格本来就建不了，不需要保护标记（保护区只收「本来可建」的格子，否则
    // 会和地形覆盖撞车）。按「不可建」来断言把两种情况都覆盖了，也直说了意图。
    const minX = Math.floor((box.min.x - originWorldX) / cellSize)
    const maxX = Math.floor((box.max.x - originWorldX) / cellSize)
    const minY = Math.floor((box.min.z - originWorldZ) / cellSize)
    const maxY = Math.floor((box.max.z - originWorldZ) / cellSize)
    const buildableUnderArch: string[] = []
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) continue
        if (grid.isBuildable({ x, y })) buildableUnderArch.push(`${x}:${y}`)
      }
    }
    expect(
      buildableUnderArch,
      `岩拱底下还有 ${buildableUnderArch.length} 格可以盖东西，设施会穿进拱圈里`,
    ).toEqual([])

    // 保护区本身不能空——空的保护区意味着推导逻辑坏了，而上面那条断言会因为
    // 「岩拱在图外、压到的格子都不可建」而照样通过。
    const zone = RED_ROCK_CANYON_THEME.scene.protectedZones.find(
      ({ id }) => id === 'red-rock-arch-zone',
    )!
    expect(zone.cells.length).toBeGreaterThan(0)
    world.dispose()
  })
})

describe('红岩峡谷 · 世界几何', () => {
  it('岩拱坐落在 groundSurfaceY 上，且高到能当首屏地标', () => {
    const world = RED_ROCK_CANYON_THEME.createWorld(RED_ROCK_CANYON_THEME.world)
    world.root.updateMatrixWorld(true)
    let arch: THREE.Object3D | undefined
    world.root.traverse((object) => {
      if (object.userData.sceneElementId === 'red-rock-arch') arch = object
    })
    expect(arch).toBeDefined()
    const box = new THREE.Box3().setFromObject(arch!)
    const groundY = RED_ROCK_CANYON_THEME.world.environment.groundSurfaceY
    // 拱脚要坐进地里而不是浮着——断言在可见量上，不是"子节点数 ≥ 4"。
    expect(box.min.y).toBeLessThan(groundY)
    expect(box.max.y - groundY).toBeGreaterThan(8)
    world.dispose()
  })

  it('孤峰真的高出平原，不是画了一块深色的地', () => {
    const world = RED_ROCK_CANYON_THEME.createWorld(RED_ROCK_CANYON_THEME.world)
    world.root.updateMatrixWorld(true)
    let terraces: THREE.Object3D | undefined
    world.root.traverse((object) => {
      if (object.userData.sceneElementId === 'red-rock-terraces') terraces = object
    })
    const box = new THREE.Box3().setFromObject(terraces!)
    const groundY = RED_ROCK_CANYON_THEME.world.environment.groundSurfaceY
    expect(box.max.y - groundY).toBeCloseTo(4 * TERRACE_STEP_HEIGHT, 4)
    expect(groundY - box.min.y).toBeCloseTo(2 * TERRACE_STEP_HEIGHT, 4)
    world.dispose()
  })

  it('灌木只长在不可建的层上——种在可建格上会和玩家盖的设施穿模', () => {
    const grid = new MapGrid(RED_ROCK_CANYON_THEME.world.mapGrid)
    const world = RED_ROCK_CANYON_THEME.createWorld(RED_ROCK_CANYON_THEME.world)
    world.root.updateMatrixWorld(true)
    let scrub: THREE.Object3D | undefined
    world.root.traverse((object) => {
      if (object.userData.sceneElementId === 'red-rock-scrub') scrub = object
    })
    expect(scrub).toBeDefined()

    const matrix = new THREE.Matrix4()
    const position = new THREE.Vector3()
    let checked = 0
    scrub!.traverse((object) => {
      if (!(object instanceof THREE.InstancedMesh)) return
      for (let i = 0; i < object.count; i += 1) {
        object.getMatrixAt(i, matrix)
        position.setFromMatrixPosition(matrix.premultiply(object.matrixWorld))
        const cell = grid.worldToGrid({ x: position.x, z: position.z })
        if (!cell) continue
        checked += 1
        expect(grid.isBuildable(cell), `灌木长在可建格 (${cell.x}, ${cell.y})`).toBe(false)
      }
    })
    // Density is art direction; the sloped sample deliberately removes floating apron plants.
    // Still require a nonempty population and verify every instance above.
    expect(checked).toBeGreaterThan(0)
    world.dispose()
  })
})
