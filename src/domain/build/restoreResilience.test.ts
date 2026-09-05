import { describe, expect, it } from 'vitest'

import { GUANGZHOU_THEME } from '../../themes/guangzhou/guangzhouTheme'
import { DecorationBuildSystem } from '../decorations/DecorationBuildSystem'
import type { FacilityInstance } from '../facilities/Facility'
import { MapGrid } from '../world/MapGrid'
import { MapOccupancy } from '../world/MapOccupancy'
import { ParkBuildSystem } from './ParkBuildSystem'

/**
 * 存档恢复的健壮性 —— 复现「珠江第二档」打不开的现场。
 *
 * 玩家报的错是 `无法占用网格 (35, 14): not-buildable`，整个乐园进不去。(35,14) 落在
 * 广州塔的保留区 `cantonTowerZone`（`rectangleCells(35, 41, 13, 20)`，自主题创建起
 * 从未改动）。存档里怎么会有实体站在保护区上，至今没有查到写入路径——所有现存的
 * 放置、移动路径都有校验。
 *
 * 但**不管脏数据怎么来的，一个实体都不该废掉整个档案**。设施与装饰的存档只记锚点和
 * 旋转，占格是加载时按当前 footprint 现算的，所以「早先能放、现在放不下」本就是会
 * 发生的事。恢复必须能跳过它们并继续。
 */
function createGuangzhouSystems() {
  const grid = new MapGrid(GUANGZHOU_THEME.world.mapGrid)
  const occupancy = new MapOccupancy(grid)
  const park = new ParkBuildSystem(occupancy, GUANGZHOU_THEME.facilities.definitions, {
    initialCoins: 500,
  })
  const decorations = new DecorationBuildSystem(
    occupancy,
    GUANGZHOU_THEME.content?.decorations ?? {},
    park,
  )
  return { grid, occupancy, park, decorations }
}

function facilityAt(id: string, definitionId: string, x: number, y: number): FacilityInstance {
  return {
    id,
    definitionId,
    level: 1,
    status: 'boarding',
    rotation: 0,
    durability: 100,
    gridPosition: { x, y },
    totalRevenue: 0,
    entranceNodeId: undefined,
    queueVisitorIds: [],
    ridingVisitorIds: [],
  }
}

describe('存档恢复的健壮性', () => {
  it('(35,14) 确实落在广州塔保留区里，且不可建造', () => {
    const { grid } = createGuangzhouSystems()
    expect(grid.isInBounds({ x: 35, y: 14 })).toBe(true)
    expect(grid.getTerrain({ x: 35, y: 14 })).toBe('protected')
    expect(grid.isBuildable({ x: 35, y: 14 })).toBe(false)
  })

  it('保护区里的设施被跳过，同一存档里其他设施照常恢复', () => {
    const { park } = createGuangzhouSystems()
    const definitionId = Object.keys(GUANGZHOU_THEME.facilities.definitions)[0]!

    const skipped = park.restore({
      coins: 900,
      facilities: [
        facilityAt('facility-1', definitionId, 35, 14), // 保护区，放不下
        facilityAt('facility-2', definitionId, 24, 40), // 正常
      ],
    })

    expect(skipped).toEqual([
      {
        entityId: 'facility-1',
        definitionId,
        kind: 'facility',
        reason: 'not-buildable',
        coordinate: { x: 35, y: 14 },
      },
    ])
    // 关键：档案还能打开，其余进度不丢。
    const snapshot = park.getSnapshot()
    expect(snapshot.facilities.map((f) => f.id)).toEqual(['facility-2'])
    expect(snapshot.coins).toBe(900)
  })

  it('恢复不再抛错 —— 这正是整个乐园打不开的直接原因', () => {
    const { park } = createGuangzhouSystems()
    const definitionId = Object.keys(GUANGZHOU_THEME.facilities.definitions)[0]!
    expect(() =>
      park.restore({ coins: 0, facilities: [facilityAt('facility-1', definitionId, 35, 14)] }),
    ).not.toThrow()
  })

  it('重复 id 也被跳过，而不是抛「实体已占用地图」', () => {
    const { park } = createGuangzhouSystems()
    const definitionId = Object.keys(GUANGZHOU_THEME.facilities.definitions)[0]!
    const skipped = park.restore({
      coins: 0,
      facilities: [
        facilityAt('facility-1', definitionId, 24, 40),
        facilityAt('facility-1', definitionId, 26, 40),
      ],
    })
    expect(skipped.map((entry) => entry.reason)).toEqual(['duplicate-id'])
    expect(park.getSnapshot().facilities).toHaveLength(1)
  })

  it('定义缺失仍然被跳过，且现在会报告出来而不是静默吞掉', () => {
    const { park } = createGuangzhouSystems()
    const skipped = park.restore({
      coins: 0,
      facilities: [facilityAt('facility-1', '早已删除的设施', 24, 40)],
    })
    expect(skipped.map((entry) => entry.reason)).toEqual(['definition-missing'])
  })
})
