import { TP } from './defenseTestPads'
import { describe, expect, it } from 'vitest'
import { DefenseSim } from './defenseSim'
import { createDefenseController } from './defenseController'
import { PADS } from './defensePads'
import { defenseStorageKey } from './defenseSave'
import { startAct } from './defenseTestKit'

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

describe('海防检查点（v4）', () => {
  it('幕、进攻次数、金币、三级工事和废墟往返；数据副本互不污染', () => {
    const a = new DefenseSim(PADS)
    a.state.commander.act = 3
    a.state.commander.assault = 2
    a.state.commander.totalAssaults = 13
    a.state.commander.tension = 0.3
    a.state.coins = 2000
    startAct(a)
    a.build(TP['bay-1'], 'artillery')
    a.upgrade(TP['bay-1'])
    a.upgrade(TP['bay-1'])
    a.upgrade(TP['bay-1'])
    a.build('fort-1', 'shot')
    a.upgrade('fort-1')
    a.upgrade('fort-1')
    a.upgrade('fort-1')
    a.state.towers.get('fort-1')!.state = 'ruin'
    a.state.towers.get('fort-1')!.hp = 0
    a.state.best = 32
    const save = a.save(),
      b = new DefenseSim(PADS)
    expect(save.version).toBe(4)
    expect(b.restore(save)).toBe(true)
    expect(b.save()).toEqual(save)
    expect(b.state.commander).toMatchObject({ act: 3, assault: 2, phase: 'cruise' })
    save.towers[0]!.hp = 1
    expect(b.state.towers.get(TP['bay-1'])!.hp).toBeGreaterThan(1)
  })

  it('进攻中退出与失守重试，都回到这次集结之前；迎战奖励不重复发', () => {
    const a = startAct(new DefenseSim(PADS))
    a.build(TP['bay-1'])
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

  it('整备期（开局 / 过幕后）存的档读回来仍是整备期；两次进攻之间的档读回来不进整备期', () => {
    const a = new DefenseSim(PADS)
    expect(a.state.commander.phase).toBe('prep')
    const prepSave = a.save()
    expect(prepSave.prep).toBe(true)
    const b = new DefenseSim(PADS)
    expect(b.restore(JSON.parse(JSON.stringify(prepSave)))).toBe(true)
    expect(b.state.commander).toMatchObject({ phase: 'prep', act: 1 })
    startAct(b)
    const between = b.save()
    expect(between.prep).toBeUndefined()
    const c = new DefenseSim(PADS)
    expect(c.restore(between)).toBe(true)
    expect(c.state.commander.phase).toBe('cruise')
  })

  it('过幕之后进入整备期：母船待命、没有倒计时，启航才开始下一幕；包、车、艇不存档', () => {
    const a = startAct(new DefenseSim(PADS))
    a.state.commander.assault = 5
    a.state.commander.phase = 'assault'
    a.state.commander.prongs = []
    a.step(0.1)
    expect(a.state.commander).toMatchObject({ phase: 'prep', act: 2, assault: 0 })
    a.step(30)
    expect(a.state.commander.phase).toBe('prep')
    expect(Object.keys(a.save())).not.toContain('packs')
    expect(a.startAct().ok).toBe(true)
    expect(a.state.commander.phase).toBe('cruise')
  })

  it('旧 v3 存档（没有 prep / salvaged 字段）照常可读；打捞记录按幕往返', () => {
    const a = startAct(new DefenseSim(PADS))
    a.state.logistics.wrecks[0]!.done = true
    a.state.logistics.wrecks[2]!.done = true
    const save = a.save()
    expect(save.salvaged).toEqual([0, 2])
    const b = new DefenseSim(PADS)
    expect(b.restore(JSON.parse(JSON.stringify(save)))).toBe(true)
    expect(b.state.logistics.wrecks.filter((w) => w.done).map((w) => w.id)).toEqual([0, 2])
    const { salvaged: _s, prep: _p, ...legacy } = save as typeof save & { prep?: true }
    void _s
    void _p
    const c = new DefenseSim(PADS)
    expect(c.restore(legacy)).toBe(true)
    expect(c.state.logistics.wrecks.every((w) => !w.done)).toBe(true)
    expect(c.restore({ ...legacy, salvaged: ['x'] })).toBe(true)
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
    const v2 = (act: number, kind: string, level: number, padId = TP['bay-1']) => ({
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
      return sim.state.towers.get(TP['bay-1'])!.kind
    }
    expect(load(v2(2, 'arrow', 3))).toBe('musket')
    expect(load(v2(1, 'arrow', 3))).toBe('repeater')
    expect(load(v2(2, 'cannon', 1))).toBe('cannon')
    expect(load(v2(3, 'machinegun', 1))).toBe('machinegun')
    expect(load(v2(1, 'ballista', 1))).toBe('ballista')
  })

  it('缺省/损坏/NaN/重复炮位/跨时代工事不覆盖当前局', () => {
    const sim = new DefenseSim(PADS)
    sim.build(TP['bay-1'])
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
    a.select(TP['bay-1'])
    const coins = a.getView().coins
    a.dispose()
    const b = createDefenseController()
    b.configurePersistence(disk, 'user:alice:slot-a')
    expect(b.getView()).toMatchObject({ phase: 'play', act: 1, coins })
    b.select(TP['bay-1'])
    expect(b.getView().selected?.status).toBe('ok')
    const other = createDefenseController()
    other.configurePersistence(disk, 'user:bob:slot-a')
    other.select(TP['bay-1'])
    expect(other.getView().selected?.status).toBe('empty')
    expect(defenseStorageKey('user:alice:slot-a')).not.toBe(defenseStorageKey('user:bob:slot-a'))
    b.dispose()
    other.dispose()
    const auto = createDefenseController()
    auto.configurePersistence(disk, 'auto')
    auto.command({ type: 'startAct' })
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
      c.select(TP['bay-1'])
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
