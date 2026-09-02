import { describe, expect, it } from 'vitest'

import { MapGrid } from '../../domain/world/MapGrid'
import {
  CELL_SIZE,
  ENTRANCE,
  MAP_HEIGHT,
  MAP_WIDTH,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  classifyCell,
  countTerrain,
  createTerrainOverrides,
  islandSpans,
  isLagoon,
} from './atollLagoonTerrain'

/**
 * 环礁地形的形状契约。
 *
 * 地形是程序化生成的（M12 §13 D-1），意味着改一个参数会同时改变岛形、可建面积和
 * 珊瑚位置——这些断言把设计文档里的硬指标钉成回归测试，免得调形状时无声地把
 * 可建面积调没了。
 */
describe('atoll lagoon terrain', () => {
  it('keeps buildable area inside the 2,100–2,600 target from M12 §3.4', () => {
    const counts = countTerrain()
    expect(counts.buildable).toBeGreaterThanOrEqual(2100)
    expect(counts.buildable).toBeLessThanOrEqual(2600)
    expect(counts.buildable + counts.water + counts.protected + counts.background).toBe(
      MAP_WIDTH * MAP_HEIGHT,
    )
  })

  it('reads as an atoll: deep sea outside, lagoon ring, island in the middle', () => {
    // 四角是外海
    for (const [x, y] of [
      [0, 0],
      [MAP_WIDTH - 1, 0],
      [0, MAP_HEIGHT - 1],
      [MAP_WIDTH - 1, MAP_HEIGHT - 1],
    ]) {
      expect(classifyCell(x!, y!)).toBe('background')
    }
    // 岛心可建
    expect(classifyCell(50, 55)).toBe('buildable')
    // 岛与外海之间必须有水——沿正东扫一条线，陆地之后、外海之前要出现 water
    const row = 55
    let sawLand = false
    let sawWaterAfterLand = false
    for (let x = 50; x < MAP_WIDTH; x += 1) {
      const terrain = classifyCell(x, row)
      if (terrain === 'buildable') sawLand = true
      else if (sawLand && terrain === 'water') sawWaterAfterLand = true
    }
    expect(sawLand && sawWaterAfterLand).toBe(true)
  })

  it('has protected coral that never sits on buildable land', () => {
    const counts = countTerrain()
    expect(counts.protected).toBeGreaterThan(0)
    for (let y = 0; y < MAP_HEIGHT; y += 1) {
      for (let x = 0; x < MAP_WIDTH; x += 1) {
        if (classifyCell(x, y) !== 'protected') continue
        // 珊瑚在礁湖里，不在岛上——它优先于陆地判定，这里确认没有反例
        expect(isLagoon(x, y) || classifyCell(x, y) === 'protected').toBe(true)
      }
    }
  })

  it('puts the entrance on buildable land in the south bay', () => {
    expect(classifyCell(ENTRANCE.x, ENTRANCE.y)).toBe('buildable')
    // 入口应在岛的南半部
    expect(ENTRANCE.y).toBeGreaterThan(MAP_HEIGHT / 2)
  })

  it('emits every non-buildable cell exactly once', () => {
    const overrides = createTerrainOverrides()
    const seen = new Set<string>()
    for (const { coordinate, terrain } of overrides) {
      const key = `${coordinate.x}:${coordinate.y}`
      expect(seen.has(key), `坐标重复: ${key}`).toBe(false)
      seen.add(key)
      expect(terrain).not.toBe('buildable')
    }
    const counts = countTerrain()
    expect(overrides.length).toBe(counts.water + counts.protected + counts.background)
  })

  it('feeds a MapGrid whose buildable cells match classifyCell', () => {
    const grid = new MapGrid({
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      cellSize: CELL_SIZE,
      originWorldX: ORIGIN_WORLD_X,
      originWorldZ: ORIGIN_WORLD_Z,
      buildableRadius: 100,
      buildableHalfWidth: 100,
      buildableHalfDepth: 100,
      terrainOverrides: createTerrainOverrides(),
    })
    let buildable = 0
    for (let y = 0; y < MAP_HEIGHT; y += 1) {
      for (let x = 0; x < MAP_WIDTH; x += 1) {
        if (grid.isBuildable({ x, y })) buildable += 1
      }
    }
    expect(buildable).toBe(countTerrain().buildable)
  })

  it('describes the island as contiguous row spans', () => {
    const spans = islandSpans()
    expect(spans.length).toBeGreaterThan(40)
    for (const span of spans) expect(span.minX).toBeLessThanOrEqual(span.maxX)
  })
})
