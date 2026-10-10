import type { ThemePack } from './types'
import { CLIFF_FORTRESS_THEME } from './cliffFortress/cliffFortressTheme'
import { GOLDEN_PEAK_LAKE_THEME } from './goldenPeakLake/goldenPeakLakeTheme'

/**
 * 在建主题（草稿）——只被开发工具引用，不进 `themeRegistry`，不进 `THEME_CATALOG`。
 *
 * `themeRegistry` 同时驱动云同步与存档槽枚举；半成品主题一旦登记，每位用户都会
 * 开始同步该 id。草稿层让场景预览和编辑器能够调试内容，同时不把未毕业主题暴露给
 * 玩家、存档或同步流程。详情见新增主题检查清单 §1。
 *
 * 珊瑚秘湾、翡翠孤峰和黑沙火山岸已转入正式主题，使用通用经营与存档入口。
 */
// 崖岛要塞 2026-10-03 搁置（见 0.9.0 实施计划 §9）；留在这里供场景预览与编辑器查看。
// 金峰镜湖 2026-10-10 起在 G0 灰模阶段（见 docs/design/specs/金峰镜湖-场景设计.md）。
export const DRAFT_THEMES: readonly ThemePack[] = [CLIFF_FORTRESS_THEME, GOLDEN_PEAK_LAKE_THEME]

/** 正式 + 草稿，按 id 去重——开发工具用这个列表，生产代码一律用 `themeRegistry`。 */
export function listThemesForTools(registered: readonly ThemePack[]): ThemePack[] {
  const byId = new Map(registered.map((theme) => [theme.id, theme]))
  for (const draft of DRAFT_THEMES) if (!byId.has(draft.id)) byId.set(draft.id, draft)
  return [...byId.values()]
}
