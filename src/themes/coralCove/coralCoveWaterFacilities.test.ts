import { TutorialMissionSystem } from '../../domain/missions/TutorialMissionSystem'
import { expect, it } from 'vitest'
import { WATER_FACILITY_IDS } from '../../data/waterFacilities'
import { createFacilityInstance, type FacilityRotation } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { FACILITY_MODEL_REGISTRY } from '../../rendering/facilities/facilityModels/facilityModelRegistry'
import { CORAL_COVE_THEME as theme } from './coralCoveTheme'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'

it.each(WATER_FACILITY_IDS)('registers and unlocks %s without changing the base theme', (id) => {
  const definition = theme.facilities.definitions[id]!
  expect(definition).toBeDefined()
  expect(theme.facilities.menuItems.some((item) => item.definitionId === id)).toBe(true)
  expect(theme.facilities.presentations[id]).toBeDefined()
  expect(theme.missions.initialUnlockedFacilityIds).toContain(id)
  expect(theme.models.facilityModelKeys).toContain(definition.modelKey)
  expect(FACILITY_MODEL_REGISTRY[definition.modelKey]).toBeTypeOf('function')
  expect(ATOLL_LAGOON_THEME.facilities.definitions[id]).toBeUndefined()
})

it.each(WATER_FACILITY_IDS)(
  'can place %s with a clear water route on the real coral-cove grid',
  (id) => {
    const grid = new MapGrid(theme.world.mapGrid)
    const occupancy = new MapOccupancy(grid)
    const definition = theme.facilities.definitions[id]!
    for (let y = 0; y < grid.height; y++)
      for (let x = 0; x < grid.width; x++) {
        for (const rotation of [0, 90, 180, 270] as FacilityRotation[]) {
          const instance = createFacilityInstance('water-test', definition, { x, y }, rotation)
          if (occupancy.checkFacilityPlacement(instance, definition).valid) return
        }
      }
    throw new Error(`${id} 在珊瑚秘湾找不到合法岸边与航道`)
  },
)

it('unlocks the water facilities when restoring an existing coral-cove save', () => {
  const oldMissions = new TutorialMissionSystem(
    theme.missions.definitions,
    Object.keys(ATOLL_LAGOON_THEME.facilities.definitions),
    () => {},
  )
  const missions = new TutorialMissionSystem(
    theme.missions.definitions,
    theme.missions.initialUnlockedFacilityIds,
    () => {},
  )
  missions.restore(oldMissions.getSnapshot())
  for (const id of WATER_FACILITY_IDS)
    expect(missions.getSnapshot().unlockedFacilityIds).toContain(id)
  expect(missions.getSnapshot().freeBuildUnlocked).toBe(false)
})
