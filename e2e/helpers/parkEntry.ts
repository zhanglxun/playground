import { expect, type Page } from '@playwright/test'

/**
 * 进入乐园的公共入口流程。
 *
 * ## 为什么需要这个文件
 *
 * 主题选择页在某次改版后从「`article` 主题卡片 + 「新建乐园」按钮」变成了「侧栏导航 +
 * 英雄区 + 档案表 + 「＋ 新建档案」」，**而 `e2e/` 下 19 条 spec 的开场白全都还停在旧
 * 版上**。2026-09-06 跑一次全量：27 条里 21 条失败，其中绝大多数就死在开场的那三行，
 * 根本没走到自己真正要验的东西。
 *
 * 把入口收敛到这里，下一次选择页改版只需要改这一个文件。
 *
 * ## 新旧对照（写在这里给后来人省考古时间）
 *
 * | 旧 | 新 |
 * |---|---|
 * | `getByRole('article', { name: 'X主题' })` | `.theme-nav-item` 侧栏项，按主题**标题**匹配 |
 * | 「新建乐园」 | 「＋ 新建档案」 |
 * | 「继续乐园」 | 「继续上次游玩 →」 |
 * | 「重建乐园」/「确认重建」 | **功能已从 UI 移除**（`5eb7697` 之后），没有替代品 |
 *
 * ⚠ 侧栏按**主题标题**匹配，不是城市名：卡片上写的是「海港小小乐园」而不是「悉尼」。
 */
export const THEME_TITLES = {
  sydney: '海港小小乐园',
  guangzhou: '珠江岭南乐园',
  paris: '塞纳河艺术乐园',
  egypt: '金字塔绿洲乐园',
  newZealand: '南北岛牧场乐园',
  atollLagoon: '环礁潟湖乐园',
  glacierAurora: '冰川极光乐园',
  redRockCanyon: '红岩峡谷乐园',
  jadePeak: '翡翠孤峰',
  coralCove: '珊瑚秘湾',
} as const

export type ThemeKey = keyof typeof THEME_TITLES

/** 打开首页并以游客身份进入主题选择页。已经是游客态时不会重复点击。 */
export async function enterAsGuest(page: Page): Promise<void> {
  await page.goto('/')
  const guest = page.getByRole('button', { name: '先以游客模式体验' })
  if (await guest.count()) await guest.click()
  await page.locator('.theme-nav-item').first().waitFor()
}

/** 在侧栏里选中某个主题，让右侧英雄区与档案表切过去。 */
export async function selectTheme(page: Page, theme: ThemeKey): Promise<void> {
  const title = THEME_TITLES[theme]
  await page.locator('.theme-nav-item', { hasText: title }).first().click()
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
}

/** 选中主题并新建一个档案，停在刚进入乐园的那一刻。 */
export async function createPark(page: Page, theme: ThemeKey): Promise<void> {
  await selectTheme(page, theme)
  await page.getByRole('button', { name: '＋ 新建档案' }).first().click()
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
}

/** 从游客态一路进到某个主题的新档案——大多数 spec 的开场白就是这一行。 */
export async function enterNewPark(page: Page, theme: ThemeKey = 'sydney'): Promise<void> {
  await enterAsGuest(page)
  await createPark(page, theme)
}

/**
 * 收起建造抽屉——**如果它还开着**。
 *
 * 建造预览改造之后，选中设施/装饰会自动收起抽屉，Esc 取消放置也不会把它再打开，
 * 所以旧 spec 里无条件点的「收起建造菜单」按钮多数时候根本不存在。
 */
export async function closeBuildMenu(page: Page): Promise<void> {
  const close = page.getByRole('button', { name: '收起建造菜单' })
  if (await close.isVisible()) await close.click()
}

/** 回到主题选择页。 */
export async function backToThemeSelection(page: Page): Promise<void> {
  await page.getByRole('button', { name: '← 主题选择' }).click()
  await page.locator('.theme-nav-item').first().waitFor()
}

/**
 * 打开左侧面板的「任务」页并返回任务列表面板。
 *
 * ⚠ 任务板**曾经是一个 `dialog`**（`getByRole('dialog', { name: '任务板' })`），后来被
 * 重构成教程卡片里的一个 tab：入口是 `role="tab"` 而不是 `button`，内容区是
 * `role="tabpanel"`、`aria-label="任务列表"`。三条任务相关的 spec 当时都停在旧结构上。
 */
export async function openTaskBoard(page: Page) {
  await page.getByRole('tab', { name: '📋 任务' }).click()
  const board = page.getByRole('tabpanel', { name: '任务列表' })
  await expect(board).toBeVisible()
  return board
}

/** 选中主题并继续它最近的一个档案。旧写法是「继续乐园」，已改名为「继续上次游玩 →」。 */
export async function continuePark(page: Page, theme: ThemeKey): Promise<void> {
  await selectTheme(page, theme)
  await page.getByRole('button', { name: '继续上次游玩 →' }).click()
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
}
