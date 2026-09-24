import type { GridCoordinate } from '../../domain/world/MapGrid'
import type { GameSave } from '../../save/GameSave'
import type { ThemeSaveMigration } from '../types'

/**
 * v1 的入口格：按"南半侧、朝初始镜头"推导，落在世界 (11, 73)。默认镜头 2026-09-23 改到
 * z<0 一侧后，它就在孤峰背后了；v2 把入口挪到浮桥登岸点（见 `jadeEntranceCell`）。
 */
export const JADE_V1_ENTRANCE: Readonly<GridCoordinate> = { x: 93, y: 124 }

/**
 * v1 → v2：**玩家修的路一格不动**（包括旧入口那一格），只在新入口补一格路；
 * 存档里的游客清空，重新从新入口进园——他们的位置和路径都是相对旧入口算的。
 *
 * 旧路网和新入口之间要玩家自己接上。落在新保护格（小舍庭院、石径、树干）上的路和设施
 * 由读档时的跳过机制处理，不在这里删。
 */
export function createJadeV1ToV2Migration(newEntrance: Readonly<GridCoordinate>) {
  return (save: GameSave): GameSave => {
    const migrated = structuredClone(save)
    migrated.initialSceneVersion = 2
    const hasGate = migrated.roads.some(
      ({ coordinate }) => coordinate.x === newEntrance.x && coordinate.y === newEntrance.y,
    )
    if (!hasGate) migrated.roads.push({ coordinate: { ...newEntrance }, visitorCount: 0 })
    migrated.visitors = []
    return migrated
  }
}

export function jadeSaveMigrations(newEntrance: Readonly<GridCoordinate>): ThemeSaveMigration[] {
  return [{ fromVersion: 1, toVersion: 2, migrate: createJadeV1ToV2Migration(newEntrance) }]
}
