import type { GridCoordinate } from '../../domain/world/MapGrid'
import type { GameSave } from '../../save/GameSave'
import type { ThemeSaveMigration } from '../types'

const offsetCoordinate = ({ x, y }: GridCoordinate): GridCoordinate => ({ x: x + 11, y: y + 2 })

export function migrateParisLayoutV1ToV2(save: GameSave): GameSave {
  const migrated = structuredClone(save)
  migrated.initialSceneVersion = 3
  migrated.facilities = migrated.facilities.map((facility) => ({
    ...facility,
    gridPosition: offsetCoordinate(facility.gridPosition),
  }))
  migrated.roads = migrated.roads.map((road) => ({
    ...road,
    coordinate: offsetCoordinate(road.coordinate),
  }))
  migrated.decorations = migrated.decorations.map((decoration) => ({
    ...decoration,
    gridPosition: offsetCoordinate(decoration.gridPosition),
  }))
  migrated.visitors = migrated.visitors.map((visitor) => ({
    ...visitor,
    currentGridPosition: offsetCoordinate(visitor.currentGridPosition),
    currentPath: visitor.currentPath.map(offsetCoordinate),
    target: visitor.target
      ? { ...visitor.target, coordinate: offsetCoordinate(visitor.target.coordinate) }
      : null,
  }))
  return migrated
}

export const PARIS_SAVE_MIGRATIONS = [
  { fromVersion: 1, toVersion: 2, migrate: migrateParisLayoutV1ToV2 },
] as const satisfies readonly ThemeSaveMigration[]
