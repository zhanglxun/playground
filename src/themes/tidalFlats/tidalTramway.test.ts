import { describe, expect, it } from 'vitest'

import { MapGrid } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { RoadNetwork } from '../../domain/world/RoadNetwork'
import { RoadPathfinder } from '../../systems/pathfinding/RoadPathfinder'
import { TIDAL_FLATS_THEME } from './tidalFlatsTheme'
import { createTideState } from './tidalTide'
import { inWindbreak } from './tidalFlora'
import {
  GROUND_Y,
  HIGH_TIDE,
  ISLET,
  LIGHTHOUSE,
  TRAM_X,
  cellCentre,
  isletBuildable,
  tidalHeight,
} from './tidalTerrain'
import {
  TRAM_DWELL,
  TRAM_LENGTH,
  TRAM_SPEED,
  TRAM_STATIONS,
  createTidalTramway,
  tramFerryLink,
  tramPose,
} from './tidalTramway'

const neighbours = ({ x, y }: { x: number; y: number }) => [
  { x: x + 1, y },
  { x: x - 1, y },
  { x, y: y + 1 },
  { x, y: y - 1 },
]

describe('上岛小火车', () => {
  const grid = new MapGrid(TIDAL_FLATS_THEME.world.mapGrid)

  it('海堤站在林带北边的草地上，岛上站在岛顶；两头旁边都有可建格可以修路接过来', () => {
    const [hx, hz] = cellCentre(TRAM_STATIONS.home.x, TRAM_STATIONS.home.y)
    expect(hx).toBe(TRAM_X)
    expect(inWindbreak(hx, hz)).toBe(false)
    expect(inWindbreak(hx, hz + 2)).toBe(true)
    const [ix, iz] = cellCentre(TRAM_STATIONS.islet.x, TRAM_STATIONS.islet.y)
    expect(Math.hypot(ix - ISLET.x, iz - ISLET.z)).toBeLessThan(ISLET.radius)
    for (const station of [TRAM_STATIONS.home, TRAM_STATIONS.islet]) {
      expect(grid.getTerrain(station)).toBe('protected')
      expect(neighbours(station).some((cell) => grid.getTerrain(cell) === 'buildable')).toBe(true)
    }
  })

  it('岛顶可建地正好在 GROUND_Y、连成一片（至少 30 格），不压灯塔', () => {
    const cells: { x: number; y: number }[] = []
    for (let y = 0; y < grid.height; y++)
      for (let x = 0; x < grid.width; x++) {
        const [wx, wz] = cellCentre(x, y)
        if (Math.hypot(wx - ISLET.x, wz - ISLET.z) > ISLET.shelf) continue
        if (grid.getTerrain({ x, y }) !== 'buildable') continue
        cells.push({ x, y })
        // groundSurfaceY 契约：格子里任何一点的地表都正好是 GROUND_Y。
        for (const dx of [-1, -0.5, 0, 0.5, 1])
          for (const dz of [-1, -0.5, 0, 0.5, 1])
            expect(tidalHeight(wx + dx, wz + dz)).toBeCloseTo(GROUND_Y, 6)
        expect(Math.hypot(wx - LIGHTHOUSE.x, wz - LIGHTHOUSE.z)).toBeGreaterThan(LIGHTHOUSE.radius)
      }
    expect(cells.length).toBeGreaterThanOrEqual(30)
    // 从岛上站出发，四邻接能走到每一块可建格。
    const key = (c: { x: number; y: number }) => `${c.x}:${c.y}`
    const all = new Set(cells.map(key))
    const seen = new Set<string>()
    const queue = neighbours(TRAM_STATIONS.islet).filter((c) => all.has(key(c)))
    queue.forEach((c) => seen.add(key(c)))
    while (queue.length) {
      for (const n of neighbours(queue.pop()!))
        if (all.has(key(n)) && !seen.has(key(n))) {
          seen.add(key(n))
          queue.push(n)
        }
    }
    expect(seen.size).toBe(all.size)
    expect(isletBuildable(LIGHTHOUSE.x, LIGHTHOUSE.z)).toBe(false)
  })

  it('游客从入口修路到海堤站，坐车上岛，再走到岛上的路', () => {
    const roads = new RoadNetwork(grid, new MapOccupancy(grid))
    roads.setFerryLinks(TIDAL_FLATS_THEME.world.ferryLinks ?? [])
    const home = TRAM_STATIONS.home,
      islet = TRAM_STATIONS.islet
    const entrance = TIDAL_FLATS_THEME.world.entrance
    // 入口 → 横着走到线路那一列 → 竖着走到海堤站北边一格。
    const path: { x: number; y: number }[] = []
    const step = Math.sign(home.x - entrance.x)
    for (let x = entrance.x; x !== home.x; x += step) path.push({ x, y: entrance.y })
    const yStep = Math.sign(home.y - 1 - entrance.y) || 1
    for (let y = entrance.y; y !== home.y; y += yStep) path.push({ x: home.x, y })
    const placed = roads.addPath(path)
    expect(placed.success).toBe(true)
    const isletRoad = neighbours(islet).find((c) => grid.getTerrain(c) === 'buildable')!
    expect(roads.addPath([isletRoad]).success).toBe(true)

    const result = new RoadPathfinder(roads).findPath(entrance, isletRoad)
    expect(result.success).toBe(true)
    const route = result.success ? result.path : []
    const at = route.findIndex((c) => c.x === home.x && c.y === home.y)
    expect(route[at + 1]).toEqual(islet)
    expect(roads.ferryBetween(home, islet)?.seconds).toBeCloseTo(tramFerryLink().seconds, 6)
  })

  it('栈桥架在最高潮以上；车程 20～40 秒', () => {
    for (let z = -50; z < ISLET.z - ISLET.radius; z += 2)
      expect(tidalHeight(TRAM_X, z)).toBeLessThan(GROUND_Y)
    expect(HIGH_TIDE).toBeLessThan(GROUND_Y - 1)
    const seconds = TRAM_LENGTH / TRAM_SPEED
    expect(seconds).toBeGreaterThan(20)
    expect(seconds).toBeLessThan(40)
  })

  it('小火车来回跑：两头各停一会儿，中间连续、不瞬移', () => {
    expect(tramPose(0).docked).toBe(true)
    expect(tramPose(TRAM_DWELL + 1).docked).toBe(false)
    const leg = TRAM_LENGTH / TRAM_SPEED
    expect(tramPose(TRAM_DWELL + leg + 1).docked).toBe(true)
    expect(tramPose(TRAM_DWELL + leg + 1).z).toBeGreaterThan(tramPose(0).z + 80)
    let last = tramPose(0).z
    for (let t = 0.05; t < 4 * (leg + TRAM_DWELL); t += 0.05) {
      const z = tramPose(t).z
      expect(Math.abs(z - last)).toBeLessThan(TRAM_SPEED * 2 * 0.05)
      last = z
    }
  })

  it('建得出来、跟着时间走、销毁干净', () => {
    const tram = createTidalTramway()
    const state = createTideState()
    tram.update(state, 0)
    const train = tram.group.getObjectByName('小火车')!
    const z0 = train.position.z
    tram.update(state, TRAM_DWELL + 5)
    expect(train.position.z).toBeGreaterThan(z0)
    expect(tram.group.userData.sceneElementId).toBe('tidal-flats-tramway')
    tram.dispose()
  })
})
