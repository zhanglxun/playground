import { describe, expect, it, vi } from 'vitest'

import type { FishingCastRecord } from '../themes/shared/boatFishing'
import { toRow, type FishingCastPort, type FishingCastUpload } from './CloudFishingCastGateway'
import { FishingCastLog } from './FishingCastLog'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

function record(overrides: Partial<FishingCastRecord> = {}): FishingCastRecord {
  return {
    revision: '1.13.0-t1',
    castAt: '2026-11-03T10:00:00.000Z',
    outcome: 'caught',
    zone: 'reef',
    speciesId: 'blue-tang',
    sizeClass: 'small',
    sizeCm: 18.5,
    unseen: false,
    castPower: 0.42,
    perfectCast: true,
    strike: 'perfect',
    waitSec: 3.2,
    reelSec: 5.1,
    progressEnd: 1,
    maxTension: 0.55,
    struggles: 2,
    counteredRatio: 0.9,
    wrongWaySec: 0,
    assist: false,
    frenzy: false,
    behavior: null,
    night: false,
    rain: false,
    input: 'keyboard',
    ...overrides,
  }
}

function fakeCloud(fail = false) {
  const sent: FishingCastUpload[][] = []
  const port: FishingCastPort = {
    insert: vi.fn(async (rows) => {
      if (fail) throw new Error('offline')
      sent.push([...rows])
    }),
  }
  return { port, sent }
}

let ids = 0
const createId = () => `id-${++ids}`
const USER = { ownerScope: 'user:u1', slotId: 'park-a' }
const GUEST = { ownerScope: 'guest:g1', slotId: 'park-g' }

describe('挥杆日志队列（规划 1.13.0 T0）', () => {
  it('uploads a signed-in player’s casts once ten have piled up, and clears them', async () => {
    const cloud = fakeCloud()
    const log = new FishingCastLog(memoryStorage(), cloud.port, { createId })
    for (let i = 0; i < 9; i++) log.record(record(), USER)
    expect(cloud.port.insert).not.toHaveBeenCalled()
    log.record(record(), USER)
    await log.flush(USER.ownerScope)
    expect(cloud.sent).toHaveLength(1)
    expect(cloud.sent[0]).toHaveLength(10)
    expect(cloud.sent[0]![0]).toMatchObject({ userId: 'u1', saveId: 'park-a', appVersion: '1.13.0-t1' })
    expect(log.pending(USER.ownerScope)).toBe(0)
  })

  it('keeps guest casts on this device only and never uploads them', async () => {
    const cloud = fakeCloud()
    const log = new FishingCastLog(memoryStorage(), cloud.port, { createId })
    for (let i = 0; i < 12; i++) log.record(record(), GUEST)
    await log.flush(GUEST.ownerScope)
    expect(cloud.port.insert).not.toHaveBeenCalled()
    expect(log.pending(GUEST.ownerScope)).toBe(12)
    // 之后登录了：游客时期的记录也不补传。
    await log.flush(USER.ownerScope)
    expect(cloud.port.insert).not.toHaveBeenCalled()
  })

  it('keeps casts quietly when the upload fails, and sends them next time with the same ids', async () => {
    const storage = memoryStorage()
    const failing = new FishingCastLog(storage, fakeCloud(true).port, { createId })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    failing.record(record(), USER)
    failing.record(record(), USER)
    await failing.flush(USER.ownerScope)
    expect(failing.pending(USER.ownerScope)).toBe(2)
    warn.mockRestore()

    const cloud = fakeCloud()
    const retry = new FishingCastLog(storage, cloud.port, { createId })
    await retry.flush(USER.ownerScope)
    expect(cloud.sent.flat().map((row) => row.id)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^id-/), expect.stringMatching(/^id-/)]),
    )
    expect(cloud.sent.flat()).toHaveLength(2)
    expect(retry.pending(USER.ownerScope)).toBe(0)
  })

  it('uploads each park separately, so one park the cloud rejects does not block the others', async () => {
    const sent: string[] = []
    const port: FishingCastPort = {
      insert: async (rows) => {
        if (rows[0]!.saveId === 'park-local') throw new Error('rls')
        sent.push(...rows.map((row) => row.saveId))
      },
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const log = new FishingCastLog(memoryStorage(), port, { createId })
    log.record(record(), { ownerScope: 'user:u1', slotId: 'park-local' })
    log.record(record(), USER)
    await log.flush(USER.ownerScope)
    warn.mockRestore()
    expect(sent).toEqual(['park-a'])
    expect(log.pending(USER.ownerScope)).toBe(1)
  })

  it('keeps at most the newest casts on this device', () => {
    const log = new FishingCastLog(memoryStorage(), null, { createId, limit: 5 })
    for (let i = 0; i < 8; i++) log.record(record({ waitSec: i }), GUEST)
    expect(log.pending(GUEST.ownerScope)).toBe(5)
  })

  it('survives storage that throws or holds garbage', () => {
    const broken = {
      getItem: () => '{not json',
      setItem: () => {
        throw new Error('quota')
      },
    }
    const log = new FishingCastLog(broken, null, { createId })
    expect(() => log.record(record(), USER)).not.toThrow()
    expect(log.pending(USER.ownerScope)).toBe(0)
  })
})

describe('挥杆日志的云端行', () => {
  it('uploads the frenzy flag, and treats rows queued before the column existed as normal spots', () => {
    const upload = (frenzy?: boolean) =>
      toRow({
        id: 'x',
        userId: 'u1',
        saveId: 'park-a',
        appVersion: 'v',
        record: { ...record(), ...(frenzy === undefined ? { frenzy: undefined } : { frenzy }) } as never,
      })
    expect(upload(true).frenzy).toBe(true)
    expect(upload(false).frenzy).toBe(false)
    expect(upload(undefined).frenzy).toBe(false)
  })

  it('maps to fishing_casts columns and clamps numbers into the table constraints', () => {
    const row = toRow({
      id: 'x',
      userId: 'u1',
      saveId: 'park-a',
      appVersion: '1.13.0-t1',
      record: record({
        castPower: 1.0000001,
        progressEnd: 1.2,
        counteredRatio: Number.NaN,
        sizeCm: 0,
        maxTension: 0.123456,
        struggles: 2.4,
      }),
    })
    expect(row).toMatchObject({
      id: 'x',
      user_id: 'u1',
      save_id: 'park-a',
      app_version: '1.13.0-t1',
      outcome: 'caught',
      frenzy: false,
      cast_power: 1,
      progress_end: 1,
      countered_ratio: null,
      size_cm: null,
      max_tension: 0.123,
      struggles: 2,
      input: 'keyboard',
    })
  })
})
