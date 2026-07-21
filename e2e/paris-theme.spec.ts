import { expect, test } from '@playwright/test'

test('巴黎主题展示正式场景、装饰筛选并恢复 V4 独立存档', async ({ page }) => {
  test.setTimeout(75_000)
  await page.goto('/')
  const parisCard = page.getByRole('article', { name: '巴黎主题' })
  await expect(parisCard.getByRole('heading', { name: '塞纳河艺术乐园' })).toBeVisible()
  const newPark = parisCard.getByRole('button', { name: '新建乐园' })
  const continuePark = parisCard.getByRole('button', { name: '继续乐园' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  await expect(page.getByText('第一眼卢浮宫', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '🔨 建造' })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '艺术花园' }).click()
  await expect(page.getByRole('button', { name: /画家画架/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /艺术喷泉/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /绿色旧书箱/ })).toBeHidden()
  await page.getByRole('button', { name: /画家画架/ }).click()
  await expect(page.getByRole('button', { name: '🔨 建造' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '保存游戏' }).click()

  const saved = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return new Promise<{ version: number; themeId: string; decorationCount: number }>(
      (resolve, reject) => {
        const request = database
          .transaction('game-saves')
          .objectStore('game-saves')
          .get('park:paris:autosave')
        request.onsuccess = () =>
          resolve({
            version: request.result.save.version,
            themeId: request.result.save.themeId,
            decorationCount: request.result.save.decorations.length,
          })
        request.onerror = () => reject(request.error)
      },
    )
  })
  expect(saved).toMatchObject({ version: 4, themeId: 'paris', decorationCount: 2 })
})
