import { describe, expect, it } from 'vitest'

import type { CloudSaveRecord, CloudSaveSummary, CloudSaveWrite } from './CloudGameSaveGateway'
import { MemoryGameSaveRepository } from './GameSaveRepository'
import { hashGameSave } from './GameSaveHash'
import { createSaveSlot, getSaveSlotStorageKey } from './SaveSlot'
import { MemorySaveSlotRepository } from './SaveSlotRepository'
import { SaveSyncService, type CloudGameSavePort } from './SaveSyncService'
import { makeSaveForSyncTest } from './SaveSyncTestFixture'

const USER_ID = 'd6429bb1-d0ca-4d75-b0af-f1a6c3b2163d'
const OWNER_SCOPE = `user:${USER_ID}`

describe('SaveSyncService', () => {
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

  it('downloads a cloud-only park without changing its UUID', async () => {
    const saves = new MemoryGameSaveRepository()
    const slots = new MemorySaveSlotRepository()
    const cloud = new FakeCloudGateway()
    const remoteSave = makeSaveForSyncTest(880)
    cloud.rows.set(
      'remote-slot',
      makeRemoteRecord('remote-slot', remoteSave, await hashGameSave(remoteSave)),
    )
    const service = new SaveSyncService(saves, slots, cloud)

    await service.syncAll(OWNER_SCOPE, USER_ID, ['sydney'])

    const downloaded = await slots.get(OWNER_SCOPE, 'remote-slot')
    expect(downloaded).toMatchObject({ id: 'remote-slot', dirty: false, cloudRevision: 1 })
    expect(
      (await saves.load(getSaveSlotStorageKey(OWNER_SCOPE, 'remote-slot')))?.resources.coins,
    ).toBe(880)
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
})

async function createFixture() {
  const saves = new MemoryGameSaveRepository()
  const slots = new MemorySaveSlotRepository()
  const cloud = new FakeCloudGateway()
  const slot = createSaveSlot({
    ownerScope: OWNER_SCOPE,
    themeId: 'sydney',
    name: '同步测试乐园',
    id: 'local-slot',
  })
  await slots.save(slot)
  await saves.save(getSaveSlotStorageKey(OWNER_SCOPE, slot.id), makeSaveForSyncTest())
  return { saves, slots, cloud, slot, service: new SaveSyncService(saves, slots, cloud) }
}

class FakeCloudGateway implements CloudGameSavePort {
  readonly rows = new Map<string, CloudSaveRecord>()

  async list(themeId: string): Promise<CloudSaveSummary[]> {
    return [...this.rows.values()].filter((row) => row.themeId === themeId)
  }

  async load(slotId: string): Promise<CloudSaveRecord | null> {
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
