import { describe, expect, it } from 'vitest'

import { TIDAL_FLATS_THEME } from './tidalFlatsTheme'
import { LAWN_OUTCROPS, floraProtectedCells, floraSpots, inWindbreak } from './tidalFlora'
import { TIDAL_GRID, cellCentre, shoreAt, tidalHeight, tidalTerrainAt } from './tidalTerrain'

const inGrid = (x: number, z: number) =>
  x >= TIDAL_GRID.originWorldX &&
  z >= TIDAL_GRID.originWorldZ &&
  x < TIDAL_GRID.originWorldX + TIDAL_GRID.width * TIDAL_GRID.cellSize &&
  z < TIDAL_GRID.originWorldZ + TIDAL_GRID.height * TIDAL_GRID.cellSize

describe('岸上植被与石头', () => {
  const spots = floraSpots()
  const overrides = new Map(
    (TIDAL_FLATS_THEME.world.mapGrid.terrainOverrides ?? []).map((o) => [
      `${o.coordinate.x}:${o.coordinate.y}`,
      o.terrain,
    ]),
  )
  const cellOf = (x: number, z: number) =>
    `${Math.floor((x - TIDAL_GRID.originWorldX) / TIDAL_GRID.cellSize)}:${Math.floor((z - TIDAL_GRID.originWorldZ) / TIDAL_GRID.cellSize)}`

  it('有林带、石头小景、远景树行，种类齐全', () => {
    const count = (kind: string) => spots.filter((s) => s.kind === kind).length
    expect(count('pine')).toBeGreaterThan(80)
    expect(count('poplarFar')).toBeGreaterThan(150)
    expect(count('tamarisk')).toBeGreaterThan(20)
    expect(count('boulder')).toBeGreaterThanOrEqual(LAWN_OUTCROPS.length * 3)
    expect(count('tuft') + count('flower')).toBeGreaterThan(200)
  })

  it('格网内的植被与石头都不落在可建造格上', () => {
    for (const s of spots) {
      if (!inGrid(s.x, s.z)) continue
      expect(
        overrides.has(cellOf(s.x, s.z)),
        `${s.kind} @ ${s.x.toFixed(1)},${s.z.toFixed(1)}`,
      ).toBe(true)
    }
  })

  it('全都长在陆地上（不在泥滩和水里）', () => {
    for (const s of spots) expect(shoreAt(s.x, s.z)).toBeLessThan(0.6)
  })

  it('入口和大片草坪仍可建造', () => {
    const { entrance } = TIDAL_FLATS_THEME.world
    expect(overrides.has(`${entrance.x}:${entrance.y}`)).toBe(false)
    let buildable = 0
    for (let y = 0; y < TIDAL_GRID.height; y++)
      for (let x = 0; x < TIDAL_GRID.width; x++) if (!overrides.has(`${x}:${y}`)) buildable++
    expect(buildable).toBeGreaterThan(7000)
  })

  it('受保护格本来都是平地（不改动地形契约）', () => {
    for (const o of floraProtectedCells()) {
      const [x, z] = cellCentre(o.coordinate.x, o.coordinate.y)
      if (tidalTerrainAt(x, z) !== 'buildable') continue
      expect(
        inWindbreak(x, z) || LAWN_OUTCROPS.some((c) => Math.hypot(x - c.x, z - c.z) < c.radius),
      ).toBe(true)
      expect(tidalHeight(x, z)).toBeCloseTo(3, 6)
    }
  })
})
