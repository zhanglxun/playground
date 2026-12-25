import { createRetryableLoader } from './shared/retryableLoader'
import type { ThemeId, ThemePack } from './types'

/**
 * 按需加载主题。
 *
 * 每个主题包在模块求值时就会把整张地形、航线算出来：16 个一起算在快机器上也要一秒多，
 * 慢机器要好几秒，而登录页和书架只需要 `themeCatalog.ts` 里的文字。所以应用本体只认这张表，
 * 进哪个乐园才加载哪个；`themes/index.ts` 的同步注册表留给编辑器、画廊和测试。
 *
 * 新主题毕业时两边都要加，`themeLoader.test.ts` 会核对名单与顺序。
 */
const THEME_LOADERS = {
  sydney: () => import('./sydney/sydneyTheme').then((m) => m.SYDNEY_THEME),
  guangzhou: () => import('./guangzhou/guangzhouTheme').then((m) => m.GUANGZHOU_THEME),
  paris: () => import('./paris/parisTheme').then((m) => m.PARIS_THEME),
  egypt: () => import('./egypt/egyptTheme').then((m) => m.EGYPT_THEME),
  'new-zealand': () => import('./newZealand/newZealandTheme').then((m) => m.NEW_ZEALAND_THEME),
  'atoll-lagoon': () => import('./atollLagoon/atollLagoonTheme').then((m) => m.ATOLL_LAGOON_THEME),
  'glacier-aurora': () =>
    import('./glacierAurora/glacierAuroraTheme').then((m) => m.GLACIER_AURORA_THEME),
  'red-rock-canyon': () =>
    import('./redRockCanyon/redRockCanyonTheme').then((m) => m.RED_ROCK_CANYON_THEME),
  'coral-cove': () => import('./coralCove/coralCoveTheme').then((m) => m.CORAL_COVE_THEME),
  'jade-peak': () => import('./jadePeak/jadePeakTheme').then((m) => m.JADE_PEAK_THEME),
  'black-sand-coast': () =>
    import('./blackSandCoast/blackSandCoastTheme').then((m) => m.BLACK_SAND_COAST_THEME),
  'golden-peak-lake': () =>
    import('./goldenPeakLake/goldenPeakLakeTheme').then((m) => m.GOLDEN_PEAK_LAKE_THEME),
  'coral-archipelago': () =>
    import('./coralArchipelago/coralArchipelagoTheme').then((m) => m.CORAL_ARCHIPELAGO_THEME),
  'cliff-fortress': () =>
    import('./cliffFortress/cliffFortressTheme').then((m) => m.CLIFF_FORTRESS_THEME),
  'tidal-flats': () => import('./tidalFlats/tidalFlatsTheme').then((m) => m.TIDAL_FLATS_THEME),
  'whale-isle': () => import('./whaleIsle/whaleIsleTheme').then((m) => m.WHALE_ISLE_THEME),
} satisfies Record<string, () => Promise<ThemePack>>

/** 线上可玩主题的 id，顺序与注册表一致。只要名单、不要主题包的地方都用它。 */
export const PLAYABLE_THEME_IDS: readonly ThemeId[] = Object.keys(THEME_LOADERS)

const loaders = new Map<ThemeId, () => Promise<ThemePack>>(
  Object.entries(THEME_LOADERS).map(([id, load]) => [id, createRetryableLoader(load)]),
)

export async function loadThemePack(themeId: ThemeId): Promise<ThemePack> {
  const load = loaders.get(themeId)
  if (!load) throw new Error(`找不到主题: ${themeId}`)
  return load()
}
