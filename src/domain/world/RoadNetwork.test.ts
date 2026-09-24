import { describe, expect, it } from 'vitest'

import { MapGrid } from './MapGrid'
import { MapOccupancy } from './MapOccupancy'
import { createOrthogonalRoadPath, RoadNetwork } from './RoadNetwork'

function createNetwork() {
  const grid = new MapGrid({
    width: 8,
    height: 8,
    cellSize: 2,
    originWorldX: -8,
    originWorldZ: -8,
    buildableRadius: 20,
  })
  const occupancy = new MapOccupancy(grid)
  return { occupancy, roads: new RoadNetwork(grid, occupancy) }
}

describe('RoadNetwork', () => {
  it('skips and reports saved road cells that became unbuildable instead of throwing', () => {
    const grid = new MapGrid({
      width: 8,
      height: 8,
      cellSize: 2,
      originWorldX: -8,
      originWorldZ: -8,
      buildableRadius: 20,
      terrainOverrides: [{ coordinate: { x: 2, y: 1 }, terrain: 'protected' }],
    })
    const roads = new RoadNetwork(grid, new MapOccupancy(grid))
    const skipped = roads.restore([
      { coordinate: { x: 1, y: 1 }, visitorCount: 0 },
      { coordinate: { x: 2, y: 1 }, visitorCount: 3 },
      { coordinate: { x: 3, y: 1 }, visitorCount: 0 },
    ])
    expect(skipped).toHaveLength(1)
    expect(skipped[0]).toMatchObject({ kind: 'road', coordinate: { x: 2, y: 1 } })
    expect(roads.getSnapshot().cells.map((cell) => cell.coordinate.x)).toEqual([1, 3])
  })

  it('creates a continuous orthogonal path', () => {
    expect(createOrthogonalRoadPath({ x: 1, y: 1 }, { x: 3, y: 3 })).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
    ])
  })

  it('adds road cells atomically and exposes graph neighbors', () => {
    const { occupancy, roads } = createNetwork()
    const result = roads.addPath(createOrthogonalRoadPath({ x: 1, y: 1 }, { x: 3, y: 1 }))
    expect(result).toMatchObject({ success: true, cost: 6 })
    expect(roads.getNeighbors({ x: 2, y: 1 })).toEqual([
      { x: 3, y: 1 },
      { x: 1, y: 1 },
    ])
    expect(roads.getSnapshot()).toMatchObject({ version: 1 })
    expect(occupancy.getOccupant({ x: 2, y: 1 })?.kind).toBe('road')
  })

  it('does not charge existing cells and rejects a path crossing an occupant', () => {
    const { occupancy, roads } = createNetwork()
    roads.addPath([{ x: 1, y: 1 }])
    expect(
      roads.validatePath([
        { x: 1, y: 1 },
        { x: 1, y: 2 },
      ]),
    ).toMatchObject({
      success: true,
      cost: 2,
    })
    occupancy.occupy('facility-1', [{ x: 2, y: 2 }], 'facility')
    expect(
      roads.addPath([
        { x: 1, y: 2 },
        { x: 2, y: 2 },
      ]),
    ).toEqual({
      success: false,
      reason: 'occupied',
      coordinate: { x: 2, y: 2 },
    })
    expect(roads.hasRoad({ x: 1, y: 2 })).toBe(false)
  })

  it('removes roads, releases occupancy and preserves protected cells', () => {
    const { occupancy, roads } = createNetwork()
    roads.addPath([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ])
    const version = roads.getVersion()
    expect(
      roads.removePath(
        [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
        ],
        [{ x: 1, y: 1 }],
      ),
    ).toEqual([{ coordinate: { x: 2, y: 1 }, visitorCount: 0, style: 'walkway' }])
    expect(roads.hasRoad({ x: 1, y: 1 })).toBe(true)
    expect(occupancy.getOccupant({ x: 2, y: 1 })).toBeNull()
    expect(roads.getVersion()).toBe(version + 1)
  })

  describe('道路样式', () => {
    it('造价按样式算，不再是固定的每格 2 金币', () => {
      const { roads } = createNetwork()
      const path = createOrthogonalRoadPath({ x: 1, y: 1 }, { x: 3, y: 1 })
      expect(roads.validatePath(path, 'grass-path')).toMatchObject({ cost: 3 })
      expect(roads.validatePath(path, 'boardwalk')).toMatchObject({ cost: 9 })
      // 不传样式时落到步行道，和改造前的行为逐位一致
      expect(roads.validatePath(path)).toMatchObject({ cost: 6 })
    })

    it('铺什么样式，格子就记什么样式', () => {
      const { roads } = createNetwork()
      roads.addPath([{ x: 1, y: 1 }], 'boardwalk')
      roads.addPath([{ x: 2, y: 1 }], 'grass-path')
      expect(
        roads
          .getSnapshot()
          .cells.map((cell) => cell.style)
          .sort(),
      ).toEqual(['boardwalk', 'grass-path'])
    })

    it('返还按每格自己的样式算', () => {
      const { roads } = createNetwork()
      roads.addPath([{ x: 1, y: 1 }], 'boardwalk')
      roads.addPath([{ x: 2, y: 1 }], 'grass-path')
      const removed = roads.removePath([
        { x: 1, y: 1 },
        { x: 2, y: 1 },
      ])
      expect(roads.refundFor(removed)).toBe(2)
    })

    /**
     * 加 `style` 字段的前提就是**不 bump 存档版本号**（bump 会让所有已存在的云端
     * 存档同步失败）。代价是必须容忍两种脏输入：老存档根本没有这个字段，以及被改坏
     * 的存档里写着一个不认识的字符串。两种都要落到步行道，而不是整档载入失败。
     */
    it('恢复老存档（无样式字段）与未知样式都落到步行道', () => {
      const { roads } = createNetwork()
      roads.restore([
        { coordinate: { x: 1, y: 1 }, visitorCount: 0 },
        { coordinate: { x: 2, y: 1 }, visitorCount: 3, style: 'boardwalk' },
        { coordinate: { x: 3, y: 1 }, visitorCount: 0, style: 'moon-rock' as never },
      ])
      const cells = roads.getSnapshot().cells
      expect(cells.find((cell) => cell.coordinate.x === 1)?.style).toBe('walkway')
      expect(cells.find((cell) => cell.coordinate.x === 2)?.style).toBe('boardwalk')
      expect(cells.find((cell) => cell.coordinate.x === 3)?.style).toBe('walkway')
      // 样式容错不该顺手吃掉别的字段
      expect(cells.find((cell) => cell.coordinate.x === 2)?.visitorCount).toBe(3)
    })
  })
})
