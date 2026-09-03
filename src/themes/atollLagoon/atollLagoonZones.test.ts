import { describe, expect, it } from 'vitest'

import { detectZones } from '../../domain/world/ZoneDetector'
import { ATOLL_LAGOON_DECORATIONS } from './atollLagoonDecorations'
import { ATOLL_LAGOON_ZONES } from './atollLagoonZones'

/**
 * 两个主题区确实能成区 —— 新增主题检查清单 §9「各区达到阈值后铺装与皮肤正确生效」。
 *
 * 为什么用单测而不是靠浏览器点：2026-09-03 真机验收时在环礁上手摆了 8 件贝壳座椅，
 * 铺装没出现——而当时**无法判断**是主题配错了还是等距镜头下点歪了没连成片（一格在
 * 屏幕上只有 20 像素）。成区是纯数据判定，钉在这里比钉在像素上可靠得多。
 */
const zoneById = Object.fromEntries(ATOLL_LAGOON_ZONES.map((zone) => [zone.id, zone]))

function place(definitionId: string, cells: readonly (readonly [number, number])[]) {
  return cells.map(([x, y], index) => ({
    id: `${definitionId}-${index}`,
    definitionId,
    gridPosition: { x, y },
    rotation: 0 as const,
  }))
}

describe('环礁主题区成区', () => {
  it('4 件相邻的珊瑚装饰形成珊瑚探秘区', () => {
    const zones = detectZones(
      zoneById['coral-discovery']!,
      place('shell-bench', [
        [40, 40],
        [41, 40],
        [40, 41],
        [41, 41],
      ]),
      ATOLL_LAGOON_DECORATIONS,
    )
    expect(zones).toHaveLength(1)
    expect(zones[0]!.zonePackId).toBe('coral-discovery')
    expect(zones[0]!.memberIds).toHaveLength(4)
  })

  it('隔开一格就不成区——`minCount: 4` 数的是连通块，不是总件数', () => {
    const zones = detectZones(
      zoneById['coral-discovery']!,
      place('shell-bench', [
        [40, 40],
        [43, 40],
        [40, 43],
        [43, 43],
      ]),
      ATOLL_LAGOON_DECORATIONS,
    )
    expect(zones).toHaveLength(0)
  })

  it('度假区装饰不会被算进珊瑚区', () => {
    const zones = detectZones(
      zoneById['coral-discovery']!,
      place('sandcastle', [
        [40, 40],
        [41, 40],
        [40, 41],
        [41, 41],
      ]),
      ATOLL_LAGOON_DECORATIONS,
    )
    expect(zones).toHaveLength(0)
  })

  it('4 件相邻的度假装饰形成海湾度假区', () => {
    const zones = detectZones(
      zoneById['bay-resort']!,
      place('sandcastle', [
        [60, 60],
        [61, 60],
        [60, 61],
        [61, 61],
      ]),
      ATOLL_LAGOON_DECORATIONS,
    )
    expect(zones).toHaveLength(1)
    expect(zones[0]!.zonePackId).toBe('bay-resort')
  })
})
