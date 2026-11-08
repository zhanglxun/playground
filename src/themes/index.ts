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
  // 2026-11 崖岛要塞转型海防塔防（MVP）：只在开发环境注册、存档只存本机，毕业前不上线。
  ...(import.meta.env.DEV ? [CLIFF_FORTRESS_THEME] : []),
])
export {
  ATOLL_LAGOON_THEME,
  BLACK_SAND_COAST_THEME,
  GOLDEN_PEAK_LAKE_THEME,
  GLACIER_AURORA_THEME,
  EGYPT_THEME,
  GUANGZHOU_THEME,
  JADE_PEAK_THEME,
  NEW_ZEALAND_THEME,
  PARIS_THEME,
  RED_ROCK_CANYON_THEME,
  SYDNEY_THEME,
}
export type { ThemeId, ThemePack } from './types'
