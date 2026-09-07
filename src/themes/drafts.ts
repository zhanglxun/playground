import type { ThemePack } from './types'

/**
 * 草稿主题用于“场景编辑器 / 预览页”的开发可见性。
 *
 * 这些主题不会进 `themeRegistry`，也不在 `THEME_CATALOG` 的正式解锁列表里；
 * 但会和正式注册表的并集一起暴露给工具链，支持在建内容可视化。
 */
export const DRAFT_THEMES: readonly ThemePack[] = []

/** 正式 + 草稿，按 id 去重——开发工具用这个列表，生产代码一律用 `themeRegistry`。 */
export function listThemesForTools(registered: readonly ThemePack[]): ThemePack[] {
  const byId = new Map(registered.map((theme) => [theme.id, theme]))
  for (const draft of DRAFT_THEMES) if (!byId.has(draft.id)) byId.set(draft.id, draft)
  return [...byId.values()]
}
