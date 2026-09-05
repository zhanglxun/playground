import { expect, test } from '@playwright/test'

test('保存中又发生修改，退出 flush 等到最后状态提交', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const gamePath = '/src/game/Game.ts'
    const { Game } = await import(gamePath)
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const persisted: number[] = []
    let coins = 500
    let calls = 0
    const game = Object.create(Game.prototype)
    game.disposed = false
    game.savePromise = null
    game.saveAgainRequested = false
    game.persistCurrentGame = async () => {
      const snapshot = coins
      if (++calls === 1) await gate
      persisted.push(snapshot)
      return true
    }
    const automatic = game.saveGame()
    coins = 800
    let exitFinished = false
    const exit = game.flushSaveGame().then(() => {
      exitFinished = true
    })
    await Promise.resolve()
    const finishedBeforeCommit = exitFinished
    release()
    await Promise.all([automatic, exit])
    return { persisted, finishedBeforeCommit, exitFinished }
  })
  expect(result.finishedBeforeCommit).toBe(false)
  expect(result.exitFinished).toBe(true)
  expect(result.persisted).toEqual([500, 800])
})

test('真实 IndexedDB：请求成功后事务中止必须报告失败', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const repositoryPath = '/src/save/GameSaveRepository.ts'
    const fixturePath = '/src/save/SaveSyncTestFixture.ts'
    const { IndexedDbGameSaveRepository } = await import(repositoryPath)
    const { makeSaveForSyncTest } = await import(fixturePath)
    const repository = new IndexedDbGameSaveRepository({ databaseName: 'acceptance-request-abort' })
    const originalPut = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      const request = originalPut.apply(this, args)
      request.addEventListener('success', () => this.transaction.abort(), { once: true })
      return request
    }
    let rejected = false
    try {
      await repository.save('test', makeSaveForSyncTest(700))
    } catch {
      rejected = true
    } finally {
      IDBObjectStore.prototype.put = originalPut
    }
    return { rejected, persisted: await repository.load('test') }
  })
  expect(result).toEqual({ rejected: true, persisted: null })
})

test('真实 IndexedDB：正文和同步标记一起回滚，旧下载不能覆盖新本地保存', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const paths = {
      persistence: '/src/save/LocalSavePersistence.ts',
      slots: '/src/save/SaveSlotRepository.ts',
      slot: '/src/save/SaveSlot.ts',
      fixture: '/src/save/SaveSyncTestFixture.ts',
    }
    const { IndexedDbLocalSavePersistence } = await import(paths.persistence)
    const { IndexedDbSaveSlotRepository } = await import(paths.slots)
    const { createSaveSlot, getSaveSlotStorageKey } = await import(paths.slot)
    const { makeSaveForSyncTest } = await import(paths.fixture)
    const databaseName = 'acceptance-atomic-save'
    const persistence = new IndexedDbLocalSavePersistence({ databaseName })
    const slots = new IndexedDbSaveSlotRepository({ databaseName })
    const slot = createSaveSlot({
      ownerScope: 'user:acceptance',
      themeId: 'sydney',
      name: '事务验收',
    })
    await slots.save(slot)
    const storageKey = getSaveSlotStorageKey(slot.ownerScope, slot.id)
    const identity = { ownerScope: slot.ownerScope, slotId: slot.id, storageKey }
    await persistence.commitGameSave({ ...identity, save: makeSaveForSyncTest(500) })
    const before = await persistence.loadSnapshot(slot.ownerScope, slot.id, storageKey)

    const originalPut = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      const request = originalPut.apply(this, args)
      if (this.name === 'save-slots') {
        request.addEventListener('success', () => this.transaction.abort(), { once: true })
      }
      return request
    }
    let rejected = false
    try {
      await persistence.commitGameSave({ ...identity, save: makeSaveForSyncTest(600) })
    } catch {
      rejected = true
    } finally {
      IDBObjectStore.prototype.put = originalPut
    }
    const afterAbort = await persistence.loadSnapshot(slot.ownerScope, slot.id, storageKey)

    await persistence.commitGameSave({ ...identity, save: makeSaveForSyncTest(800) })
    const remote = {
      id: slot.id,
      userId: 'acceptance',
      themeId: 'sydney',
      slotName: slot.name,
      payload: makeSaveForSyncTest(300),
      payloadHash: 'test-hash',
      saveVersion: 6,
      summary: null,
      revision: 2,
      savedAt: slot.createdAt,
      deletedAt: null,
      createdAt: slot.createdAt,
      updatedAt: slot.updatedAt,
    }
    const applied = await persistence.applyRemoteContent({
      ...identity,
      expectedLocalRevision: before.slot.localRevision,
      remote,
      remoteContentHash: 'test-content-hash',
    })
    const afterDownload = await persistence.loadSnapshot(slot.ownerScope, slot.id, storageKey)
    return { rejected, before, afterAbort, applied, afterDownload }
  })
  expect(result.rejected).toBe(true)
  expect(result.afterAbort).toEqual(result.before)
  expect(result.applied).toBeNull()
  expect(result.afterDownload.save.resources.coins).toBe(800)
  expect(result.afterDownload.slot.dirty).toBe(true)
  expect(result.afterDownload.slot.localRevision).toBe(result.before.slot.localRevision + 1)
})
