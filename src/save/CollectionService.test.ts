import { describe, expect, it } from 'vitest'

import { CloudCollectionError, type CloudCollectionEntry } from './CloudCollectionGateway'
import type { CloudCollectionPort } from './CloudCollectionGateway'
import {
  mergeCollectionEntries,
  recordCollectionCatch,
  type CollectionEntry,
} from './CollectionEntry'
import { MemoryCollectionEntryRepository } from './CollectionEntryRepository'
import { CollectionService } from './CollectionService'

const OWNER = 'user:1',
  SLOT = '00000000-0000-4000-8000-000000000001'

const caught = (entryId: string, sizeCm: number, at: string) => ({
  ownerScope: OWNER,
  slotId: SLOT,
  collectionId: 'fish',
  entryId,
  sizeCm,
  at,
})

/** 按迁移里 `merge_collection_entries` 的规则合并的假云端。 */
class FakeCloud implements CloudCollectionPort {
  rows = new Map<string, CloudCollectionEntry>()
  merges = 0
  failWith: CloudCollectionError | null = null
  /** 推送期间要做的事（模拟玩家这时又钓到一条）。 */
  duringMerge: (() => Promise<void>) | null = null

  async list(saveId: string) {
    if (this.failWith) throw this.failWith
    return [...this.rows.values()].filter((row) => row.saveId === saveId)
  }

  async merge(entries: readonly CollectionEntry[]) {
    if (this.failWith) throw this.failWith
    this.merges += 1
    await this.duringMerge?.()
    return entries.map((entry) => {
      const key = `${entry.slotId}/${entry.collectionId}/${entry.entryId}`
      const current = this.rows.get(key)
      const row: CloudCollectionEntry = current
        ? {
            ...current,
            catchCount: Math.max(current.catchCount, entry.catchCount),
            bestSizeCm: Math.max(current.bestSizeCm, entry.bestSizeCm),
            firstCaughtAt:
              entry.firstCaughtAt < current.firstCaughtAt
                ? entry.firstCaughtAt
                : current.firstCaughtAt,
            lastCaughtAt:
              entry.lastCaughtAt > current.lastCaughtAt ? entry.lastCaughtAt : current.lastCaughtAt,
          }
        : {
            saveId: entry.slotId,
            collectionId: entry.collectionId,
            entryId: entry.entryId,
            catchCount: entry.catchCount,
            bestSizeCm: entry.bestSizeCm,
            firstCaughtAt: entry.firstCaughtAt,
            lastCaughtAt: entry.lastCaughtAt,
            schemaVersion: 1,
          }
      this.rows.set(key, row)
      return row
    })
  }
}

describe('图鉴条目', () => {
  it('marks the first catch as new and only a strictly bigger fish as a record', () => {
    const first = recordCollectionCatch(null, caught('manta', 280.04, '2026-10-28T01:00:00Z'))
    expect(first).toMatchObject({ isNew: true, isRecord: false })
    expect(first.entry).toMatchObject({ catchCount: 1, bestSizeCm: 280, dirty: true })
    const smaller = recordCollectionCatch(first.entry, caught('manta', 250, '2026-10-28T02:00:00Z'))
    expect(smaller).toMatchObject({ isNew: false, isRecord: false })
    expect(smaller.entry).toMatchObject({
      catchCount: 2,
      bestSizeCm: 280,
      firstCaughtAt: '2026-10-28T01:00:00Z',
      lastCaughtAt: '2026-10-28T02:00:00Z',
    })
    const bigger = recordCollectionCatch(
      smaller.entry,
      caught('manta', 301, '2026-10-28T03:00:00Z'),
    )
    expect(bigger.isRecord).toBe(true)
    expect(bigger.entry.bestSizeCm).toBe(301)
    // 卡片上「比以前最大的 x cm 还大」：给出破纪录之前的最大尺寸（内容扩充 2）。
    expect(bigger.previousBestCm).toBe(280)
    expect(first.previousBestCm).toBeUndefined()
  })

  it('merges by taking the larger count and size, the earliest first and the latest last catch', () => {
    const local = recordCollectionCatch(null, caught('tang', 20, '2026-10-28T05:00:00Z')).entry
    const merged = mergeCollectionEntries(
      { ...local, catchCount: 2 },
      {
        catchCount: 5,
        bestSizeCm: 18,
        firstCaughtAt: '2026-10-20T00:00:00Z',
        lastCaughtAt: '2026-10-27T00:00:00Z',
        schemaVersion: 1,
      },
    )
    expect(merged).toMatchObject({
      catchCount: 5,
      bestSizeCm: 20,
      firstCaughtAt: '2026-10-20T00:00:00Z',
      lastCaughtAt: '2026-10-28T05:00:00Z',
    })
  })
})

describe('CollectionService', () => {
  it('keeps consecutive catches of the same fish instead of overwriting one another', async () => {
    const service = new CollectionService(new MemoryCollectionEntryRepository(), null)
    const results = await Promise.all([
      service.record(caught('clownfish', 9, '2026-10-28T01:00:00Z')),
      service.record(caught('clownfish', 11, '2026-10-28T01:01:00Z')),
      service.record(caught('clownfish', 10, '2026-10-28T01:02:00Z')),
    ])
    expect(results.map((result) => result.isNew)).toEqual([true, false, false])
    const [entry] = await service.list(OWNER, SLOT)
    expect(entry).toMatchObject({ catchCount: 3, bestSizeCm: 11 })
  })

  it('pushes local catches, pulls the other device, and does not count a fish twice', async () => {
    const cloud = new FakeCloud()
    const repository = new MemoryCollectionEntryRepository()
    const service = new CollectionService(repository, cloud)
    await service.record(caught('manta', 300, '2026-10-28T01:00:00Z'))
    expect(await service.sync(OWNER, SLOT)).toMatchObject({ status: 'synced', pushed: 1 })
    // 第二次同步：没有新钓获就不再推。
    expect(await service.sync(OWNER, SLOT)).toMatchObject({ status: 'synced', pushed: 0 })
    expect(cloud.merges).toBe(1)

    // 另一台设备上钓到的：蝠鲼多钓两次、多了一条翻车鲀。
    cloud.rows.set(`${SLOT}/fish/manta`, {
      ...cloud.rows.get(`${SLOT}/fish/manta`)!,
      catchCount: 3,
      lastCaughtAt: '2026-10-28T09:00:00Z',
    })
    cloud.rows.set(`${SLOT}/fish/sunfish`, {
      saveId: SLOT,
      collectionId: 'fish',
      entryId: 'sunfish',
      catchCount: 1,
      bestSizeCm: 180,
      firstCaughtAt: '2026-10-28T08:00:00Z',
      lastCaughtAt: '2026-10-28T08:00:00Z',
      schemaVersion: 1,
    })
    expect(await service.sync(OWNER, SLOT)).toMatchObject({ pulled: 2, pushed: 0 })
    const entries = await service.list(OWNER, SLOT)
    expect(entries.find((entry) => entry.entryId === 'manta')).toMatchObject({
      catchCount: 3,
      dirty: false,
    })
    expect(entries.find((entry) => entry.entryId === 'sunfish')).toMatchObject({
      catchCount: 1,
      dirty: false,
    })
  })

  it('keeps a catch made while pushing marked for the next sync', async () => {
    const cloud = new FakeCloud()
    const service = new CollectionService(new MemoryCollectionEntryRepository(), cloud)
    const repository = (service as unknown as { repository: MemoryCollectionEntryRepository })
      .repository
    await service.record(caught('puffer', 30, '2026-10-28T01:00:00Z'))
    cloud.duringMerge = async () => {
      cloud.duringMerge = null
      // 绕过队列直接写：模拟推送途中本机又记了一条。
      const entry = (await repository.get(OWNER, SLOT, 'fish', 'puffer'))!
      await repository.put([
        recordCollectionCatch(entry, caught('puffer', 34, '2026-10-28T01:05:00Z')).entry,
      ])
    }
    await service.sync(OWNER, SLOT)
    const [entry] = await service.list(OWNER, SLOT)
    expect(entry).toMatchObject({ catchCount: 2, bestSizeCm: 34, dirty: true })
    await service.sync(OWNER, SLOT)
    expect((await service.list(OWNER, SLOT))[0]).toMatchObject({ catchCount: 2, dirty: false })
    expect(cloud.rows.get(`${SLOT}/fish/puffer`)).toMatchObject({ catchCount: 2, bestSizeCm: 34 })
  })

  it('stays local-only without failing while the cloud table does not exist yet', async () => {
    const cloud = new FakeCloud()
    cloud.failWith = new CloudCollectionError('PGRST205', 'relation not found')
    const service = new CollectionService(new MemoryCollectionEntryRepository(), cloud)
    await service.record(caught('manta', 300, '2026-10-28T01:00:00Z'))
    expect(await service.sync(OWNER, SLOT)).toEqual({ status: 'unavailable' })
    expect((await service.list(OWNER, SLOT))[0]?.dirty).toBe(true)
    // 其他错误照常报出来。
    cloud.failWith = new CloudCollectionError('42501', 'permission denied')
    expect((await service.sync(OWNER, SLOT)).status).toBe('error')
  })

  it('copies the book with a copied park and clears it with a deleted one', async () => {
    const service = new CollectionService(new MemoryCollectionEntryRepository(), null)
    await service.record(caught('manta', 300, '2026-10-28T01:00:00Z'))
    await service.copy(OWNER, SLOT, OWNER, 'copy-slot')
    expect(await service.list(OWNER, 'copy-slot')).toMatchObject([
      { slotId: 'copy-slot', entryId: 'manta', catchCount: 1, dirty: true },
    ])
    await service.clear(OWNER, SLOT)
    expect(await service.list(OWNER, SLOT)).toEqual([])
    expect(await service.list(OWNER, 'copy-slot')).toHaveLength(1)
  })

  it('copies cloud-only progress after syncing the source, preserving local catches', async () => {
    const cloud = new FakeCloud()
    cloud.rows.set(`${SLOT}/fish/manta`, {
      saveId: SLOT,
      collectionId: 'fish',
      entryId: 'manta',
      catchCount: 5,
      bestSizeCm: 300,
      firstCaughtAt: '2026-10-20T00:00:00Z',
      lastCaughtAt: '2026-10-28T00:00:00Z',
      schemaVersion: 1,
    })
    const service = new CollectionService(new MemoryCollectionEntryRepository(), cloud)
    await service.record(caught('clownfish', 10, '2026-10-28T01:00:00Z'))
    expect(await service.sync(OWNER, SLOT)).toMatchObject({ status: 'synced' })
    await service.copy(OWNER, SLOT, OWNER, 'copy-slot')
    expect(await service.list(OWNER, 'copy-slot')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ entryId: 'manta', catchCount: 5, dirty: true }),
        expect.objectContaining({ entryId: 'clownfish', catchCount: 1, dirty: true }),
      ]),
    )
    expect(await service.sync(OWNER, 'copy-slot')).toMatchObject({ status: 'synced', pushed: 2 })
    expect(await cloud.list('copy-slot')).toHaveLength(2)
    expect(await cloud.list(SLOT)).toHaveLength(2)
  })
})
