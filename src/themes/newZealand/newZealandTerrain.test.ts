import { describe, expect, it } from 'vitest'

import {
  BRIDGE_CORRIDOR,
  MAP_HEIGHT,
  MAP_WIDTH,
  NORTH_ISLAND_SPANS,
  SOUTH_ISLAND_SPANS,
  cellCenter,
  classifyCell,
  createTerrainOverrides,
  expandSpans,
  islandOutline,
  isBridgeCorridor,
  isNorthIslandLand,
  isSouthIslandLand,
} from './newZealandTerrain'

function countBy(): Record<string, number> {
  const counts: Record<string, number> = {}
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      const terrain = classifyCell(x, y)
      counts[terrain] = (counts[terrain] ?? 0) + 1
    }
  }
  return counts
}

describe('新西兰地形', () => {
  it('每个格子只被分类一次，覆盖项无重复', () => {
    const overrides = createTerrainOverrides()
    const keys = new Set(overrides.map(({ coordinate }) => `${coordinate.x}:${coordinate.y}`))
    expect(keys.size).toBe(overrides.length)
    expect(overrides.length + (countBy().buildable ?? 0)).toBe(MAP_WIDTH * MAP_HEIGHT)
  })

  it('两岛各自留出足够的可建造面积', () => {
    let north = 0
    let south = 0
    let bridge = 0
    for (let y = 0; y < MAP_HEIGHT; y += 1) {
      for (let x = 0; x < MAP_WIDTH; x += 1) {
        if (classifyCell(x, y) !== 'buildable') continue
        if (isBridgeCorridor(x, y)) bridge += 1
        else if (isNorthIslandLand(x, y)) north += 1
        else if (isSouthIslandLand(x, y)) south += 1
      }
    }
    // The South Island carries the entrance and the preset park, so it must stay
    // the roomier half; the North Island is the reward for bridging the strait.
    // Both counts are net of the coastal fringe, which is reserved for scenery.
    expect(south).toBeGreaterThan(3000)
    expect(north).toBeGreaterThan(3000)
    expect(south).toBeGreaterThan(north)
    expect(bridge).toBe(
      (BRIDGE_CORRIDOR.maxX - BRIDGE_CORRIDOR.minX + 1) *
        (BRIDGE_CORRIDOR.maxY - BRIDGE_CORRIDOR.minY + 1),
    )
  })

  it('库克海峡把两岛隔开，只有桥梁走廊是陆地', () => {
    for (let y = BRIDGE_CORRIDOR.minY; y <= BRIDGE_CORRIDOR.maxY; y += 1) {
      for (let x = 0; x < MAP_WIDTH; x += 1) {
        const expected = isBridgeCorridor(x, y) ? 'buildable' : 'water'
        expect(classifyCell(x, y)).toBe(expected)
      }
    }
  })

  it('两岛不重叠，且都落在地图边界内', () => {
    for (const span of NORTH_ISLAND_SPANS) {
      expect(SOUTH_ISLAND_SPANS.some(({ y }) => y === span.y)).toBe(false)
      expect(span.minX).toBeGreaterThanOrEqual(0)
      expect(span.maxX).toBeLessThan(MAP_WIDTH)
    }
    for (const span of SOUTH_ISLAND_SPANS) {
      expect(span.y).toBeGreaterThanOrEqual(0)
      expect(span.y).toBeLessThan(MAP_HEIGHT)
      expect(span.minX).toBeGreaterThanOrEqual(0)
      expect(span.maxX).toBeLessThan(MAP_WIDTH)
    }
  })

  it('外扩的沙滩环完整包住陆地轮廓', () => {
    const beach = expandSpans(SOUTH_ISLAND_SPANS, 1)
    for (const span of SOUTH_ISLAND_SPANS) {
      const ring = beach.find(({ y }) => y === span.y)
      expect(ring).toBeDefined()
      expect(ring!.minX).toBeLessThan(span.minX)
      expect(ring!.maxX).toBeGreaterThan(span.maxX)
    }
    expect(beach.length).toBe(SOUTH_ISLAND_SPANS.length + 2)
  })

  it('轮廓点贴在格子边界上，与网格坐标一致', () => {
    const outline = islandOutline([{ y: 10, minX: 4, maxX: 6 }])
    const center = cellCenter(4, 10)
    // Cell (4,10) spans one cell either side of its centre.
    expect(outline).toContainEqual([center.x - 1, center.z - 1])
    expect(outline).toContainEqual([center.x - 1, center.z + 1])
  })
})
