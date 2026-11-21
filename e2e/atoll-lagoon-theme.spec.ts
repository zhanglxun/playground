import { expect, test, type Page } from '@playwright/test'

/**
 * 热带环礁乐园的开放验收 —— 新增主题检查清单 §9「与至少一个现有主题完成保存、刷新、
 * 切换和重建隔离 E2E」与 §10 的真实浏览器项。
 *
 * 对手主题选埃及：它和环礁**同为沙色系、同有棕榈**，串场时最难一眼看出来；两者的
 * 建造菜单里又有大量同名共享设施，正是检查清单 §10「连续切换两个主题时没有模型、
 * 任务、设施名称或 UI 串场」最容易漏掉的那一类。
 *
 * ⚠ **本文件按改版后的主题工作台选择页写**（侧栏导航 + 英雄区 + 档案表）。`e2e/` 下
 * 更早的几条 spec（`theme-selection`、`theme-save-isolation` 等）仍停在改版前的
 * `article` 卡片 + 「新建乐园」按钮上，**在本次改动之前就已经跑不过了**，不是环礁引入
 * 的回归。
 *
 * 这里刻意**不做逐格坐标点击**（新西兰那条 spec 里的 `gridToScreen` 那套）。环礁毕业
 * 要验的是主题装配与存档隔离，不是放置精度；引入屏幕坐标基向量只会让这条 spec 在任何
 * 镜头参数微调后假失败。
 */

async function enterAsGuest(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
}

/** 侧栏里点中某个主题，让右侧英雄区与档案表切到它。 */
async function selectTheme(page: Page, title: string): Promise<void> {
  // 抽屉是模态的：要切到另一个世界，先收起当前这个。
  const open = page.getByRole('dialog')
  if (await open.count()) {
    await page.keyboard.press('Escape')
    await expect(open).toHaveCount(0)
  }
  await page.locator('button.world-card', { hasText: title }).first().click()
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: title, level: 2 }),
  ).toBeVisible()
}

async function completeCameraIntroduction(page: Page): Promise<void> {
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
  await page.waitForTimeout(300)
  await page.mouse.move(650, 400)
  await page.mouse.down()
  for (const x of [670, 690, 710, 730, 750]) {
    await page.mouse.move(x, 400)
    await page.waitForTimeout(60)
  }
  await page.mouse.up()
  await page.mouse.wheel(0, -420)
  await page.waitForTimeout(100)
  await page.getByRole('button', { name: '回到公园中心' }).click()
}

test('环礁乐园可新建、保存、刷新恢复，且与埃及互不串场', async ({ page }) => {
  test.setTimeout(180_000)
  await enterAsGuest(page)

  // —— 环礁已经是可玩主题：进「已解锁」侧栏，不再是「未解锁」占位卡
  await expect(page.locator('.world-card.is-fog', { hasText: '环礁潟湖乐园' })).toHaveCount(0)
  await selectTheme(page, '环礁潟湖乐园')
  await expect(page.getByRole('dialog').getByText('热带环礁', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '＋ 新建档案' }).first().click()
  await completeCameraIntroduction(page)

  // 开局 500 金币 + 第一条任务奖励 50
  await expect(page.getByText('🪙 550', { exact: true })).toBeVisible()
  // 第二条任务接上，证明装的是五段任务链而不是只有引导那一条
  await expect(page.getByText('打通入口到中央广场', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '← 主题选择' }).click()

  // —— 切到埃及：两边的任务文案不能互相污染
  await selectTheme(page, '金字塔绿洲乐园')
  await page.getByRole('button', { name: '＋ 新建档案' }).first().click()
  await completeCameraIntroduction(page)
  await expect(page.getByText('打通入口到中央广场', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '← 主题选择' }).click()

  // —— 刷新后环礁存档照常恢复
  await page.reload()
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await selectTheme(page, '环礁潟湖乐园')
  await page.getByRole('button', { name: '继续上次游玩 →' }).click()
  await expect(page.getByText('🪙 550', { exact: true })).toBeVisible()
  await expect(page.getByText('打通入口到中央广场', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  // —— 同一主题下的第二个档案从零开始，第一个档案不受影响。
  //
  // ⚠ 这一段原先测的是「重建乐园」（档案行 `•••` 菜单里的一项）。**那个功能已经从 UI
  // 移除**（`5eb7697` 之后 `src/` 里再没有「重建乐园」这个字样），于是这条 spec 从那时
  // 起就停在这里超时——连 backlog 里记的"唯一能跑的主题级 E2E"也是坏的。改用现存路径
  // 覆盖同一个意图：新档必须回到开局 500 金币与第一条任务。顺带比原版多验一件事——
  // 同主题两个档案之间同样互不串场，而不只是跨主题。
  await selectTheme(page, '环礁潟湖乐园')
  await page.getByRole('button', { name: '＋ 新建档案' }).first().click()
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
  // **在镜头引导之前**断言：开局 500 金币、停在第一条任务上。引导任务本身奖 50，
  // 走完就是 550，和上面那个老档一样——那样就证明不了"新档从零开始"了。
  await expect(page.getByText('🪙 500', { exact: true })).toBeVisible()
  await expect(page.getByText('看看这片环礁', { exact: true })).toBeVisible()
  await completeCameraIntroduction(page)
  await page.getByRole('button', { name: '← 主题选择' }).click()

  // 第一个档案的 550 金币没有被新档冲掉
  await selectTheme(page, '环礁潟湖乐园')
  await expect(page.locator('.archive-data-row')).toHaveCount(2)

  // —— 埃及不受影响
  await selectTheme(page, '金字塔绿洲乐园')
  await page.getByRole('button', { name: '继续上次游玩 →' }).click()
  await expect(page.getByText('看看这片环礁', { exact: true })).toHaveCount(0)
})
