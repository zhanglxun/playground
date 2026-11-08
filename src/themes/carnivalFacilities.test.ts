import { expect, it } from 'vitest'
import * as THREE from 'three'
import { themeRegistry } from './index'
import { CARNIVAL_FACILITY_IDS } from '../data/carnivalFacilities'
import { MapGrid } from '../domain/world/MapGrid'
import { MapOccupancy } from '../domain/world/MapOccupancy'
import { RoadNetwork } from '../domain/world/RoadNetwork'
import { RoadPathfinder } from '../systems/pathfinding/RoadPathfinder'
import { ParkBuildSystem } from '../domain/build/ParkBuildSystem'
import {
  createFacilityInstance,
  getFacilityEntranceCoordinate,
  getFacilityOccupiedCells,
  type FacilityRotation,
} from '../domain/facilities/Facility'
import { VisitorPool } from '../domain/visitors/VisitorPool'
import { VisitorSystem } from '../systems/visitors/VisitorSystem'
import { FacilitySystem } from '../systems/facilities/FacilitySystem'
import { TutorialMissionSystem } from '../domain/missions/TutorialMissionSystem'
import { PlacedFacilityRenderer } from '../rendering/facilities/PlacedFacilityRenderer'
import { createGameSave, CURRENT_GAME_SAVE_VERSION } from '../save/GameSave'
import { MemoryGameSaveRepository } from '../save/GameSaveRepository'
import { getThemeAutosaveSlot, loadThemeSave, migrateSaveForTheme } from '../save/ThemeSaveManager'
import { validateThemePack } from './validateThemePack'

// 崖岛要塞是海防塔防主题：没有游乐设施，也不带装饰内容。
for (const theme of themeRegistry.list().filter((item) => item.id !== 'cliff-fortress')) {
  it(`${theme.id}: all shared facilities build, operate, rotate and round-trip`, async () => {
    expect(() => validateThemePack(theme)).not.toThrow()
    const grid = new MapGrid(theme.world.mapGrid)
    const definitions = theme.facilities.definitions
    const repository = new MemoryGameSaveRepository()
    for (const id of CARNIVAL_FACILITY_IDS) {
      const definition = definitions[id]!
      expect(theme.facilities.menuItems.filter((item) => item.definitionId === id)).toHaveLength(1)
      for (const rotation of [0, 90, 180, 270] as FacilityRotation[]) {
        const occupancy = new MapOccupancy(grid)
        const builds = new ParkBuildSystem(occupancy, definitions, { initialCoins: 2000 })
        const roads = new RoadNetwork(grid, occupancy)
        let anchor: { x: number; y: number } | undefined
        for (let y = 2; y < grid.height - 5 && !anchor; y++)
          for (let x = 2; x < grid.width - 5; x++) {
            const instance = createFacilityInstance('candidate', definition, { x, y }, rotation)
            if (
              [
                ...getFacilityOccupiedCells(instance, definition),
                getFacilityEntranceCoordinate(instance, definition),
              ].every((cell) => grid.isBuildable(cell))
            ) {
              anchor = { x, y }
              break
            }
          }
        expect(anchor).toBeDefined()
        const placed = builds.place(id, anchor!, rotation)
        if (!placed.success) throw new Error(placed.reason)
        const entrance = getFacilityEntranceCoordinate(placed.value, definition)
        expect(roads.addPath([entrance]).success).toBe(true)
        builds.refreshRoadConnections(roads)
        expect(builds.getFacility(placed.value.id)!.status).toBe('idle')
        const pool = new VisitorPool({ initialSize: 1, maxSize: 1 })
        const visitor = pool.acquire({
          id: 'visitor',
          name: '验收游客',
          entrance,
          enteredAtGameSeconds: 0,
        })!
        visitor.state = 'queueing'
        visitor.target = { kind: 'facility', entityId: placed.value.id, coordinate: entrance }
        const budget = visitor.budget
        const visitors = new VisitorSystem(
          pool,
          new RoadPathfinder(roads),
          () => builds.getSnapshot().facilities,
          { entrance, definitions, targetVisitorCount: 0 },
        )
        const system = new FacilitySystem(builds, definitions, visitors)
        for (const delta of [0, 2, 2, definition.cycleDurationSeconds, 2]) system.update(delta)
        expect(builds.getFacility(placed.value.id)!.totalRevenue).toBe(definition.ticketPrice)
        expect(visitor.budget).toBe(budget - definition.ticketPrice)
        expect(visitor.state).toBe('choosing-target')
        // Actual placement renderer, including ground contract and road flag.
        const scene = new THREE.Scene()
        const renderer = new PlacedFacilityRenderer(
          scene,
          grid,
          definitions,
          theme.world.environment.groundSurfaceY,
        )
        renderer.sync([{ ...builds.getFacility(placed.value.id)!, status: 'running' }])
        renderer.update(0.6, 1)
        const object = scene.getObjectByName(`Facility ${placed.value.id}`)!
        const marker = object.getObjectByName('Facility Entrance')!
        const world = grid.gridToWorld(entrance)
        expect(marker.getWorldPosition(new THREE.Vector3()).x).toBeCloseTo(world.x)
        expect(marker.getWorldPosition(new THREE.Vector3()).z).toBeCloseTo(world.z)
        expect(new THREE.Box3().setFromObject(object).min.y).toBeGreaterThanOrEqual(
          theme.world.environment.groundSurfaceY - 1e-6,
        )
        renderer.dispose()
        expect(scene.children).toHaveLength(0)
        const missions = new TutorialMissionSystem(
          theme.missions.definitions,
          theme.missions.initialUnlockedFacilityIds,
          () => {},
        )
        const legacy = missions.getSnapshot()
        legacy.unlockedFacilityIds = legacy.unlockedFacilityIds.filter(
          (value) => !CARNIVAL_FACILITY_IDS.includes(value),
        )
        missions.restore(legacy)
        expect(missions.isFacilityUnlocked(id)).toBe(true)
        const save = createGameSave({
          themeId: theme.id,
          themeVersion: theme.version,
          initialSceneVersion: theme.initialState.layoutVersion,
          savedAt: '2026-09-08T00:00:00.000Z',
          resources: { coins: builds.getSnapshot().coins, happyStars: 0, cleanliness: 80 },
          facilities: builds.getSnapshot().facilities,
          roads: roads.getSnapshot().cells,
          missions: missions.getSnapshot(),
          visitors: [],
          statistics: {
            elapsedGameSeconds: 0,
            totalVisitors: 1,
            completedRides: 1,
            totalRevenue: definition.ticketPrice,
          },
        })
        await repository.save(getThemeAutosaveSlot(theme.id), save)
        const loaded = (await loadThemeSave(repository, theme))!
        expect(loaded.version).toBe(CURRENT_GAME_SAVE_VERSION)
        const restoredOccupancy = new MapOccupancy(grid)
        const restored = new ParkBuildSystem(restoredOccupancy, definitions)
        expect(
          restored.restore({ coins: loaded.resources.coins, facilities: loaded.facilities }),
        ).toEqual([])
        const restoredRoads = new RoadNetwork(grid, restoredOccupancy)
        restoredRoads.restore(loaded.roads)
        restored.refreshRoadConnections(restoredRoads)
        expect(restored.getSnapshot().facilities[0]).toMatchObject({
          definitionId: id,
          rotation,
          totalRevenue: definition.ticketPrice,
        })
        expect(restored.demolish(placed.value.id).success).toBe(true)
        const other = themeRegistry.list().find((item) => item.id !== theme.id)!
        expect(() => migrateSaveForTheme(loaded, other)).toThrow('不一致')
        expect(await loadThemeSave(repository, other)).toBeNull()
        expect(builds.undoLastBuild().success).toBe(true)
      }
    }
  })
}
it('injected definitions are isolated between themes', () => {
  const [a, b] = themeRegistry.list()
  for (const id of CARNIVAL_FACILITY_IDS) {
    expect(a!.facilities.definitions[id]).not.toBe(b!.facilities.definitions[id])
    expect(a!.facilities.definitions[id]!.footprint).not.toBe(
      b!.facilities.definitions[id]!.footprint,
    )
  }
})
