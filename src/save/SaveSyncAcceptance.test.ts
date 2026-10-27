import { describe, expect, it } from 'vitest'
import { MemoryGameSaveRepository } from './GameSaveRepository'
import { MemorySaveSlotRepository } from './SaveSlotRepository'
import { MemoryRecoveryCandidateRepository } from './RecoveryCandidateRepository'
import { createSaveSlot, getSaveSlotStorageKey } from './SaveSlot'
import { SaveSyncService, type CloudGameSavePort } from './SaveSyncService'
import type { CloudSaveRecord, CloudSaveWrite } from './CloudGameSaveGateway'
import { makeSaveForSyncTest } from './SaveSyncTestFixture'

async function setup() {
  const owner = 'user:acceptance'
  const saves = new MemoryGameSaveRepository()
  const slots = new MemorySaveSlotRepository()
  const slot = createSaveSlot({ ownerScope: owner, themeId: 'sydney', name: '验收档案' })
  const key = getSaveSlotStorageKey(owner, slot.id)
  await slots.save(slot)
  await saves.save(key, makeSaveForSyncTest(500))
  let row: CloudSaveRecord | null = null
  let loseResponse = false
  const counts = { loads: 0, inserts: 0, updates: 0 }
  const record = (write: CloudSaveWrite, revision: number): CloudSaveRecord => ({
    id: slot.id,
    userId: 'acceptance',
    themeId: 'sydney',
    slotName: write.slot.name,
    payload: structuredClone(write.payload),
    payloadHash: write.payloadHash,
    saveVersion: write.payload?.version ?? null,
    summary: null,
    revision,
    savedAt: write.payload?.savedAt ?? null,
    deletedAt: write.slot.deletedAt ?? null,
    createdAt: slot.createdAt,
    updatedAt: slot.updatedAt,
  })
  const cloud: CloudGameSavePort = {
    async list() {
      return row ? [structuredClone(row)] : []
    },
    async load() {
      counts.loads++
      return structuredClone(row)
    },
    async insert(write) {
      counts.inserts++
      row = record(write, 1)
      return structuredClone(row)
    },
    async conditionalUpdate(write, revision) {
      counts.updates++
      if (!row || row.revision !== revision) return null
      row = record(write, revision + 1)
      if (loseResponse) {
        loseResponse = false
        throw new Error('response lost after commit')
      }
      return structuredClone(row)
    },
    async conditionalRename(_id, name, revision) {
      if (!row || row.revision !== revision) return null
      row = { ...row, slotName: name, revision: revision + 1 }
      return structuredClone(row)
    },
  }
  const service = new SaveSyncService(saves, slots, cloud, new MemoryRecoveryCandidateRepository())
  const sync = () => service.syncSlot(owner, 'acceptance', slot.id)
  await sync()
  const edit = async (coins: number) => {
    await saves.save(key, makeSaveForSyncTest(coins))
    await slots.update(owner, slot.id, (current) => ({
      ...current,
      dirty: true,
      localRevision: current.localRevision + 1,
    }))
  }
  return {
    saves,
    slots,
    slot,
    owner,
    key,
    counts,
    sync,
    edit,
    getRow: () => row,
    removeRemote: () => {
      row = null
    },
    dropResponse: () => {
      loseResponse = true
    },
  }
}

describe('独立同步验收', () => {
  it('正常修改只条件写一次，不先下载整档', async () => {
    const fixture = await setup()
    await fixture.edit(700)
    const loads = fixture.counts.loads
    expect((await fixture.sync()).status).toBe('synced')
    expect(fixture.counts.loads).toBe(loads)
    expect(fixture.counts.updates).toBe(1)
    expect(fixture.getRow()?.payload?.resources.coins).toBe(700)
  })

  it('云端已提交但响应丢失，重试不制造冲突或再次提交', async () => {
    const fixture = await setup()
    await fixture.edit(700)
    fixture.dropResponse()
    expect((await fixture.sync()).status).toBe('error')
    expect((await fixture.slots.get(fixture.owner, fixture.slot.id))?.dirty).toBe(true)
    const committedRevision = fixture.getRow()?.revision
    expect((await fixture.sync()).status).toBe('synced')
    expect(fixture.getRow()?.revision).toBe(committedRevision)
    expect(fixture.counts.inserts).toBe(1)
  })

  it('条目还在但正文丢失，按原ID恢复而不上传空档', async () => {
    const fixture = await setup()
    await fixture.saves.delete(fixture.key)
    expect((await fixture.sync()).status).toBe('synced')
    expect((await fixture.saves.load(fixture.key))?.resources.coins).toBe(500)
    expect(fixture.counts.inserts).toBe(1)
    expect(fixture.counts.updates).toBe(0)
  })

  it('曾同步过的云档查不到，不冒充新建重新插入', async () => {
    const fixture = await setup()
    await fixture.edit(700)
    fixture.removeRemote()
    expect((await fixture.sync()).status).toBe('error')
    expect(fixture.counts.inserts).toBe(1)
    expect((await fixture.saves.load(fixture.key))?.resources.coins).toBe(700)
  })
})
