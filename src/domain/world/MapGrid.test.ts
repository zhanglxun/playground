import { describe, expect, it } from 'vitest'

import { MapGrid } from './MapGrid'
import { createDefaultMapGrid } from './createDefaultMapGrid'

describe('MapGrid', () => {
  it('converts grid cells to their world-space centers', () => {
    const grid = createDefaultMapGrid()

    expect(grid.gridToWorld({ x: 0, y: 0 })).toEqual({ x: -49, z: -49 })
    expect(grid.gridToWorld({ x: 25, y: 25 })).toEqual({ x: 1, z: 1 })
    expect(grid.gridToWorld({ x: 49, y: 49 })).toEqual({ x: 49, z: 49 })
  })

  it('converts world positions back to grid cells', () => {
    const grid = createDefaultMapGrid()

    expect(grid.worldToGrid({ x: -50, z: -50 })).toEqual({ x: 0, y: 0 })
    expect(grid.worldToGrid({ x: 0, z: 0 })).toEqual({ x: 25, y: 25 })
    expect(grid.worldToGrid({ x: 49.99, z: 49.99 })).toEqual({ x: 49, y: 49 })
    expect(grid.worldToGrid({ x: 50, z: 0 })).toBeNull()
  })

  it('marks cells fully contained by the rectangular default park as buildable', () => {
    const grid = createDefaultMapGrid()

    expect(grid.isBuildable({ x: 25, y: 25 })).toBe(true)
    expect(grid.getTerrain({ x: 25, y: 25 })).toBe('buildable')
    expect(grid.isBuildable({ x: 1, y: 25 })).toBe(true)
    expect(grid.getTerrain({ x: 1, y: 25 })).toBe('buildable')
    expect(grid.isBuildable({ x: 0, y: 25 })).toBe(false)
    expect(grid.isBuildable({ x: 0, y: 0 })).toBe(false)
  })

  it('rejects invalid coordinates and configuration', () => {
    const grid = createDefaultMapGrid()

    expect(grid.isInBounds({ x: 1.5, y: 2 })).toBe(false)
    expect(() => grid.gridToWorld({ x: -1, y: 0 })).toThrow(RangeError)
    expect(
      () =>
        new MapGrid({
          width: 0,
          height: 10,
          cellSize: 2,
          originWorldX: 0,
          originWorldZ: 0,
          buildableRadius: 5,
        }),
    ).toThrow(RangeError)
  })

  it('iterates exactly the buildable cells', () => {
    const grid = createDefaultMapGrid()
    const visited: string[] = []

    grid.forEachBuildableCell(({ x, y }) => visited.push(`${x}:${y}`))

    expect(grid.countBuildableCells()).toBe(2016)
    expect(visited).toHaveLength(2016)
    expect(visited).toContain('25:25')
    expect(visited).not.toContain('0:0')
  })

  it('applies irregular water and protected-cell terrain masks', () => {
    const grid = new MapGrid({
      width: 5,
      height: 5,
      cellSize: 1,
      originWorldX: 0,
      originWorldZ: 0,
      buildableRadius: 10,
      terrainOverrides: [
        { coordinate: { x: 1, y: 1 }, terrain: 'water' },
        { coordinate: { x: 2, y: 2 }, terrain: 'protected' },
        { coordinate: { x: 3, y: 3 }, terrain: 'background' },
      ],
    })

    expect(grid.getTerrain({ x: 1, y: 1 })).toBe('water')
    expect(grid.getTerrain({ x: 2, y: 2 })).toBe('protected')
    expect(grid.getTerrain({ x: 3, y: 3 })).toBe('background')
    expect(grid.isBuildable({ x: 1, y: 1 })).toBe(false)
    expect(grid.countBuildableCells()).toBe(22)
  })

  it('rejects duplicate and out-of-bounds terrain overrides', () => {
    const base = {
      width: 2,
      height: 2,
      cellSize: 1,
      originWorldX: 0,
      originWorldZ: 0,
      buildableRadius: 10,
    }

    expect(
      () =>
        new MapGrid({
          ...base,
          terrainOverrides: [{ coordinate: { x: 2, y: 0 }, terrain: 'water' }],
        }),
    ).toThrow('地形覆盖坐标越界')
    expect(
      () =>
        new MapGrid({
          ...base,
          terrainOverrides: [
            { coordinate: { x: 1, y: 1 }, terrain: 'water' },
            { coordinate: { x: 1, y: 1 }, terrain: 'protected' },
          ],
        }),
    ).toThrow('地形覆盖坐标重复')
  })
})
