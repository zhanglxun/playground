import { TP } from './defenseTestPads'
import { describe, expect, it } from 'vitest'

import { createDefenseController } from './defenseController'
import {
  compareSync,
  fromRow,
  toPayload,
  toRpcParams,
  type DefenseCloudPort,
  type DefenseCloudRaw,
  type DefenseCloudRecord,
  type DefenseSyncMeta,
} from './defenseCloud'

const meta = (over: Partial<DefenseSyncMeta> = {}): DefenseSyncMeta => ({
  runId: '00000000-0000-4000-8000-000000000001',
  runStartedAt: '2026-11-09T10:00:00.000Z',
  seq: 1,
  updatedAt: '2026-11-09T10:00:00.000Z',
  ...over,
})

const storage = () => {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  }
}

/** 内存里的"云端"：一份记录，规则与服务端 RPC 一致。 */
function fakeCloud(initial: DefenseCloudRaw | null = null) {
  const state = { row: initial, pushes: 0, failLoad: false, failPush: false }
  const port: DefenseCloudPort = {
    load: async () => {
      if (state.failLoad) throw new Error('offline')
      return state.row
    },
    push: async (_id, record) => {
      state.pushes++
      if (state.failPush) throw new Error('42501: active save not found')
      const raw: DefenseCloudRaw = { ...record }
      if (!state.row || compareSync(record.sync, state.row.sync) >= 0) {
        state.row = raw
        return { remote: raw, applied: true }
      }
      return { remote: state.row, applied: false }
    },
  }
  return { state, port }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

describe('compareSync：与服务端同一条规则', () => {
  it('同一局比 seq，再比写入时间', () => {
    expect(compareSync(meta({ seq: 3 }), meta({ seq: 2 }))).toBe(1)
    expect(compareSync(meta({ seq: 1 }), meta({ seq: 2 }))).toBe(-1)
    expect(compareSync(meta({ updatedAt: '2026-11-09T10:00:01.000Z' }), meta())).toBe(1)
    expect(compareSync(meta(), meta())).toBe(0)
  })
  it('不同局：开始得晚的局压过旧局，不看 seq；平局比 runId', () => {
    const newer = meta({ runId: 'b', runStartedAt: '2026-11-10T00:00:00.000Z', seq: 0 })
    expect(compareSync(newer, meta({ seq: 99 }))).toBe(1)
    expect(compareSync(meta({ runId: 'b' }), meta({ runId: 'a' }))).toBe(1)
  })
})

describe('线上格式', () => {
  it('检查点转成 RPC 参数再从数据库行还原，内容不丢，且能被控制器读回', async () => {
    const disk = storage()
    const a = createDefenseController()
    a.configurePersistence(disk, 'slot')
    a.command({ type: 'arm', chain: 'shot' })
    a.select(TP['bay-1'])
    a.command({ type: 'dismissTutorial' })
    a.flushSave()
    const raw = JSON.parse(disk.getItem('cliff-defense:v2:slot')!)
    const record: DefenseCloudRecord = {
      checkpoint: raw,
      tutorialDone: raw.tutorialDone,
      sync: raw.sync,
    }
    const params = toRpcParams('save-1', record)
    expect(params).toMatchObject({
      p_save_id: 'save-1',
      p_schema_version: 4,
      p_act: 1,
      p_in_prep: true,
      p_seq: raw.sync.seq,
    })
    const payload = params.p_payload as { towers: { padId: string }[]; flags: unknown }
    // 控制器开局送一座补给棚，所以存档里是「赠送的棚和码头 + 玩家建的箭塔」。
    expect(payload.towers.map((t) => t.padId)).toHaveLength(3)
    expect(payload.towers.map((t) => t.padId)).toContain(TP['bay-1'])
    expect(payload.flags).toEqual({ tutorialDone: true })
    expect(JSON.stringify(payload).length).toBeLessThan(65536)
    const back = fromRow({
      run_id: raw.sync.runId,
      run_started_at: raw.sync.runStartedAt,
      seq: raw.sync.seq,
      client_updated_at: raw.sync.updatedAt,
      schema_version: 4,
      act: params.p_act,
      assault: params.p_assault,
      total_assaults: params.p_total_assaults,
      in_prep: params.p_in_prep,
      coins: params.p_coins,
      core_hp: params.p_core_hp,
      best: params.p_best,
      payload,
    })!
    expect(back.tutorialDone).toBe(true)
    expect(back.sync.seq).toBe(raw.sync.seq)
    const b = createDefenseController()
    b.configurePersistence(storage(), 'other')
    b.configureCloud(fakeCloud(back).port, 'save-1')
    await flush()
    expect(b.getView().coins).toBe(a.getView().coins)
    b.select(TP['bay-1'])
    expect(b.getView().selected?.status).toBe('ok')
    a.dispose()
    b.dispose()
  })
  it('坏行返回 null，不抛错', () => {
    expect(fromRow(null)).toBeNull()
    expect(fromRow({ run_id: 1 })).toBeNull()
  })
  it('payload 不带运行时状态', () => {
    const p = toPayload(
      {
        version: 4,
        act: 1,
        assault: 0,
        totalAssaults: 0,
        tension: 0.3,
        mothershipS: 5,
        coins: 1,
        coreHp: 24,
        best: 0,
        towers: [
          {
            padId: 'x',
            kind: 'shot',
            hp: 5,
            maxHp: 5,
            state: 'ok',
            cooldown: 0.5,
            recoil: 0,
            angle: 0,
          },
        ] as never,
      },
      false,
    )
    expect(JSON.stringify(p)).not.toMatch(/cooldown|recoil|maxHp/)
  })
})

describe('控制器的云同步', () => {
  it('新设备：本机没有存档时以云端为准', async () => {
    const cloud = fakeCloud()
    const seed = createDefenseController()
    seed.configurePersistence(storage(), 's')
    seed.configureCloud(cloud.port, 'save')
    await flush()
    seed.command({ type: 'arm', chain: 'shot' })
    seed.select(TP['bay-1'])
    seed.flushSave()
    await flush()
    expect(cloud.state.row).not.toBeNull()
    const coins = seed.getView().coins
    const fresh = createDefenseController()
    fresh.configurePersistence(storage(), 'device-b')
    fresh.configureCloud(cloud.port, 'save')
    await flush()
    expect(fresh.getView().coins).toBe(coins)
    seed.dispose()
    fresh.dispose()
  })

  it('本机更新则推上去；云端更新则拉下来', async () => {
    const cloud = fakeCloud()
    const disk = storage()
    const a = createDefenseController()
    a.configurePersistence(disk, 's')
    a.configureCloud(cloud.port, 'save')
    await flush()
    a.command({ type: 'arm', chain: 'shot' })
    a.select(TP['bay-1'])
    a.flushSave()
    await flush()
    const pushed = cloud.state.row!.sync.seq
    expect(pushed).toBeGreaterThan(0)
    // 设备 B 用同一份云端继续玩，把进度推得更远。
    const b = createDefenseController()
    b.configurePersistence(storage(), 'b')
    b.configureCloud(cloud.port, 'save')
    await flush()
    b.select(TP['bay-1'])
    b.command({ type: 'sell' })
    b.flushSave()
    await flush()
    expect(cloud.state.row!.sync.seq).toBeGreaterThan(pushed)
    // 设备 A 重新打开：本机落后，用云端的。
    a.dispose()
    const a2 = createDefenseController()
    a2.configurePersistence(disk, 's')
    a2.configureCloud(cloud.port, 'save')
    await flush()
    expect(a2.getView().coins).toBe(b.getView().coins)
    a2.dispose()
    b.dispose()
  })

  it('旧 seq 不能覆盖云端：被拒绝后改用云端', async () => {
    const cloud = fakeCloud()
    const a = createDefenseController()
    a.configurePersistence(storage(), 'a')
    a.configureCloud(cloud.port, 'save')
    await flush()
    a.command({ type: 'arm', chain: 'shot' })
    a.select(TP['bay-1'])
    a.flushSave()
    await flush()
    // 云端被另一台设备推得更新。
    cloud.state.row = {
      ...cloud.state.row!,
      sync: { ...cloud.state.row!.sync, seq: 500, updatedAt: '2099-01-01T00:00:00.000Z' },
    }
    a.command({ type: 'sell' })
    a.flushSave()
    await flush()
    expect(cloud.state.row!.sync.seq).toBe(500)
    a.dispose()
  })

  it('重新开始换新一局，云端被新局覆盖', async () => {
    const cloud = fakeCloud()
    const a = createDefenseController()
    a.configurePersistence(storage(), 'a')
    a.configureCloud(cloud.port, 'save')
    await flush()
    a.command({ type: 'arm', chain: 'shot' })
    a.select(TP['bay-1'])
    a.flushSave()
    await flush()
    const oldRun = cloud.state.row!.sync.runId
    await new Promise((r) => setTimeout(r, 5))
    a.command({ type: 'restart' })
    a.flushSave()
    await flush()
    expect(cloud.state.row!.sync.runId).not.toBe(oldRun)
    a.dispose()
  })

  it('离线：不影响游戏，本机照存，也不会乱推', async () => {
    const cloud = fakeCloud()
    cloud.state.failLoad = true
    const disk = storage()
    const a = createDefenseController()
    a.configurePersistence(disk, 'a')
    a.configureCloud(cloud.port, 'save')
    await flush()
    a.command({ type: 'arm', chain: 'shot' })
    a.select(TP['bay-1'])
    a.flushSave()
    expect(a.getView().selected?.status).toBe('ok')
    expect(disk.getItem('cliff-defense:v2:a')).toContain('"sync"')
    expect(cloud.state.pushes).toBe(0)
    a.dispose()
  })

  it('旧本机存档（没有同步元数据）：云端没有就推上去，当作很久以前的一局', async () => {
    const seed = createDefenseController()
    const disk = storage()
    seed.configurePersistence(disk, 'a')
    seed.command({ type: 'arm', chain: 'shot' })
    seed.select(TP['bay-1'])
    seed.flushSave()
    const legacy = JSON.parse(disk.getItem('cliff-defense:v2:a')!)
    delete legacy.sync
    const old = storage()
    old.setItem('cliff-defense:v2:a', JSON.stringify(legacy))
    const cloud = fakeCloud()
    const c = createDefenseController()
    c.configurePersistence(old, 'a')
    c.configureCloud(cloud.port, 'save')
    await flush()
    c.flushSave()
    await flush()
    expect(cloud.state.row?.sync.runStartedAt).toBe(new Date(0).toISOString())
    seed.dispose()
    c.dispose()
  })
})
