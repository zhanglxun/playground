import { describe, expect, it } from 'vitest'
import { MapGrid } from '../world/MapGrid'
import { MapOccupancy } from '../world/MapOccupancy'
import { DecorationBuildSystem } from './DecorationBuildSystem'

describe('DecorationBuildSystem', () => {
  it('放置、旋转、退款并撤销装饰，且共享地图占用', () => {
    let coins = 100
    const occupancy = new MapOccupancy(
      new MapGrid({
        width: 10,
        height: 10,
        cellSize: 2,
        originWorldX: 0,
        originWorldZ: 0,
        buildableRadius: 20,
      }),
    )
    const system = new DecorationBuildSystem(
      occupancy,
      {
        flower: {
          id: 'flower',
          category: 'decoration',
          name: '花坛',
          menuIcon: '🌷',
          description: '测试',
          buildCost: 20,
          refundRate: 0.5,
          footprint: { width: 2, height: 1 },
          modelKey: 'flower',
        },
      },
      {
        canAfford: (cost) => coins >= cost,
        spend: (cost) => {
          if (coins < cost) return false
          coins -= cost
          return true
        },
        grantCoins: (amount) => {
          coins += amount
        },
      },
    )
    const placed = system.place('flower', { x: 2, y: 2 }, 90)
    expect(placed.success).toBe(true)
    expect(coins).toBe(80)
    expect(occupancy.getOccupant({ x: 2, y: 3 })?.kind).toBe('decoration')
    expect(system.undoLastBuild()).toMatchObject({ success: true, value: { refund: 20 } })
    expect(coins).toBe(100)
  })
})

it('rotates and moves atomically: collision keeps the original object, occupancy and coins', () => {
  let coins = 100
  const grid = new MapGrid({
    width: 12,
    height: 12,
    cellSize: 2,
    originWorldX: 0,
    originWorldZ: 0,
    buildableRadius: 30,
  })
  const occupancy = new MapOccupancy(grid)
  const definition = {
    id: 'bench',
    category: 'decoration' as const,
    name: '长椅',
    menuIcon: '🪑',
    description: '长方形',
    buildCost: 20,
    refundRate: 0.5,
    footprint: { width: 2, height: 1 },
    modelKey: 'bench',
  }
  const system = new DecorationBuildSystem(
    occupancy,
    { bench: definition },
    {
      canAfford: (cost) => coins >= cost,
      spend: (cost) => {
        coins -= cost
        return true
      },
      grantCoins: (amount) => {
        coins += amount
      },
    },
  )
  const result = system.place('bench', { x: 4, y: 4 }, 0)
  if (!result.success) throw new Error(result.reason)
  occupancy.occupy('blocker', [{ x: 4, y: 5 }], 'road')
  expect(system.move(result.value.id, { x: 4, y: 4 }, 90)).toEqual({
    success: false,
    reason: 'occupied',
  })
  expect(system.getSnapshot()[0]).toEqual(result.value)
  expect(occupancy.getOccupant({ x: 5, y: 4 })?.entityId).toBe(result.value.id)
  expect(coins).toBe(80)
  occupancy.release('blocker')
  expect(system.move(result.value.id, { x: 4, y: 4 }, 90).success).toBe(true)
  expect(occupancy.getOccupant({ x: 5, y: 4 })).toBeNull()
  expect(occupancy.getOccupant({ x: 4, y: 5 })?.entityId).toBe(result.value.id)
  expect(coins).toBe(80)
})
