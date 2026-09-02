import { describe, expect, it } from 'vitest'

import type { DecorationDefinition, DecorationInstance } from '../decorations/Decoration'
import { MapGrid } from '../world/MapGrid'
import { detectEnclosedHabitats } from './EnclosedHabitatDetector'

const fence: DecorationDefinition = {
  id: 'fence',
  category: 'decoration',
  name: '围栏',
  menuIcon: '🪵',
  description: '测试围栏',
  buildCost: 1,
  refundRate: 0.5,
  footprint: { width: 1, height: 1 },
  modelKey: 'fence',
}

const grid = new MapGrid({
  width: 9,
  height: 9,
  cellSize: 1,
  originWorldX: -4.5,
  originWorldZ: -4.5,
  buildableRadius: 20,
  buildableHalfWidth: 20,
  buildableHalfDepth: 20,
})

function placedFence(x: number, y: number): DecorationInstance {
  return { id: `f-${x}-${y}`, definitionId: 'fence', gridPosition: { x, y }, rotation: 0 }
}

describe('detectEnclosedHabitats', () => {
  it('only activates after fence cells form a closed paddock', () => {
    const ring = [
      ...[2, 3, 4, 5, 6].flatMap((x) => [placedFence(x, 2), placedFence(x, 6)]),
      ...[3, 4, 5].flatMap((y) => [placedFence(2, y), placedFence(6, y)]),
    ]
    expect(detectEnclosedHabitats(grid, ring.slice(0, -1), { fence }, 'fence', 4)).toEqual([])
    const [habitat] = detectEnclosedHabitats(grid, ring, { fence }, 'fence', 4)
    expect(habitat?.cells).toHaveLength(9)
    expect(habitat?.anchor).toEqual({ x: 4, y: 4 })
    expect(habitat?.movementRadius).toBeGreaterThan(0)
  })

  it('ignores an enclosure smaller than the configured habitat minimum', () => {
    const ring = [
      placedFence(3, 3),
      placedFence(4, 3),
      placedFence(5, 3),
      placedFence(3, 4),
      placedFence(5, 4),
      placedFence(3, 5),
      placedFence(4, 5),
      placedFence(5, 5),
    ]
    expect(detectEnclosedHabitats(grid, ring, { fence }, 'fence', 2)).toEqual([])
  })
})
