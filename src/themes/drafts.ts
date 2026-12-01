import type { ThemePack } from './types'
import { CORAL_ARCHIPELAGO_THEME } from './coralArchipelago/coralArchipelagoTheme'
import { TIDAL_FLATS_THEME } from './tidalFlats/tidalFlatsTheme'

/**
 * 在建主题（草稿）——只被开发工具引用，不进 `themeRegistry`，不进 `THEME_CATALOG`。
 *
 * `themeRegistry` 同时驱动云同步与存档槽枚举；半成品主题一旦登记，每位用户都会
 * 开始同步该 id。草稿层让场景预览和编辑器能够调试内容，同时不把未毕业主题暴露给
 * 玩家、存档或同步流程。详情见新增主题检查清单 §1。
 *
 * 珊瑚秘湾、翡翠孤峰、黑沙火山岸和金峰镜湖已转入正式主题，使用通用经营与存档入口。
 */
// 崖岛要塞 2026-10-03 搁置；2026-11 转型海防塔防（1.17.0 计划），MVP 起正式注册。
// 金峰镜湖 2026-10-12 转入正式主题。
// 珊瑚群岛 2026-10-26 立项（`0.12`），阶段 A 灰模 2026-10-27 选定散列布局。
// 潮汐滩涂 2026-12-01 立项（`1.19.0`），见 docs/design/specs/潮汐滩涂-场景设计.md；开发环境下
// 同时登记在 `themes/index.ts` 的 DEV_PLAYABLE_THEMES 里（能进游戏），这里留着给线上构建的工具用。
export const DRAFT_THEMES: readonly ThemePack[] = [CORAL_ARCHIPELAGO_THEME, TIDAL_FLATS_THEME]

/** 正式 + 草稿，按 id 去重——开发工具用这个列表，生产代码一律用 `themeRegistry`。 */
export function listThemesForTools(registered: readonly ThemePack[]): ThemePack[] {
  const byId = new Map(registered.map((theme) => [theme.id, theme]))
  for (const draft of DRAFT_THEMES) if (!byId.has(draft.id)) byId.set(draft.id, draft)
  return [...byId.values()]
}
