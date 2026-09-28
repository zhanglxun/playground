import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { MapGrid } from '../../domain/world/MapGrid'
import type { GameSave } from '../../save/GameSave'
import type { LandmarkPlacement } from '../types'
import {
  COTTAGE_PATH_START,
  entranceWorld,
  jadeLandingPoint,
  jadeLivingFootprints,
  landmarkToWorld,
} from './jadePeakFootprints'
import { jadeGroveTreeLayout } from './jadePeakFlora'
import { JADE_PEAK_LANDMARKS } from './jadePeakLandmarks'
import { JADE_PALM_GROVES } from './jadePeakPalmGroves'
import { JADE_V1_ENTRANCE } from './jadePeakSaveMigrations'
import { JADE_GRID, jadePeakHeight } from './jadePeakTerrain'
import { JADE_PEAK_THEME } from './jadePeakTheme'

const grid = new MapGrid(JADE_PEAK_THEME.world.mapGrid)

function cellOf(x: number, z: number) {
  return {
    x: Math.floor((x - JADE_GRID.originWorldX) / JADE_GRID.cellSize),
    y: Math.floor((z - JADE_GRID.originWorldZ) / JADE_GRID.cellSize),
  }
}

describe('jade living landmarks: entrance, footprints and path', () => {
  it('opens the park at the pier landing, on a free cell the starter road and guide use', () => {
    const { entrance } = JADE_PEAK_THEME.world
    expect(grid.isBuildable(entrance)).toBe(true)
    expect(entranceWorld(entrance).distanceTo(jadeLandingPoint())).toBeLessThan(30)
    // 默认镜头从 z<0 一侧看过来；入口必须在这一侧，不能藏在孤峰背后。
    expect(entranceWorld(entrance).y).toBeLessThan(0)
    expect(JADE_PEAK_THEME.initialState.roads).toEqual([entrance])
    expect(JADE_PEAK_THEME.initialState.guide.approachRoad).toEqual(entrance)
  })

  it('maps every living-landmark zone to protected terrain and ties the cottage to its zone', () => {
    const zones = JADE_PEAK_THEME.scene.protectedZones
    expect(zones.map((zone) => zone.id)).toContain('jade-cottage-grounds')
    for (const zone of zones)
      for (const cell of zone.cells) expect(grid.getTerrain(cell)).toBe('protected')
    const cottage = JADE_PEAK_THEME.scene.landmarks.find((l) => l.id === 'jade-mountain-cottage')
    expect(cottage?.protectedZoneId).toBe('jade-cottage-grounds')
    // 小舍自己脚下那一格一定是保护格。
    const [x, , z] = JADE_PEAK_LANDMARKS.find((l) => l.id === 'jade-mountain-cottage')!.position
    expect(grid.getTerrain(cellOf(x, z))).toBe('protected')
  })

  it('never leaves a palm trunk standing on a buildable cell', () => {
    JADE_PALM_GROVES.forEach((grove, index) => {
      const placement = JADE_PEAK_LANDMARKS.find((l) => l.id === grove.id)!
      for (const tree of jadeGroveTreeLayout(index)) {
        const trunk = landmarkToWorld(placement, tree.x, tree.z)
        expect(grid.isBuildable(cellOf(trunk.x, trunk.y)), `${grove.id} 的树干压在可建格上`).toBe(
          false,
        )
      }
    })
  })

  it('keeps the fishing camp and the beached canoe on the unbuildable beach slope', () => {
    // 滩坡本来不可建；两处又被圈进水岸障碍（protected），让水上设施的码头绕开它们。
    const obstacles = jadeLivingFootprints(JADE_PEAK_LANDMARKS).zones.find(
      (zone) => zone.id === 'jade-shore-obstacles',
    )!
    for (const id of ['jade-fishing-camp', 'jade-canoe']) {
      const [x, , z] = JADE_PEAK_LANDMARKS.find((l) => l.id === id)!.position
      expect(grid.getTerrain(cellOf(x, z)), id).toBe('protected')
      expect(obstacles.cells, id).toContainEqual(cellOf(x, z))
      expect(jadePeakHeight(x, z), id).toBeGreaterThan(0.3)
    }
  })

  it('moves the protected grounds with the cottage when the editor saves a new position', () => {
    const moved: LandmarkPlacement[] = JADE_PEAK_LANDMARKS.map((placement) =>
      placement.id === 'jade-mountain-cottage'
        ? { ...placement, position: [18, 3, 62] as const }
        : placement,
    )
    const before = jadeLivingFootprints(JADE_PEAK_LANDMARKS).zones.find(
      (z) => z.id === 'jade-cottage-grounds',
    )!
    const after = jadeLivingFootprints(moved).zones.find((z) => z.id === 'jade-cottage-grounds')!
    expect(after.cells).toContainEqual(cellOf(18, 62))
    expect(after.cells).not.toContainEqual(cellOf(53.4, -25.9))
    expect(before.cells).toContainEqual(cellOf(53.4, -25.9))
  })

  it('migrates v1 saves: every player road stays, the new gate gets a road, visitors respawn', () => {
    const migration = JADE_PEAK_THEME.saveMigrations!.find((m) => m.fromVersion === 1)!
    const playerRoad = { coordinate: { x: 94, y: 124 }, visitorCount: 2 }
    const migrated = migration.migrate({
      themeId: 'jade-peak',
      initialSceneVersion: 1,
      roads: [{ coordinate: { ...JADE_V1_ENTRANCE }, visitorCount: 0 }, playerRoad],
      visitors: [{ id: 'v1' }],
    } as unknown as GameSave)
    expect(migrated.initialSceneVersion).toBe(2)
    expect(migrated.roads.map((road) => road.coordinate)).toEqual([
      JADE_V1_ENTRANCE,
      playerRoad.coordinate,
      JADE_PEAK_THEME.world.entrance,
    ])
    expect(migrated.visitors).toEqual([])
    expect(JADE_PEAK_THEME.version).toBe(2)
  })

  it('lays the boardwalk onto the pier deck and walks the stones out of the moved cottage', () => {
    const world = JADE_PEAK_THEME.createWorld(JADE_PEAK_THEME.world)
    const stones = world.root.getObjectByName('小舍石径 · 火山黑石踏步') as THREE.InstancedMesh
    const cottage = world.root.getObjectByName('山岚小舍与花园')!
    const first = () => {
      const matrix = new THREE.Matrix4()
      stones.getMatrixAt(0, matrix)
      return new THREE.Vector3().setFromMatrixPosition(matrix)
    }
    const start = () =>
      cottage.localToWorld(new THREE.Vector3(COTTAGE_PATH_START[0], 0, COTTAGE_PATH_START[1]))
    expect(stones.count).toBeGreaterThan(0)
    expect(first().setY(0).distanceTo(start().setY(0))).toBeLessThan(1.2)
    const firstStone = first()
    expect(firstStone.y).toBeCloseTo(jadePeakHeight(firstStone.x, firstStone.z) + 0.03, 3)

    cottage.position.x -= 6
    world.update(1)
    expect(first().setY(0).distanceTo(start().setY(0))).toBeLessThan(1.2)
    world.dispose()
  })
})
