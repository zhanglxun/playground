import { expect, test } from '@playwright/test'

test('completes the first playable park loop and restores its save', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await page
    .getByRole('article', { name: '悉尼主题' })
    .getByRole('button', { name: '新建乐园' })
    .click()
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()

  await page.mouse.move(700, 350)
  await page.mouse.down()
  await page.mouse.move(750, 350, { steps: 4 })
  await page.mouse.up()
  await page.mouse.wheel(0, -420)
  await page.getByRole('button', { name: '回到公园中心' }).click()
  await expect(page.getByText('第一座游乐设施', { exact: true })).toBeVisible()
  await expect(page.getByText('🪙 550', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
  const savedMissionIds = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const slots = await new Promise<Array<{ ownerScope: string; id: string; themeId: string }>>(
      (resolve, reject) => {
        const request = database.transaction('save-slots').objectStore('save-slots').getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      },
    )
    const slot = slots.find(({ themeId }) => themeId === 'sydney')
    if (!slot) throw new Error('找不到悉尼乐园槽位')
    const storageKey = `park-slot:${encodeURIComponent(slot.ownerScope)}:${slot.id}`
    return new Promise<string[]>((resolve, reject) => {
      const request = database.transaction('game-saves').objectStore('game-saves').get(storageKey)
      request.onsuccess = () => resolve(request.result.save.missions.completedMissionIds)
      request.onerror = () => reject(request.error)
    })
  })
  expect(savedMissionIds).toEqual(['tutorial-1'])
  await page.reload()
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await page.getByRole('button', { name: '继续乐园' }).click()
  await expect(page.getByText('第一座游乐设施', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('button', { name: /欢乐旋转木马/ }).click()
  await page.mouse.move(500, 400)
  await page.mouse.click(500, 400)
  await page.getByRole('button', { name: '取消' }).click()
  await page.getByRole('button', { name: /步行道路/ }).click()
  await page.mouse.move(370, 500)
  await page.mouse.down()
  await page.mouse.move(452, 422, { steps: 8 })
  await page.mouse.up()

  await expect(page.getByText('欢迎第一批游客', { exact: true })).toBeVisible()
  // Tutorial-time HUD intentionally hides stars until all tutorial missions
  // finish; coins remain the visible reward signal during this phase.
  await expect(page.getByText('🪙 530', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '4×' }).click()
  await expect(page.getByText('游客累了', { exact: true })).toBeVisible({
    timeout: 60_000,
  })
  await expect(page.getByRole('button', { name: /彩色长椅/ })).toBeEnabled()
  await expect(page.getByText(/位游客完成游玩/)).toBeVisible()
})
