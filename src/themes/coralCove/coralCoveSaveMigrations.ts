import type { GridCoordinate } from '../../domain/world/MapGrid'
import type { GameSave } from '../../save/GameSave'
import type { ThemeSaveMigration } from '../types'

/**
 * The original gate sat in the cottage forecourt.  It now meets the shore-side
 * end of the jetty, leaving the compact central island clear for player builds.
 */
export const CORAL_COVE_OLD_ENTRANCE = { x: 48, y: 50 } as const
export const CORAL_COVE_JETTY_ENTRANCE = { x: 52, y: 53 } as const

function isCoordinate(
  coordinate: GridCoordinate,
  expected: Readonly<GridCoordinate>,
): boolean {
  return coordinate.x === expected.x && coordinate.y === expected.y
}

function migrateCoordinate(coordinate: GridCoordinate): GridCoordinate {
  return isCoordinate(coordinate, CORAL_COVE_OLD_ENTRANCE)
    ? { ...CORAL_COVE_JETTY_ENTRANCE }
    : coordinate
}

/** Preserve every player-built route; only relocate the old one-cell starter gate road. */
export function migrateCoralCoveV1ToV2(save: GameSave): GameSave {
  const migrated = structuredClone(save)
  migrated.initialSceneVersion = 2
  migrated.roads = migrated.roads.map((road) => ({
    ...road,
    coordinate: migrateCoordinate(road.coordinate),
  }))
  migrated.visitors = migrated.visitors.map((visitor) => ({
    ...visitor,
    currentGridPosition: migrateCoordinate(visitor.currentGridPosition),
    currentPath: visitor.currentPath.map(migrateCoordinate),
    target: visitor.target
      ? { ...visitor.target, coordinate: migrateCoordinate(visitor.target.coordinate) }
      : null,
  }))
  return migrated
}

export const CORAL_COVE_SAVE_MIGRATIONS = [
  { fromVersion: 1, toVersion: 2, migrate: migrateCoralCoveV1ToV2 },
] as const satisfies readonly ThemeSaveMigration[]
