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

/**
 * 只在本地开发环境可玩的在建主题：开船、钓鱼的手感要亲手试，草稿进不了游戏。
 * 线上构建里 `import.meta.env.DEV` 为 false，这段整个被裁掉；开发环境下它们的存档
 * 只留在本机、永不上云（`save/localOnlyThemes.ts`）。毕业时移到上面的正式列表。
 */
const DEV_PLAYABLE_THEMES = import.meta.env.DEV ? [CORAL_ARCHIPELAGO_THEME] : []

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
  ...DEV_PLAYABLE_THEMES,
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
