import { expect, test } from '@playwright/test'
import { createPark, enterAsGuest } from './helpers/parkEntry'

test('formal carnival builders retain browser budgets and release uploaded textures', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/e2e/helpers/carnivalBrowserAudit.ts'
    const { auditCarnivalBrowserResources } = (await import(
      path
    )) as typeof import('./helpers/carnivalBrowserAudit')
    return auditCarnivalBrowserResources(true)
  })
  expect(result.failures).toEqual([])
  // The ninth formal facility is the existing parade-base asset (budget 24 calls / 4,500 triangles).
  expect(result.mainCalls).toBeLessThanOrEqual(145 + 24)
  expect(result.triangles).toBeLessThanOrEqual(35000 + 4500)
  expect(result.textureUploads).toBeGreaterThan(20)
})

for (const [themeKey, themeId] of [
  ['sydney', 'sydney'],
  ['atollLagoon', 'atoll-lagoon'],
] as const) {
  test(`${themeId}: build-menu shop places in the actual park and survives reload`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize({ width: 1440, height: 900 })
    await enterAsGuest(page)
    if (themeKey !== 'sydney') {
      await page.evaluate((id) => {
        const owner = `guest:${localStorage.getItem('theme-park:guest-installation-id')}`
        localStorage.setItem(
          `theme-park:player-profile:${encodeURIComponent(owner)}`,
          JSON.stringify({
            version: 1,
            unlockedThemeIds: ['sydney', id],
            badges: [],
            passportStamps: ['sydney'],
            lastPlayedThemeId: id,
            lastPlayedThemeIdUpdatedAt: '2026-09-08T00:00:00.000Z',
          }),
        )
      }, themeId)
      await page.reload()
      await enterAsGuest(page)
    }
    await createPark(page, themeKey)
    await page.getByRole('button', { name: '🔨 建造' }).click()
    for (const id of [
      'popcorn-cart',
      'balloon-cart',
      'candy-kiosk',
      'ticket-kiosk',
      'circus-tent',
      'game-street',
      'entrance-gate',
      'celebration-plaza',
    ]) {
      await expect(page.locator(`[data-facility-id="carnival-${id}"]`)).toBeEnabled()
    }
    await page.locator('[data-facility-id="carnival-popcorn-cart"]').click()
    let placed = false
    for (const [x, y] of [
      [720, 400],
      [800, 450],
      [650, 400],
      [850, 350],
    ]) {
      await page.mouse.move(x!, y!)
      if (await page.locator('.placement-status.valid').count()) {
        await page.mouse.click(x!, y!)
        placed = true
        break
      }
    }
    expect(placed).toBe(true)
    await page.getByRole('button', { name: '取消', exact: true }).click()
    await page.getByRole('button', { name: '保存游戏' }).click()
    await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
    const saved = await page.evaluate(async (id) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('sydney-junior-park-manager')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        return await new Promise<{ version: number; rotation: number }>((resolve, reject) => {
          const request = db.transaction('game-saves').objectStore('game-saves').getAll()
          request.onsuccess = () => {
            const save = request.result
              .map((item) => item.save)
              .find(
                (item) =>
                  item.themeId === id &&
                  item.facilities.some(
                    (facility: { definitionId: string }) =>
                      facility.definitionId === 'carnival-popcorn-cart',
                  ),
              )
            if (!save) return reject(new Error('建造结果未进入实际存档'))
            resolve({
              version: save.version,
              rotation: save.facilities.find(
                (item: { definitionId: string }) => item.definitionId === 'carnival-popcorn-cart',
              ).rotation,
            })
          }
          request.onerror = () => reject(request.error)
        })
      } finally {
        db.close()
      }
    }, themeId)
    expect(saved.version).toBe(6)
    await page.screenshot({ path: `output/carnival/installed-${themeId}.png` })
    await page.reload()
    await enterAsGuest(page)
    await page.getByRole('button', { name: '继续上次游玩 →' }).click()
    await page.getByRole('button', { name: '🔨 建造' }).click()
    await expect(page.locator('[data-facility-id="carnival-popcorn-cart"]')).toBeEnabled()
    const restored = await page.evaluate(async () => {
      const path = '/src/store/gameStore.ts'
      const { useGameStore } = (await import(path)) as typeof import('../src/store/gameStore')
      return useGameStore
        .getState()
        .facilities.filter((facility) => facility.definitionId === 'carnival-popcorn-cart')
    })
    expect(restored).toHaveLength(1)
    expect(restored[0]!.rotation).toBe(saved.rotation)
    expect(errors).toEqual([])
  })
}
