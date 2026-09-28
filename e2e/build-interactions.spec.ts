import { expect, test } from '@playwright/test'
import type { ThemeId } from '../src/themes/types'

for (const theme of [
  'sydney',
  'guangzhou',
  'paris',
  'egypt',
  'new-zealand',
  'atoll-lagoon',
  'glacier-aurora',
  'red-rock-canyon',
  'coral-cove',
  'jade-peak',
] as ThemeId[]) {
  test(`${theme}: real scene tools, keyboard, single placement, move cancel and selection`, async ({
    page,
  }) => {
    test.setTimeout(120000)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') console.log('browser error', message.text())
    })
    await page.goto('/')
    await page.getByRole('button', { name: '先以游客模式体验' }).waitFor()
    const point = await page.evaluate(async (id) => {
      const path = '/e2e/helpers/buildInteractionFixture.tsx'
      const { mountBuildInteractionFixture } = (await import(
        path
      )) as typeof import('./helpers/buildInteractionFixture')
      return mountBuildInteractionFixture(id)
    }, theme)
    await page.evaluate(() => window.buildFixture.game.startBuilding('bench'))
    await page.mouse.move(point.x, point.y)
    await expect(page.locator('.placement-panel')).toBeVisible()
    const before = await page.evaluate(() => {
      const s = window.buildFixture.state()
      return { anchor: s.anchor, coins: s.coins, count: s.facilities.length }
    })
    await page.locator('.placement-panel').getByRole('button', { name: '↶ 左转 90°' }).click()
    await expect.poll(() => page.evaluate(() => window.buildFixture.state().rotation)).toBe(270)
    const afterTool = await page.evaluate(() => {
      const s = window.buildFixture.state()
      return { coins: s.coins, count: s.facilities.length, hovered: s.hoveredCell }
    })
    expect(afterTool.coins).toBe(before.coins)
    expect(afterTool.count).toBe(before.count)
    await page.keyboard.press('r')
    await expect.poll(() => page.evaluate(() => window.buildFixture.state().rotation)).toBe(0)
    await page.keyboard.press('Shift+R')
    await expect.poll(() => page.evaluate(() => window.buildFixture.state().rotation)).toBe(270)
    await page.keyboard.press('r')
    await page.mouse.click(point.x, point.y)
    await expect(page.locator('.placement-panel')).toHaveCount(0)
    const built = await page.evaluate(() => {
      const s = window.buildFixture.state()
      return { id: s.selectedFacilityId, active: s.activeDefinitionId, count: s.facilities.length }
    })
    expect(built.count).toBe(before.count + 1)
    expect(built.id).toBeTruthy()
    expect(built.active).toBeNull()
    await expect(page.locator('.object-panel:not(.placement-panel)')).toBeVisible()
    await page
      .locator('.object-panel:not(.placement-panel)')
      .getByRole('button', { name: '↻ 右转 90°' })
      .click()
    await expect
      .poll(() =>
        page.evaluate(
          (id) => window.buildFixture.state().facilities.find((item) => item.id === id).rotation,
          built.id,
        ),
      )
      .toBe(90)
    await page
      .locator('.object-panel:not(.placement-panel)')
      .getByRole('button', { name: '移动', exact: true })
      .click()
    expect(
      await page.evaluate(
        (id) => window.buildFixture.scene.getObjectByName(`Facility ${id}`).visible,
        built.id,
      ),
    ).toBe(false)
    await page.keyboard.press('Escape')
    expect(
      await page.evaluate(
        (id) => window.buildFixture.scene.getObjectByName(`Facility ${id}`).visible,
        built.id,
      ),
    ).toBe(true)
    await page.screenshot({ path: `output/build-preview-evidence/theme-${theme}.png` })
    await page.evaluate(() => window.buildFixture.dispose())
    expect(errors).toEqual([])
  })
}
