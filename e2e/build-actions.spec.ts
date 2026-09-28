import { expect, test } from '@playwright/test'
import { enterNewPark } from './helpers/parkEntry'

test('scene tools preserve hover; illegal rotation is atomic; decorations support single, continuous and cancelled moves', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).waitFor()
  const point = await page.evaluate(async () => {
    const path = '/e2e/helpers/buildInteractionFixture.tsx'
    const { mountBuildInteractionFixture } = (await import(
      path
    )) as typeof import('./helpers/buildInteractionFixture')
    return mountBuildInteractionFixture('sydney')
  })
  await page.evaluate(() => window.buildFixture.game.startBuilding('bench'))
  await page.mouse.move(point.x, point.y)
  const hovered = await page.evaluate(() => window.buildFixture.state().hoveredCell)
  await page.locator('.placement-panel').getByRole('button', { name: '↶ 左转 90°' }).click()
  expect(await page.evaluate(() => window.buildFixture.state().hoveredCell)).toEqual(hovered)
  await page.keyboard.press('r')
  await page.mouse.click(point.x, point.y)
  expect(await page.evaluate(() => window.buildFixture.cameraEnabled())).toBe(true)
  const protectedState = await page.evaluate(() => {
    const f = window.buildFixture,
      state = f.state()
    const item = state.facilities.find((item) => item.id === state.selectedFacilityId)
    f.occupancy.occupy(
      'rotation-blocker',
      [{ x: item.gridPosition.x, y: item.gridPosition.y + 1 }],
      'road',
    )
    f.game.rotateFacility(item.id, 1)
    return {
      item,
      after: f.state().facilities.find((next) => next.id === item.id),
      coins: state.coins,
      afterCoins: f.state().coins,
    }
  })
  expect(protectedState.after).toEqual(protectedState.item)
  expect(protectedState.afterCoins).toBe(protectedState.coins)
  await page.evaluate(() => window.buildFixture.occupancy.release('rotation-blocker'))
  await page.evaluate(() => {
    const f = window.buildFixture,
      id = f.state().selectedFacilityId!
    for (const status of ['repairing', 'running'] as const) {
      f.setFacilityRuntime(id, status, status === 'running')
      f.game.rotateFacility(id, 1)
      f.game.startMovingFacility(id)
      if (
        f.state().activeDefinitionId ||
        f.state().facilities.find((item) => item.id === id)!.rotation !== 0
      )
        throw new Error('operating/repairing edit restriction failed')
    }
    f.setFacilityRuntime(id, 'closed', false)
  })
  const carouselPoint = await page.evaluate(() => {
    const f = window.buildFixture
    f.game.startBuilding('carousel')
    return f.pointFor('carousel')
  })
  await page.mouse.click(carouselPoint.x, carouselPoint.y)
  const carouselId = await page.evaluate(() => window.buildFixture.state().selectedFacilityId!)
  await page.evaluate((id) => {
    const f = window.buildFixture
    f.restoreSkin(id, 'jungle-carousel')
    f.game.startMovingFacility(id)
  }, carouselId)
  await page.mouse.move(carouselPoint.x + 1, carouselPoint.y + 1)
  expect(
    await page.evaluate(
      () =>
        window.buildFixture.scene.getObjectByName('Facility build-preview')?.userData
          .facilitySkinId,
    ),
  ).toBe('jungle-carousel')
  await page.keyboard.press('Escape')
  expect(
    await page.evaluate(
      (id) => window.buildFixture.scene.getObjectByName(`Facility ${id}`)?.userData.facilitySkinId,
      carouselId,
    ),
  ).toBe('jungle-carousel')

  // The source can start receiving visitors between starting and confirming a move.
  await page.evaluate((id) => window.buildFixture.game.startMovingFacility(id), carouselId)
  await page.mouse.move(carouselPoint.x + 1, carouselPoint.y + 1)
  await page.evaluate(
    (id) => window.buildFixture.setFacilityRuntime(id, 'running', true),
    carouselId,
  )
  await page.mouse.click(carouselPoint.x + 1, carouselPoint.y + 1)
  expect(await page.evaluate(() => window.buildFixture.state().activeDefinitionId)).toBeNull()
  expect(
    await page.evaluate(
      (id) => window.buildFixture.scene.getObjectByName(`Facility ${id}`)?.visible,
      carouselId,
    ),
  ).toBe(true)
  expect(await page.evaluate(() => window.buildFixture.cameraEnabled())).toBe(true)
  await page.evaluate(
    (id) => window.buildFixture.setFacilityRuntime(id, 'closed', false),
    carouselId,
  )

  const decorationPoint = await page.evaluate(() => {
    const fixture = window.buildFixture
    fixture.game.startBuildingDecoration('shell-bench')
    return fixture.pointForDecoration('shell-bench')
  })
  await expect(page.locator('.placement-panel input')).not.toBeChecked()
  await page.mouse.move(decorationPoint.x, decorationPoint.y)
  await page.keyboard.press('Shift+R')
  expect(await page.evaluate(() => window.buildFixture.state().decorationRotation)).toBe(270)
  await page.keyboard.press('r')
  const count = await page.evaluate(() => window.buildFixture.state().decorations.length)
  await page.mouse.click(decorationPoint.x, decorationPoint.y)
  await expect(page.locator('.placement-panel')).toHaveCount(0)
  const id = await page.evaluate(() => window.buildFixture.state().selectedDecorationId)
  expect(id).toBeTruthy()
  await page
    .locator('.object-panel:not(.placement-panel)')
    .getByRole('button', { name: '移动', exact: true })
    .click()
  await expect(page.locator('.placement-panel')).toContainText('正在移动')
  await expect(page.locator('.placement-panel input')).toHaveCount(0)
  expect(
    await page.evaluate(
      (id) => window.buildFixture.scene.getObjectByName(`Decoration ${id}`).visible,
      id,
    ),
  ).toBe(false)
  await page.keyboard.press('Escape')
  expect(
    await page.evaluate(
      (id) => window.buildFixture.scene.getObjectByName(`Decoration ${id}`).visible,
      id,
    ),
  ).toBe(true)
  expect(await page.evaluate(() => window.buildFixture.cameraEnabled())).toBe(true)
  expect(await page.evaluate(() => window.buildFixture.state().actionMessage)).toBeNull()
  await page.evaluate(() => window.buildFixture.game.startBuildingDecoration('shell-bench'))
  await page.locator('.placement-panel input').check()
  for (let i = 0; i < 2; i++) {
    const next = await page.evaluate(() => window.buildFixture.pointForDecoration('shell-bench'))
    await page.mouse.click(next.x, next.y)
    await expect(page.locator('.placement-panel')).toBeVisible()
    await expect(page.locator('.placement-panel')).toContainText('待建造')
    await expect(page.locator('.placement-panel input')).toBeChecked()
  }
  expect(await page.evaluate(() => window.buildFixture.state().decorations.length)).toBe(count + 3)
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    window.buildFixture.game.setContinuousBuilding(false)
    window.buildFixture.game.startBuildingRoad()
  })
  const initialRoadCount = await page.evaluate(() => window.buildFixture.state().roadCellCount)
  for (let i = 0; i < 2; i++) {
    const roadPoint = await page.evaluate(() => window.buildFixture.pointFor('carousel'))
    await page.mouse.move(roadPoint.x, roadPoint.y)
    await page.mouse.down()
    await page.mouse.move(roadPoint.x + 14, roadPoint.y + 8, { steps: 3 })
    await page.mouse.up()
    expect(await page.evaluate(() => window.buildFixture.state().roadModeActive)).toBe(true)
  }
  expect(await page.evaluate(() => window.buildFixture.state().roadCellCount)).toBeGreaterThan(
    initialRoadCount,
  )
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => window.buildFixture.cameraEnabled())).toBe(true)
  await page.evaluate(() => window.buildFixture.dispose())
})

test('App build drawer hands off to scene tools and exposes selected object after a single build', async ({
  page,
}) => {
  await enterNewPark(page, 'sydney')
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.locator('[data-facility-id="carnival-popcorn-cart"]').click()
  await expect(page.locator('.build-drawer')).not.toHaveClass(/open/)
  await expect(page.locator('.placement-panel')).toBeVisible()
  await expect(page.locator('.placement-toolbar, .selection-toolbar')).toHaveCount(0)
  await expect(
    page.locator('.placement-panel').getByRole('button', { name: '移动', exact: true }),
  ).toHaveCount(0)
  await expect(
    page.locator('.placement-panel').getByRole('button', { name: /拆除|维修|跟随/ }),
  ).toHaveCount(0)
  let placed = false
  for (const [x, y] of [
    [720, 400],
    [800, 450],
    [650, 400],
    [850, 350],
    [600, 350],
  ]) {
    await page.mouse.move(x!, y!)
    if ((await page.locator('.placement-panel').textContent())?.includes('位置合法')) {
      await page.screenshot({ path: 'output/build-preview-evidence/app-placement.png' })
      await page.mouse.click(x!, y!)
      placed = true
      break
    }
  }
  expect(placed).toBe(true)
  await expect(page.locator('.placement-panel')).toHaveCount(0)
  await expect(page.locator('.object-panel:not(.placement-panel)')).toBeVisible()
  await expect(page.getByRole('complementary', { name: '设施信息' })).toBeVisible()
  const left = await page
    .locator('.rotation-actions')
    .getByRole('button', { name: '↶ 左转 90°' })
    .boundingBox()
  const right = await page
    .locator('.rotation-actions')
    .getByRole('button', { name: '↻ 右转 90°' })
    .boundingBox()
  expect(left!.y).toBe(right!.y)
  await page.screenshot({ path: 'output/build-preview-evidence/app-single-build.png' })
})

test('waterfront placement exposes the specific failure in the right card without scene labels or duplicate tools', async ({
  page,
}) => {
  test.setTimeout(120000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).waitFor()
  const point = await page.evaluate(async () => {
    const path = '/e2e/helpers/buildInteractionFixture.tsx'
    const { mountBuildInteractionFixture } = (await import(
      path
    )) as typeof import('./helpers/buildInteractionFixture')
    await mountBuildInteractionFixture('jade-peak')
    const f = window.buildFixture
    f.game.startBuilding('jet-ski')
    return f.pointForInvalid('jet-ski', 'needs-waterfront')
  })
  await page.mouse.move(point.x, point.y)
  await expect(page.locator('.placement-panel')).toContainText(
    '水上设施要贴着海岸建，码头外要有开阔水面',
  )
  await expect(page.locator('.placement-panel')).not.toContainText('位置非法')
  const before = await page.evaluate(() => {
    const f = window.buildFixture
    const preview = f.scene.getObjectByName('Facility Build Preview')!
    let sprites = 0
    preview.traverse((object) => {
      if (object.type === 'Sprite') sprites++
    })
    return {
      anchor: f.state().anchor,
      coins: f.state().coins,
      count: f.state().facilities.length,
      sprites,
    }
  })
  expect(before.sprites).toBe(0)
  await expect(page.locator('.placement-toolbar, .selection-toolbar')).toHaveCount(0)
  await page.screenshot({ path: 'output/build-preview-evidence/app-waterfront-reason.png' })
  await page.locator('.placement-panel').getByRole('button', { name: '↻ 右转 90°' }).click()
  expect(await page.evaluate(() => window.buildFixture.state().rotation)).toBe(90)
  expect(await page.evaluate(() => window.buildFixture.state().coins)).toBe(before.coins)
  expect(await page.evaluate(() => window.buildFixture.state().facilities.length)).toBe(
    before.count,
  )
  await page.locator('.placement-panel').getByRole('button', { name: '取消 Esc' }).click()
  await expect(page.locator('.placement-panel')).toHaveCount(0)
  expect(await page.evaluate(() => window.buildFixture.cameraEnabled())).toBe(true)
  await page.evaluate(() => window.buildFixture.dispose())
})
