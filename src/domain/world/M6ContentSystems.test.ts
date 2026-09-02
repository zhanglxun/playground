import { describe, expect, it } from 'vitest'
import { CharmField } from './CharmField'
import { detectZones } from './ZoneDetector'
import type { DecorationDefinition, DecorationInstance } from '../decorations/Decoration'

const definition: DecorationDefinition = {
  id: 'flower',
  category: 'decoration',
  name: '花坛',
  menuIcon: '🌷',
  description: '测试',
  buildCost: 10,
  refundRate: 0.5,
  footprint: { width: 1, height: 1 },
  zonePackId: 'garden',
  charm: 10,
  charmRadius: 2,
  modelKey: 'flower',
}
const definitions = { flower: definition }
const item = (id: string, x: number, y: number): DecorationInstance => ({
  id,
  definitionId: 'flower',
  gridPosition: { x, y },
  rotation: 0,
})

describe('M6 charm and zone systems', () => {
  it('衰减、叠加并限制魅力上限', () => {
    const field = new CharmField(15)
    expect(field.getCharmAt({ x: 0, y: 0 }, [item('a', 0, 0)], definitions)).toBe(10)
    expect(field.getCharmAt({ x: 1, y: 0 }, [item('a', 0, 0)], definitions)).toBeLessThan(10)
    expect(field.getCharmAt({ x: 0, y: 0 }, [item('a', 0, 0), item('b', 0, 0)], definitions)).toBe(
      15,
    )
  })
  it('支持 8 邻接并按阈值成区', () => {
    const zone = { id: 'garden', zoneDetection: { minCount: 3, adjacency: 8 as const } }
    const formed = detectZones(
      zone,
      [item('a', 0, 0), item('b', 1, 1), item('c', 2, 1)],
      definitions,
    )
    expect(formed).toHaveLength(1)
    expect(formed[0]?.memberIds).toHaveLength(3)
  })
  it('4 邻接不会连接斜角装饰', () => {
    const zone = { id: 'garden', zoneDetection: { minCount: 2, adjacency: 4 as const } }
    expect(detectZones(zone, [item('a', 0, 0), item('b', 1, 1)], definitions)).toEqual([])
  })
  it('额外魅力源（如动物群栖息地）与装饰同构叠加，并遵守同一上限', () => {
    const field = new CharmField(15)
    const source = { gridPosition: { x: 0, y: 0 }, charm: 12, charmRadius: 3 }
    expect(field.getCharmAt({ x: 0, y: 0 }, [], {}, [source])).toBe(12)
    expect(field.getCharmAt({ x: 10, y: 10 }, [], {}, [source])).toBe(0)
    expect(field.getCharmAt({ x: 0, y: 0 }, [item('a', 0, 0)], definitions, [source])).toBe(15)
    expect(
      field.getAverageCharm(
        [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
        [],
        {},
        [source],
      ),
    ).toBe(6)
  })
})
