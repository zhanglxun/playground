import { describe, expect, it, vi } from 'vitest'

import type { CloudSaveRecord, CloudSaveSummary, CloudSaveWrite } from './CloudGameSaveGateway'
import { MemoryGameSaveRepository } from './GameSaveRepository'
import { hashGameSave } from './GameSaveHash'
import { MemoryRecoveryCandidateRepository } from './RecoveryCandidateRepository'
import { createSaveSlot, getSaveSlotStorageKey, renameSaveSlot } from './SaveSlot'
import { MemorySaveSlotRepository } from './SaveSlotRepository'
import { SaveSyncService, type CloudGameSavePort } from './SaveSyncService'
import { makeSaveForSyncTest } from './SaveSyncTestFixture'

// 「只存本机」的名单此刻是空的（珊瑚群岛已毕业）：用一个虚构的在建主题守住这套机制。
vi.mock('./localOnlyThemes', () => ({
  skipsCloudSync: (themeId: string) => themeId === 'in-development-theme',
}))

const USER_ID = 'd6429bb1-d0ca-4d75-b0af-f1a6c3b2163d'
const OWNER_SCOPE = `user:${USER_ID}`

describe('SaveSyncService', () => {
  it('keeps a local-only (in-development) theme park off the cloud entirely', async () => {
    const fixture = await createFixture()
    const slot = createSaveSlot({
      ownerScope: OWNER_SCOPE,
      themeId: 'in-development-theme',
      name: '在建主题乐园',
      id: 'local-only-slot',
    })
    await fixture.slots.save(slot)
    await fixture.saves.save(getSaveSlotStorageKey(OWNER_SCOPE, slot.id), makeSaveForSyncTest())
    let listed = 0
    const list = fixture.cloud.list.bind(fixture.cloud)
    fixture.cloud.list = async (themeId) => {
      listed++
      return list(themeId)
    }

    const result = await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, slot.id)
    await fixture.service.refreshThemeMetadata(OWNER_SCOPE, USER_ID, 'in-development-theme')
    await fixture.service.syncAll(OWNER_SCOPE, USER_ID, ['in-development-theme'])

    expect(result.status).toBe('skipped')
    expect(fixture.cloud.rows.has(slot.id)).toBe(false)
    expect(listed).toBe(0)
    // 本机存档原样保留，仍等着同步——毕业后从名单里移除即可正常上云。
    expect(await fixture.slots.get(OWNER_SCOPE, slot.id)).toMatchObject({ dirty: true })
    expect(await fixture.saves.load(getSaveSlotStorageKey(OWNER_SCOPE, slot.id))).not.toBeNull()
  })

  it('书架刷新：所有主题只列一次云端，每个主题各自完成，结果与逐个刷新一致', async () => {
    const fixture = await createFixture()
    const paris = createSaveSlot({ ownerScope: OWNER_SCOPE, themeId: 'paris', name: '云端' })
    const row = (id: string, themeId: string): CloudSaveRecord => {
      const save = { ...makeSaveForSyncTest(), themeId }
      return { ...makeRemoteRecord(id, save, null), themeId, deletedAt: null }
    }
    fixture.cloud.rows.set('remote-sydney', row('remote-sydney', 'sydney'))
    fixture.cloud.rows.set(paris.id, row(paris.id, 'paris'))
    const requests: string[][] = []
    const cloud: CloudGameSavePort = fixture.cloud
    cloud.listThemes = async (themeIds) => {
      requests.push([...themeIds])
      return [...fixture.cloud.rows.values()]
    }

    const refreshes = fixture.service.refreshThemesMetadata(OWNER_SCOPE, USER_ID, [
      'sydney',
      'paris',
      'egypt',
    ])
    expect([...refreshes.keys()]).toEqual(['sydney', 'paris', 'egypt'])
    await Promise.all(refreshes.values())

    expect(requests).toEqual([['sydney', 'paris', 'egypt']])
    expect(await fixture.slots.get(OWNER_SCOPE, 'remote-sydney')).toMatchObject({
      themeId: 'sydney',
    })
    expect(await fixture.slots.get(OWNER_SCOPE, paris.id)).toMatchObject({ themeId: 'paris' })
    // 本机还没上传的那座不受影响。
    expect(await fixture.slots.get(OWNER_SCOPE, fixture.slot.id)).toMatchObject({ dirty: true })
  })

  it('uploads a new local park and records the cloud revision', async () => {
    const fixture = await createFixture()
    const result = await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    expect(result.status).toBe('synced')
    expect(await fixture.slots.get(OWNER_SCOPE, fixture.slot.id)).toMatchObject({
      dirty: false,
      cloudRevision: 1,
      syncState: 'synced',
    })
    expect(fixture.cloud.rows.get(fixture.slot.id)?.payload?.resources.coins).toBe(500)
  })

  it('does not overwrite a remote park changed by another device', async () => {
    const fixture = await createFixture()
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    const localSave = makeSaveForSyncTest(700, '2026-07-22T01:00:00.000Z')
    await fixture.saves.save(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id), localSave)
    const syncedSlot = await fixture.slots.get(OWNER_SCOPE, fixture.slot.id)
    await fixture.slots.save({ ...syncedSlot!, dirty: true, syncState: 'syncing' })

    const remoteSave = makeSaveForSyncTest(900, '2026-07-22T02:00:00.000Z')
    const remote = fixture.cloud.rows.get(fixture.slot.id)!
    fixture.cloud.rows.set(fixture.slot.id, {
      ...remote,
      payload: remoteSave,
      payloadHash: await hashGameSave(remoteSave),
      revision: 2,
    })

    const result = await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    expect(result.status).toBe('conflict')
    expect(
      (await fixture.saves.load(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id)))?.resources
        .coins,
    ).toBe(700)
    expect(fixture.cloud.rows.get(fixture.slot.id)?.payload?.resources.coins).toBe(900)
  })

  it('allows an intentional demolition when the cloud revision still matches', async () => {
    const fixture = await createFixture()
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)

    const remoteSave = makeSaveForSyncTest(900)
    remoteSave.facilities = [
      { id: 'cloud-build-1' },
      { id: 'cloud-build-2' },
    ] as typeof remoteSave.facilities
    const remote = fixture.cloud.rows.get(fixture.slot.id)!
    fixture.cloud.rows.set(fixture.slot.id, {
      ...remote,
      payload: remoteSave,
      payloadHash: await hashGameSave(remoteSave),
      // This models the unsafe state observed in production: a device keeps
      // the current revision but its local copy has fewer constructed assets.
      revision: 1,
    })
    await fixture.slots.update(OWNER_SCOPE, fixture.slot.id, (slot) => ({
      ...slot,
      dirty: true,
      localRevision: slot.localRevision + 1,
      syncState: 'syncing',
    }))

    const result = await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)

    expect(result.status).toBe('synced')
    expect(fixture.cloud.fullUpdateWrites).toHaveLength(1)
    expect(fixture.cloud.rows.get(fixture.slot.id)?.payload?.facilities).toHaveLength(0)
  })

  it('downloads the remote branch when dirty is stale but local gameplay content did not change', async () => {
    const fixture = await createFixture()
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    await fixture.slots.update(OWNER_SCOPE, fixture.slot.id, (slot) => ({
      ...slot,
      dirty: true,
      localRevision: slot.localRevision + 1,
      syncState: 'syncing',
    }))
    const remoteSave = makeSaveForSyncTest(900, '2026-07-22T02:00:00.000Z')
    fixture.cloud.rows.set(fixture.slot.id, {
      ...fixture.cloud.rows.get(fixture.slot.id)!,
      payload: remoteSave,
      payloadHash: await hashGameSave(remoteSave),
      revision: 2,
    })

    const result = await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)

    expect(result.status).toBe('synced')
    expect(
      (await fixture.saves.load(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id)))?.resources
        .coins,
    ).toBe(900)
  })

  it('heals timestamp-only resaves without reporting a conflict', async () => {
    const fixture = await createFixture()
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    const localResave = makeSaveForSyncTest(500, '2026-07-22T01:00:00.000Z')
    await fixture.saves.save(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id), localResave)
    await fixture.slots.update(OWNER_SCOPE, fixture.slot.id, (slot) => ({
      ...slot,
      dirty: true,
      localRevision: slot.localRevision + 1,
      syncState: 'syncing',
    }))
    const remoteResave = makeSaveForSyncTest(500, '2026-07-22T02:00:00.000Z')
    fixture.cloud.rows.set(fixture.slot.id, {
      ...fixture.cloud.rows.get(fixture.slot.id)!,
      payload: remoteResave,
      payloadHash: await hashGameSave(remoteResave),
      revision: 2,
    })

    const result = await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)

    expect(result.status).toBe('synced')
    expect(await fixture.slots.get(OWNER_SCOPE, fixture.slot.id)).toMatchObject({
      dirty: false,
      cloudRevision: 2,
      syncState: 'synced',
    })
  })

  it('uploads a local rename instead of discarding it when the payload is unchanged', async () => {
    const fixture = await createFixture()
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    await fixture.slots.update(OWNER_SCOPE, fixture.slot.id, (slot) =>
      renameSaveSlot(slot, '改名后的乐园', '2026-07-22T01:00:00.000Z'),
    )

    const result = await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)

    expect(result.status).toBe('synced')
    expect(fixture.cloud.rows.get(fixture.slot.id)?.slotName).toBe('改名后的乐园')
    expect(fixture.cloud.renameWrites).toEqual([
      { slotId: fixture.slot.id, name: '改名后的乐园', baseRevision: 1 },
    ])
    expect(fixture.cloud.fullUpdateWrites).toEqual([])
    expect(await fixture.slots.get(OWNER_SCOPE, fixture.slot.id)).toMatchObject({
      name: '改名后的乐园',
      cloudSlotName: '改名后的乐园',
      dirty: false,
    })
  })

  it('downloads a cloud-only park without changing its UUID', async () => {
    const saves = new MemoryGameSaveRepository()
    const slots = new MemorySaveSlotRepository()
    const cloud = new FakeCloudGateway()
    const remoteSave = makeSaveForSyncTest(880)
    cloud.rows.set(
      'remote-slot',
      makeRemoteRecord('remote-slot', remoteSave, await hashGameSave(remoteSave)),
    )
    const service = new SaveSyncService(
      saves,
      slots,
      cloud,
      new MemoryRecoveryCandidateRepository(),
    )

    await service.syncAll(OWNER_SCOPE, USER_ID, ['sydney'])

    const downloaded = await slots.get(OWNER_SCOPE, 'remote-slot')
    expect(downloaded).toMatchObject({ id: 'remote-slot', dirty: false, cloudRevision: 1 })
    expect(
      (await saves.load(getSaveSlotStorageKey(OWNER_SCOPE, 'remote-slot')))?.resources.coins,
    ).toBe(880)
  })

  it('downloadNewRemoteSlots pulls a cross-device park on its own, without touching existing local slots', async () => {
    const fixture = await createFixture()
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id) // existing local slot, already synced

    const remoteSave = makeSaveForSyncTest(400)
    fixture.cloud.rows.set(
      'other-device-slot',
      makeRemoteRecord('other-device-slot', remoteSave, await hashGameSave(remoteSave)),
    )

    await fixture.service.downloadNewRemoteSlots(OWNER_SCOPE, 'sydney')

    const downloaded = await fixture.slots.get(OWNER_SCOPE, 'other-device-slot')
    expect(downloaded).toMatchObject({ dirty: false, cloudRevision: 1 })
    expect(
      (await fixture.saves.load(getSaveSlotStorageKey(OWNER_SCOPE, 'other-device-slot')))?.resources
        .coins,
    ).toBe(400)
    // The pre-existing slot is untouched — this call only downloads, it
    // doesn't also re-sync everything already local (that's syncAll's job).
    expect(await fixture.slots.get(OWNER_SCOPE, fixture.slot.id)).toMatchObject({
      cloudRevision: 1,
    })
  })

  it('never runs two syncSlot calls for the same slot concurrently', async () => {
    const fixture = await createFixture()
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id) // baseline: revision 1

    // Simulate the 3-minute background timer and the 保存游戏 button firing
    // within milliseconds of each other. Each syncSlot call makes exactly one
    // cloud.load() call early on — if two calls are ever genuinely concurrent,
    // this hook observes both "inside load()" at once.
    let concurrentLoads = 0
    let maxConcurrentLoads = 0
    let releaseFirstLoad: () => void = () => {}
    const firstLoadGate = new Promise<void>((resolve) => {
      releaseFirstLoad = resolve
    })
    let loadCallCount = 0
    fixture.cloud.onLoad = async () => {
      concurrentLoads += 1
      maxConcurrentLoads = Math.max(maxConcurrentLoads, concurrentLoads)
      loadCallCount += 1
      if (loadCallCount === 1) await firstLoadGate // stall only the first call
      concurrentLoads -= 1
    }

    const callA = fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    const callB = fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    // Release only after a macrotask boundary, so every microtask-chained
    // step both calls can reach without the gate (including, unlocked,
    // reaching their own load()) has already happened.
    setTimeout(releaseFirstLoad, 0)
    const [resultA, resultB] = await Promise.all([callA, callB])

    // The lock's core guarantee: at no point were two syncSlot bodies for the
    // same slot both inside their cloud.load() call at once.
    expect(maxConcurrentLoads).toBe(1)
    expect(resultA.status).not.toBe('conflict')
    expect(resultB.status).not.toBe('conflict')
  })

  it('does not let an older in-flight sync clear a newer local save', async () => {
    const fixture = await createFixture()
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    const firstLocal = makeSaveForSyncTest(600, '2026-07-22T01:00:00.000Z')
    await fixture.saves.save(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id), firstLocal)
    await fixture.slots.update(OWNER_SCOPE, fixture.slot.id, (slot) => ({
      ...slot,
      dirty: true,
      localRevision: slot.localRevision + 1,
      syncState: 'syncing',
    }))

    let releaseLoad: () => void = () => {}
    let markLoadEntered: () => void = () => {}
    const loadEntered = new Promise<void>((resolve) => {
      markLoadEntered = resolve
    })
    const loadGate = new Promise<void>((resolve) => {
      releaseLoad = resolve
    })
    let gated = false
    fixture.cloud.onConditionalUpdate = async () => {
      if (gated) return
      gated = true
      markLoadEntered()
      await loadGate
    }

    const syncing = fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    await loadEntered
    const newerLocal = makeSaveForSyncTest(700, '2026-07-22T01:00:01.000Z')
    await fixture.saves.save(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id), newerLocal)
    await fixture.slots.update(OWNER_SCOPE, fixture.slot.id, (slot) => ({
      ...slot,
      dirty: true,
      localRevision: slot.localRevision + 1,
      syncState: 'syncing',
    }))
    releaseLoad()

    expect((await syncing).status).toBe('skipped')
    expect(await fixture.slots.get(OWNER_SCOPE, fixture.slot.id)).toMatchObject({
      dirty: true,
      localRevision: 2,
      cloudRevision: 2,
      syncState: 'syncing',
    })
    expect(fixture.cloud.rows.get(fixture.slot.id)?.payload?.resources.coins).toBe(600)
    expect(
      (await fixture.saves.load(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id)))?.resources
        .coins,
    ).toBe(700)

    expect((await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)).status).toBe(
      'synced',
    )
    expect(fixture.cloud.rows.get(fixture.slot.id)?.payload?.resources.coins).toBe(700)
  })

  it('defers a remote download while Game owns the in-memory park', async () => {
    const fixture = await createFixture()
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    const remoteSave = makeSaveForSyncTest(900, '2026-07-22T02:00:00.000Z')
    const current = fixture.cloud.rows.get(fixture.slot.id)!
    fixture.cloud.rows.set(fixture.slot.id, {
      ...current,
      payload: remoteSave,
      payloadHash: await hashGameSave(remoteSave),
      revision: 2,
    })

    await fixture.service.activateSlot(OWNER_SCOPE, fixture.slot.id)
    const deferred = await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    expect(deferred.status).toBe('error')
    expect(
      (await fixture.saves.load(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id)))?.resources
        .coins,
    ).toBe(500)

    fixture.service.deactivateSlot(OWNER_SCOPE, fixture.slot.id)
    expect((await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)).status).toBe(
      'synced',
    )
    expect(
      (await fixture.saves.load(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id)))?.resources
        .coins,
    ).toBe(900)
  })

  it('keeps both conflict versions by preserving the UUID for cloud and creating a local copy', async () => {
    const fixture = await createFixture()
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
    const localSave = makeSaveForSyncTest(700)
    await fixture.saves.save(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id), localSave)
    const synced = await fixture.slots.get(OWNER_SCOPE, fixture.slot.id)
    await fixture.slots.save({ ...synced!, dirty: true, syncState: 'syncing' })
    const remoteSave = makeSaveForSyncTest(900)
    fixture.cloud.rows.set(fixture.slot.id, {
      ...fixture.cloud.rows.get(fixture.slot.id)!,
      payload: remoteSave,
      payloadHash: await hashGameSave(remoteSave),
      revision: 2,
    })
    await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)

    const result = await fixture.service.resolveConflictKeepingBoth(
      OWNER_SCOPE,
      USER_ID,
      fixture.slot.id,
    )

    expect(result.cloudSlot.id).toBe(fixture.slot.id)
    expect(
      (await fixture.saves.load(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id)))?.resources
        .coins,
    ).toBe(900)
    expect(
      (await fixture.saves.load(getSaveSlotStorageKey(OWNER_SCOPE, result.localCopy.id)))?.resources
        .coins,
    ).toBe(700)
  })

  it('使用云端版本会把即将被覆盖的本机内容存进短期恢复候选', async () => {
    const fixture = await createFixture()
    await createConflict(fixture, 700, 900)

    await fixture.service.resolveConflictWithCloud(OWNER_SCOPE, USER_ID, fixture.slot.id)

    const candidates = await fixture.recoveryCandidates.list(OWNER_SCOPE, fixture.slot.id)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({ source: 'local' })
    expect(candidates[0]?.payload?.resources.coins).toBe(700)
    // 云端版本已经生效
    expect(
      (await fixture.saves.load(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id)))?.resources
        .coins,
    ).toBe(900)
  })

  it('使用本机版本会把即将被覆盖的云端内容存进短期恢复候选', async () => {
    const fixture = await createFixture()
    await createConflict(fixture, 700, 900)

    await fixture.service.resolveConflictWithLocal(OWNER_SCOPE, USER_ID, fixture.slot.id)

    const candidates = await fixture.recoveryCandidates.list(OWNER_SCOPE, fixture.slot.id)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({ source: 'cloud' })
    expect(candidates[0]?.payload?.resources.coins).toBe(900)
  })

  it('冲突解决后立刻恢复候选还在；下一次干净同步之后才清空', async () => {
    const fixture = await createFixture()
    await createConflict(fixture, 700, 900)
    await fixture.service.resolveConflictWithCloud(OWNER_SCOPE, USER_ID, fixture.slot.id)
    expect(await fixture.recoveryCandidates.list(OWNER_SCOPE, fixture.slot.id)).toHaveLength(1)

    const result = await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)

    expect(result.status).toBe('synced')
    expect(await fixture.recoveryCandidates.list(OWNER_SCOPE, fixture.slot.id)).toHaveLength(0)
  })
})

/** 造出一个"本机 dirty + 云端已被其他设备改过"的真实冲突状态，供 D-04 用例复用。 */
async function createConflict(
  fixture: Awaited<ReturnType<typeof createFixture>>,
  localCoins: number,
  remoteCoins: number,
): Promise<void> {
  await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
  const localSave = makeSaveForSyncTest(localCoins)
  await fixture.saves.save(getSaveSlotStorageKey(OWNER_SCOPE, fixture.slot.id), localSave)
  const synced = await fixture.slots.get(OWNER_SCOPE, fixture.slot.id)
  await fixture.slots.save({ ...synced!, dirty: true, syncState: 'syncing' })
  const remoteSave = makeSaveForSyncTest(remoteCoins)
  fixture.cloud.rows.set(fixture.slot.id, {
    ...fixture.cloud.rows.get(fixture.slot.id)!,
    payload: remoteSave,
    payloadHash: await hashGameSave(remoteSave),
    revision: 2,
  })
  await fixture.service.syncSlot(OWNER_SCOPE, USER_ID, fixture.slot.id)
}

async function createFixture() {
  const saves = new MemoryGameSaveRepository()
  const slots = new MemorySaveSlotRepository()
  const cloud = new FakeCloudGateway()
  const recoveryCandidates = new MemoryRecoveryCandidateRepository()
  const slot = createSaveSlot({
    ownerScope: OWNER_SCOPE,
    themeId: 'sydney',
    name: '同步测试乐园',
    id: 'local-slot',
  })
  await slots.save(slot)
  await saves.save(getSaveSlotStorageKey(OWNER_SCOPE, slot.id), makeSaveForSyncTest())
  return {
    saves,
    slots,
    cloud,
    recoveryCandidates,
    slot,
    service: new SaveSyncService(saves, slots, cloud, recoveryCandidates),
  }
}

class FakeCloudGateway implements CloudGameSavePort {
  readonly rows = new Map<string, CloudSaveRecord>()
  readonly renameWrites: { slotId: string; name: string; baseRevision: number }[] = []
  readonly fullUpdateWrites: CloudSaveWrite[] = []
  /** Test hook invoked on every load() call, before it resolves — lets a
   * test observe/force concurrency around the one real network-ish call
   * every sync path makes early on. */
  onLoad: (() => Promise<void>) | null = null
  onConditionalUpdate: (() => Promise<void>) | null = null

  async list(themeId: string): Promise<CloudSaveSummary[]> {
    return [...this.rows.values()].filter((row) => row.themeId === themeId)
  }

  async load(slotId: string): Promise<CloudSaveRecord | null> {
    if (this.onLoad) await this.onLoad()
    return structuredClone(this.rows.get(slotId) ?? null)
  }

  async insert(write: CloudSaveWrite): Promise<CloudSaveRecord> {
    if (this.rows.has(write.slot.id)) throw new Error('duplicate')
    const row = makeRemoteRecord(write.slot.id, write.payload, write.payloadHash)
    row.slotName = write.slot.name
    row.deletedAt = write.slot.deletedAt ?? null
    this.rows.set(row.id, row)
    return structuredClone(row)
  }

  async conditionalUpdate(
    write: CloudSaveWrite,
    baseRevision: number,
  ): Promise<CloudSaveRecord | null> {
    if (this.onConditionalUpdate) await this.onConditionalUpdate()
    this.fullUpdateWrites.push(structuredClone(write))
    const current = this.rows.get(write.slot.id)
    if (!current || current.revision !== baseRevision) return null
    const next = {
      ...current,
      slotName: write.slot.name,
      payload: write.payload,
      payloadHash: write.payloadHash,
      saveVersion: write.payload?.version ?? null,
      savedAt: write.payload?.savedAt ?? null,
      deletedAt: write.slot.deletedAt ?? null,
      revision: current.revision + 1,
      updatedAt: '2026-07-22T03:00:00.000Z',
    }
    this.rows.set(next.id, next)
    return structuredClone(next)
  }

  async conditionalRename(
    slotId: string,
    name: string,
    baseRevision: number,
  ): Promise<CloudSaveSummary | null> {
    this.renameWrites.push({ slotId, name, baseRevision })
    const current = this.rows.get(slotId)
    if (!current || current.revision !== baseRevision) return null
    const next = {
      ...current,
      slotName: name,
      revision: current.revision + 1,
      updatedAt: '2026-07-22T03:00:00.000Z',
    }
    this.rows.set(next.id, next)
    return structuredClone({
      id: next.id,
      userId: next.userId,
      themeId: next.themeId,
      slotName: next.slotName,
      payloadHash: next.payloadHash,
      saveVersion: next.saveVersion,
      summary: next.summary,
      revision: next.revision,
      savedAt: next.savedAt,
      deletedAt: next.deletedAt,
      createdAt: next.createdAt,
      updatedAt: next.updatedAt,
    })
  }
}

function makeRemoteRecord(
  id: string,
  payload: CloudSaveRecord['payload'],
  payloadHash: string | null,
): CloudSaveRecord {
  return {
    id,
    userId: USER_ID,
    themeId: 'sydney',
    slotName: '云端乐园',
    payload,
    payloadHash,
    saveVersion: payload?.version ?? null,
    summary: null,
    revision: 1,
    savedAt: payload?.savedAt ?? null,
    deletedAt: null,
    createdAt: '2026-07-22T00:00:00.000Z',
    updatedAt: '2026-07-22T00:00:00.000Z',
  }
}
