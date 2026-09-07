import type { ThemePack } from './types'
import { GLACIER_AURORA_THEME } from './glacierAurora/glacierAuroraTheme'

/**
 * 在建主题（草稿）——**只被开发工具引用**，不进 `themeRegistry`，不进 `THEME_CATALOG`。
 *
 * 为什么要这么一层：`themeRegistry` 不只被工具读，它还驱动云同步与存档槽枚举——
 *
 * ```ts
 * // App.tsx
 * syncService.syncAll(ownerScope, userId, themeRegistry.list().map(({ id }) => id))
 * migrateLegacySaveSlots({ themes: themeRegistry.list(), … })
 * ```
 *
 * 半成品主题一旦进注册表，每个用户的云同步都会开始带上它的 id。而
 * [新增主题检查清单](../../docs/planning/新增主题检查清单.md) §1 也要求"设计样例未加入
 * `themeRegistry` 和玩家默认解锁列表"。
 *
 * 但工具（`theme-scene-preview.html`、场景编辑器）恰恰需要看得见在建主题，否则新主题
 * 只能靠瞎写坐标。草稿注册表让两边都成立：
 *
 * | | 草稿主题 | 正式主题 |
 * | --- | --- | --- |
 * | `themeRegistry` / 云同步 / 存档槽 | ✗ | ✓ |
 * | `THEME_CATALOG`（玩家选择页） | ✗ | ✓ |
 * | 场景编辑器 / 预览页 | ✓ | ✓ |
 * | `validateThemePack` | ✓（自己的单测里显式跑） | ✓（注册时跑） |
 *
 * 主题内容包齐备后，把它从这里移进 `themes/index.ts` 的 `themeRegistry` 即可"毕业"。
 *
 * 见 docs/planning/milestones/M12-环岛礁湖乐园场景规划.md §13 D-5。
 *
 * **当前为空**：「红岩峡谷乐园」已于 2026-09-06 毕业进 `themeRegistry`（它是台地地形
 * 系统的第一个用户），上一位「热带环礁乐园」于 2026-09-03 毕业。这一层刻意留着——
 * 它是下一个在建主题（冰川极光）的落脚点，删了下次还得重建，而且
 * `listThemesForTools()` 的调用点（预览页、场景编辑器、若干跨主题测试）都还在用它。
 */
export const DRAFT_THEMES: readonly ThemePack[] = [GLACIER_AURORA_THEME]

/** 正式 + 草稿，按 id 去重——开发工具用这个列表，生产代码一律用 `themeRegistry`。 */
export function listThemesForTools(registered: readonly ThemePack[]): ThemePack[] {
  const byId = new Map(registered.map((theme) => [theme.id, theme]))
  for (const draft of DRAFT_THEMES) if (!byId.has(draft.id)) byId.set(draft.id, draft)
  return [...byId.values()]
}
