import { describe, expect, it } from 'vitest'
import { themeRegistry } from '../../themes'
import { MapGrid } from '../world/MapGrid'
import { MapOccupancy } from '../world/MapOccupancy'
import { ParkBuildSystem } from './ParkBuildSystem'
import { DecorationBuildSystem } from '../decorations/DecorationBuildSystem'
import { createFacilityInstance, getFacilityOccupiedCells } from '../facilities/Facility'
import { getDecorationOccupiedCells } from '../decorations/Decoration'

const flatGrid = () =>
  new MapGrid({
    width: 120,
    height: 120,
    cellSize: 2,
    originWorldX: -120,
    originWorldZ: -120,
    buildableRadius: 118,
  })
describe('effective catalog placement transactions', () => {
  const facilities = new Set<string>(),
    decorations = new Set<string>()
  for (const theme of themeRegistry.list()) {
    for (const definition of Object.values(theme.facilities.definitions)) {
      if (facilities.has(definition.id)) continue
      facilities.add(definition.id)
      it(`${definition.id}: four rotations, invalid move and insufficient funds leave wallet/object intact`, () => {
        const grid = definition.waterfront ? new MapGrid(theme.world.mapGrid) : flatGrid()
        const occupancy = new MapOccupancy(grid)
        const system = new ParkBuildSystem(
          occupancy,
          { [definition.id]: definition },
          { initialCoins: 100000 },
        )
        const anchorFor = (rotation: 0 | 90 | 180 | 270) => {
          if (!definition.waterfront) return { x: 40, y: 40 }
          for (let y = 0; y < grid.height; y++)
            for (let x = 0; x < grid.width; x++) {
              const candidate = createFacilityInstance('probe', definition, { x, y }, rotation)
              if (occupancy.checkFacilityPlacement(candidate, definition).valid) return { x, y }
            }
          throw new Error('no valid coast')
        }
        const result = system.place(definition.id, anchorFor(0), 0)
        if (!result.success) throw new Error(result.reason)
        for (const rotation of [0, 90, 180, 270] as const) {
          const moved = system.move(result.value.id, anchorFor(rotation), rotation)
          expect(moved.success).toBe(true)
          if (!moved.success) throw new Error(moved.reason)
          for (const cell of getFacilityOccupiedCells(moved.value, definition))
            expect(occupancy.getOccupant(cell)?.entityId).toBe(result.value.id)
          const snapshot = system.getSnapshot()
          expect(system.move(result.value.id, { x: -100, y: -100 }, rotation).success).toBe(false)
          expect(system.getSnapshot()).toEqual(snapshot)
        }
        // 免费的预置设施（金峰镜湖的小火车、索道）没有"钱不够"这回事。
        if (definition.buildCost <= 0) return
        const poor = new ParkBuildSystem(
          new MapOccupancy(grid),
          { [definition.id]: definition },
          { initialCoins: Math.max(0, definition.buildCost - 1) },
        )
        expect(poor.place(definition.id, anchorFor(0), 0)).toEqual({
          success: false,
          reason: 'insufficient-funds',
        })
        expect(poor.getSnapshot().coins).toBe(Math.max(0, definition.buildCost - 1))
        expect(poor.getSnapshot().facilities).toEqual([])
      })
    }
    for (const definition of Object.values(theme.content?.decorations ?? {})) {
      const key = `${definition.id}:${definition.modelKey}`
      if (decorations.has(key)) continue
      decorations.add(key)
      it(`${key}: four rotations and failed moves/builds preserve occupancy and coins`, () => {
        let coins = Math.max(0, definition.buildCost - 1)
        const occupancy = new MapOccupancy(flatGrid())
        const system = new DecorationBuildSystem(
          occupancy,
          { [definition.id]: definition },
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
        expect(system.place(definition.id, { x: 40, y: 40 }, 0)).toEqual({
          success: false,
          reason: 'insufficient-funds',
        })
        expect(system.getSnapshot()).toEqual([])
        coins = 100000
        const result = system.place(definition.id, { x: 40, y: 40 }, 0)
        if (!result.success) throw new Error(result.reason)
        const afterBuildCoins = coins
        for (const rotation of [0, 90, 180, 270] as const) {
          const moved = system.move(result.value.id, { x: 40, y: 40 }, rotation)
          expect(moved.success).toBe(true)
          if (!moved.success) throw new Error(moved.reason)
          for (const cell of getDecorationOccupiedCells(moved.value, definition))
            expect(occupancy.getOccupant(cell)?.entityId).toBe(result.value.id)
          const snapshot = system.getSnapshot()
          expect(system.move(result.value.id, { x: -100, y: -100 }, rotation).success).toBe(false)
          expect(system.getSnapshot()).toEqual(snapshot)
          expect(coins).toBe(afterBuildCoins)
        }
      })
    }
  }
})
