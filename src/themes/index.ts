import { ThemeRegistry } from './ThemeRegistry'
import { CORAL_COVE_THEME } from './coralCove/coralCoveTheme'
import { ATOLL_LAGOON_THEME } from './atollLagoon/atollLagoonTheme'
import { SYDNEY_THEME } from './sydney/sydneyTheme'
import { GUANGZHOU_THEME } from './guangzhou/guangzhouTheme'
import { PARIS_THEME } from './paris/parisTheme'
import { EGYPT_THEME } from './egypt/egyptTheme'
import { NEW_ZEALAND_THEME } from './newZealand/newZealandTheme'
import { GLACIER_AURORA_THEME } from './glacierAurora/glacierAuroraTheme'
import { RED_ROCK_CANYON_THEME } from './redRockCanyon/redRockCanyonTheme'
import { JADE_PEAK_THEME } from './jadePeak/jadePeakTheme'
import { BLACK_SAND_COAST_THEME } from './blackSandCoast/blackSandCoastTheme'
import { GOLDEN_PEAK_LAKE_THEME } from './goldenPeakLake/goldenPeakLakeTheme'
import { CORAL_ARCHIPELAGO_THEME } from './coralArchipelago/coralArchipelagoTheme'
import { CLIFF_FORTRESS_THEME } from './cliffFortress/cliffFortressTheme'
import { TIDAL_FLATS_THEME } from './tidalFlats/tidalFlatsTheme'
import { WHALE_ISLE_THEME } from './whaleIsle/whaleIsleTheme'
import type { ThemePack } from './types'

/**
 * 只在本地开发环境可玩的在建主题：线上构建里 `import.meta.env.DEV` 为 false，这段整个被
 * 裁掉；开发环境下它们的存档只留在本机、永不上云（`save/localOnlyThemes.ts`）。毕业时移到
 * 下面的正式列表。目前没有（潮汐滩涂 2026-12-02 已毕业）。
 */
const DEV_PLAYABLE_THEMES: readonly ThemePack[] = []

export const themeRegistry = new ThemeRegistry([
  SYDNEY_THEME,
  GUANGZHOU_THEME,
  PARIS_THEME,
  EGYPT_THEME,
  NEW_ZEALAND_THEME,
  ATOLL_LAGOON_THEME,
  GLACIER_AURORA_THEME,
  RED_ROCK_CANYON_THEME,
  CORAL_COVE_THEME,
  JADE_PEAK_THEME,
  BLACK_SAND_COAST_THEME,
  GOLDEN_PEAK_LAKE_THEME,
  // 2026-10-27 正式接入（原先只在本地开发环境注册、存档只存本机）。
  CORAL_ARCHIPELAGO_THEME,
  // 2026-11-10 崖岛要塞（海防塔防）正式接入（原先只在开发环境注册、存档只存本机）。
  CLIFF_FORTRESS_THEME,
  // 2026-12-02 潮汐滩涂正式接入（1.19.0；原先只在开发环境注册、存档只存本机）。
  TIDAL_FLATS_THEME,
  // 2026-12-23 鲸屿正式接入（1.19.0）。
  WHALE_ISLE_THEME,
  ...DEV_PLAYABLE_THEMES,
])
export {
  ATOLL_LAGOON_THEME,
  BLACK_SAND_COAST_THEME,
  CLIFF_FORTRESS_THEME,
  GOLDEN_PEAK_LAKE_THEME,
  GLACIER_AURORA_THEME,
  EGYPT_THEME,
  GUANGZHOU_THEME,
  JADE_PEAK_THEME,
  NEW_ZEALAND_THEME,
  PARIS_THEME,
  RED_ROCK_CANYON_THEME,
  SYDNEY_THEME,
  TIDAL_FLATS_THEME,
  WHALE_ISLE_THEME,
}
export type { ThemeId, ThemePack } from './types'
