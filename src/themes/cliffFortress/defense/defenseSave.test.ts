import { describe, expect, it } from 'vitest'
import { DefenseSim } from './defenseSim'
import { createDefenseController } from './defenseController'
import { PADS } from './defensePads'
import { defenseStorageKey } from './defenseSave'

function storage() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
}

describe('海防检查点（v3）', () => {
  it('幕、进攻次数、金币、三级工事和废墟往返；数据副本互不污染', () => {
    const a = new DefenseSim(PADS)
    a.state.commander.act = 3
    a.state.commander.assault = 2
    a.state.commander.totalAssaults = 13
    a.state.commander.tension = 0.3
    a.state.coins = 2000
    a.build('bay-1', 'artillery')
    a.upgrade('bay-1')
    a.upgrade('bay-1')
    a.upgrade('bay-1')
    a.build('fort-1', 'shot')
    a.upgrade('fort-1')
    a.upgrade('fort-1')
    a.upgrade('fort-1')
    a.state.towers.get('fort-1')!.state = 'ruin'
    a.state.towers.get('fort-1')!.hp = 0
    a.state.best = 32
    const save = a.save(),
      b = new DefenseSim(PADS)
    expect(save.version).toBe(3)
    expect(b.restore(save)).toBe(true)
    expect(b.save()).toEqual(save)
    expect(b.state.commander).toMatchObject({ act: 3, assault: 2, phase: 'cruise' })
    save.towers[0]!.hp = 1
    expect(b.state.towers.get('bay-1')!.hp).toBeGreaterThan(1)
  })

  it('进攻中退出与失守重试，都回到这次集结之前；迎战奖励不重复发', () => {
    const a = new DefenseSim(PADS)
    a.build('bay-1')
    a.hurry()
    for (let i = 0; i < 20 * 200 && a.state.commander.phase !== 'assault'; i++) a.step(0.05)
    const checkpoint = a.save()
    a.state.coins = 0
    a.state.towers.clear()
    for (let i = 0; i < 20 * 300 && a.state.phase !== 'over'; i++) a.step(0.05)
    expect(a.state.phase).toBe('over')
    const b = new DefenseSim(PADS)
    expect(b.restore(a.save())).toBe(true)
    expect(b.state.towers.size).toBe(1)
    expect(b.state.coins).toBe(checkpoint.coins)
    expect(a.retry().ok).toBe(true)
    expect(a.save()).toEqual(checkpoint)
    expect(a.state.commander.phase).toBe('cruise')
  })

  it('v1（按波次）的旧存档视为不兼容，不覆盖当前局', () => {
    const sim = new DefenseSim(PADS)
    const v1 = {
      version: 1,
      wave: 5,
      countdown: 3,
      coins: 100,
      coreHp: 10,
      wavesCleared: 4,
      towers: [],
    }
    expect(sim.restore(v1)).toBe(false)
  })

  it('v2（同塔 1–3 级）存档按链级迁移：三级箭塔在第二幕是火枪塔，第一幕退到连弩楼', () => {
    const v2 = (act: number, kind: string, level: number, padId = 'bay-1') => ({
      version: 2,
      act,
      assault: 0,
      totalAssaults: 0,
      tension: 0.4,
      mothershipS: 0,
      coins: 100,
      coreHp: 20,
      best: 12,
      towers: [
        {
          padId,
          kind,
          level,
          hp: 100,
          maxHp: 100,
          state: 'ok',
          cooldown: 0.5,
          angle: 0,
          recoil: 0,
        },
      ],
    })
    const load = (value: unknown) => {
      const sim = new DefenseSim(PADS)
      expect(sim.restore(value)).toBe(true)
      return sim.state.towers.get('bay-1')!.kind
    }
    expect(load(v2(2, 'arrow', 3))).toBe('musket')
    expect(load(v2(1, 'arrow', 3))).toBe('repeater')
    expect(load(v2(2, 'cannon', 1))).toBe('cannon')
    expect(load(v2(3, 'machinegun', 1))).toBe('machinegun')
    expect(load(v2(1, 'ballista', 1))).toBe('ballista')
  })

  it('缺省/损坏/NaN/重复炮位/跨时代工事不覆盖当前局', () => {
    const sim = new DefenseSim(PADS)
    sim.build('bay-1')
    const before = sim.save()
    for (const value of [
      undefined,
      null,
      {},
      { ...before, act: NaN },
      { ...before, act: 4 },
      { ...before, coins: -1 },
      { ...before, towers: [...before.towers, ...before.towers] },
      { ...before, towers: [{ ...before.towers[0], kind: 'cannon' }] },
      { ...before, towers: [{ ...before.towers[0], hp: Infinity }] },
    ]) {
      expect(sim.restore(value)).toBe(false)
      expect(sim.save()).toEqual(before)
    }
  })

  it('控制器按账号与乐园槽存取；进攻中自动存的仍是集结前的检查点', () => {
    const disk = storage()
    const a = createDefenseController()
    a.configurePersistence(disk, 'user:alice:slot-a')
    a.command({ type: 'arm', chain: 'shot' })
    a.select('bay-1')
    const coins = a.getView().coins
    a.dispose()
    const b = createDefenseController()
    b.configurePersistence(disk, 'user:alice:slot-a')
    expect(b.getView()).toMatchObject({ phase: 'play', act: 1, coins })
    b.select('bay-1')
    expect(b.getView().selected?.status).toBe('ok')
    const other = createDefenseController()
    other.configurePersistence(disk, 'user:bob:slot-a')
    other.select('bay-1')
    expect(other.getView().selected?.status).toBe('empty')
    expect(defenseStorageKey('user:alice:slot-a')).not.toBe(defenseStorageKey('user:bob:slot-a'))
    b.dispose()
    other.dispose()
    const auto = createDefenseController()
    auto.configurePersistence(disk, 'auto')
    auto.command({ type: 'hurry' })
    for (let i = 0; i < 20 * 200 && auto.getView().commander !== 'assault'; i++) auto.step(0.05)
    expect(auto.getView().commander).toBe('assault')
    auto.dispose()
    const reload = createDefenseController()
    reload.configurePersistence(disk, 'auto')
    expect(reload.getView().commander).toBe('cruise')
    reload.dispose()
  })

  it('存储配额耗尽或坏 JSON 不影响建造与战斗', () => {
    const c = createDefenseController()
    c.configurePersistence(
      {
        getItem: () => '{bad',
        setItem: () => {
          throw new Error('quota')
        },
      },
      'broken',
    )
    expect(() => {
      c.command({ type: 'arm', chain: 'shot' })
      c.select('bay-1')
      c.command({ type: 'hurry' })
      c.step(0.5)
      c.dispose()
    }).not.toThrow()
  })
})

it('复制和删除乐园时，独立海防检查点跟随本机槽位', async () => {
  const { copyDefenseCheckpoint, deleteDefenseCheckpoint } = await import('./defenseSave')
  const disk = storage()
  disk.setItem(defenseStorageKey('source'), JSON.stringify(new DefenseSim(PADS).save()))
  copyDefenseCheckpoint(disk, 'source', 'copy')
  expect(disk.getItem(defenseStorageKey('copy'))).toBe(disk.getItem(defenseStorageKey('source')))
  deleteDefenseCheckpoint(
    {
      removeItem: (key) => {
        disk.values.delete(key)
      },
    },
    'source',
  )
  expect(disk.getItem(defenseStorageKey('source'))).toBeNull()
  expect(disk.getItem(defenseStorageKey('copy'))).not.toBeNull()
})
