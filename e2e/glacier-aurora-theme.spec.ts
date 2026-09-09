import { expect, test, type Page } from '@playwright/test'

import {
  backToThemeSelection,
  continuePark,
  createPark,
  enterAsGuest,
  selectTheme,
} from './helpers/parkEntry'

/** Seeds only the profile's already-earned unlock for this acceptance test.
 * The 20,000-coin calculation itself is covered by themeUnlock tests; playing
 * an economy-length session in browser would make save isolation flaky. */
async function unlockGlacierForAcceptance(page: Page): Promise<void> {
  await page.evaluate(() => {
    const installationId = localStorage.getItem('theme-park:guest-installation-id')
    if (!installationId) throw new Error('游客安装标识尚未建立')
    const ownerScope = `guest:${installationId}`
    localStorage.setItem(
      `theme-park:player-profile:${encodeURIComponent(ownerScope)}`,
      JSON.stringify({
        version: 1,
        unlockedThemeIds: ['sydney', 'glacier-aurora'],
        badges: [],
        passportStamps: ['sydney'],
        lastPlayedThemeId: 'sydney',
        lastPlayedThemeIdUpdatedAt: '2026-09-08T00:00:00.000Z',
      }),
    )
  })
  await page.reload()
  await enterAsGuest(page)
}

test('冰川极光可保存、刷新恢复，并与悉尼档案隔离', async ({ page }) => {
  test.setTimeout(120_000)
  const threeWarnings: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'warning' && message.text().startsWith('THREE.')) {
      threeWarnings.push(message.text())
    }
  })
  await enterAsGuest(page)
  await unlockGlacierForAcceptance(page)

  await selectTheme(page, 'glacierAurora')
  await expect(page.locator('.theme-nav-item.is-locked', { hasText: '冰川极光乐园' })).toHaveCount(
    0,
  )

  await createPark(page, 'glacierAurora')
  await expect(page.getByLabel('冰海厚冰台与晚霞营地三维场景')).toBeVisible()
  await expect(page.getByText('🪙 500', { exact: true })).toBeVisible()
  await expect(page.getByText('欢迎来到冰川科考营', { exact: true })).toBeVisible()
  await page.screenshot({ path: 'output/glacier-aurora/opening-scene.png' })
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
  await backToThemeSelection(page)

  await createPark(page, 'sydney')
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await backToThemeSelection(page)

  await page.reload()
  await enterAsGuest(page)
  await continuePark(page, 'glacierAurora')
  await expect(page.getByText('欢迎来到冰川科考营', { exact: true })).toBeVisible()
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toHaveCount(0)
  await backToThemeSelection(page)

  // A second glacier archive starts independently and does not overwrite the first.
  await createPark(page, 'glacierAurora')
  await expect(page.getByText('🪙 500', { exact: true })).toBeVisible()
  await backToThemeSelection(page)
  await selectTheme(page, 'glacierAurora')
  await expect(page.locator('.archive-data-row')).toHaveCount(2)
  expect(threeWarnings).toEqual([])
})
