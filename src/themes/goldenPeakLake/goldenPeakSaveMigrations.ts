import type { GridCoordinate } from '../../domain/world/MapGrid'
import type { ThemeSaveMigration } from '../types'
import { createJadeV1ToV2Migration } from '../jadePeak/jadePeakSaveMigrations'

/** v1 的入口格：湖南岸草甸中间，世界 (1, 31)。 */
export const GOLDEN_PEAK_V1_ENTRANCE: Readonly<GridCoordinate> = { x: 88, y: 103 }

/**
 * v1 → v2：入口挪到山谷最南端。做法同翡翠孤峰：玩家修的路一格不动，只在新入口补一格路，
 * 游客清空、从新入口重新进园。
 */
export function goldenPeakSaveMigrations(newEntrance: Readonly<GridCoordinate>): ThemeSaveMigration[] {
  return [{ fromVersion: 1, toVersion: 2, migrate: createJadeV1ToV2Migration(newEntrance) }]
}
