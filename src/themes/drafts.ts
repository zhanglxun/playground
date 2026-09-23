import type { ThemePack } from './types'
import { CLIFF_FORTRESS_THEME } from './cliffFortress/cliffFortressTheme'
import { JADE_PEAK_THEME } from './jadePeak/jadePeakTheme'

/**
 * 在建主题（草稿）——只被开发工具引用，不进 `themeRegistry`，不进 `THEME_CATALOG`。
 *
 * `themeRegistry` 同时驱动云同步与存档槽枚举；半成品主题一旦登记，每位用户都会
 * 开始同步该 id。草稿层让场景预览和编辑器能够调试内容，同时不把未毕业主题暴露给
 * 玩家、存档或同步流程。详情见新增主题检查清单 §1。
 *
 * 珊瑚秘湾已转入正式主题，使用通用经营与存档入口。
 */
// 崖岛要塞停止投入，完整存档在 `0.5.1` 分支；留在这里只为水体与崖壁着色器的参考价值。
export const DRAFT_THEMES: readonly ThemePack[] = [CLIFF_FORTRESS_THEME, JADE_PEAK_THEME]

/** 正式 + 草稿，按 id 去重——开发工具用这个列表，生产代码一律用 `themeRegistry`。 */
export function listThemesForTools(registered: readonly ThemePack[]): ThemePack[] {
  const byId = new Map(registered.map((theme) => [theme.id, theme]))
  for (const draft of DRAFT_THEMES) if (!byId.has(draft.id)) byId.set(draft.id, draft)
  return [...byId.values()]
}
