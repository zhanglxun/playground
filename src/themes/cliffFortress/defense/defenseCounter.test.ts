import { describe, expect, it } from 'vitest'
import {
  ARMOR_CLASSES,
  CHAIN_LIST,
  DAMAGE_MATRIX,
  DAMAGE_TYPES,
  ENEMIES,
  MARINE_ACT,
  STRUCTURE_MATRIX,
  TIERS,
  TIER_LIST,
  damageMultiplier,
  structureMultiplier,
  type ArmorClass,
  type DamageType,
  type TierId,
} from './defenseData'
import { PADS, groundPadById } from './defensePads'
import { DefenseSim, type Enemy } from './defenseSim'
import { place } from './defenseTestKit'
import { TP, cellsNear } from './defenseTestPads'
import { marchRoute } from './defenseMarch'
import { buildRoute, routePose } from './routes'

/** 停在 bay-1 旁、不动的靶子；`ahead` 越大表示沿航线走得越远（旧规则会优先打它）。 */
function target(kind: Enemy['kind'], id: number, ahead = 0): Enemy {
  const pad = groundPadById(TP['bay-1'])!
  return {
    id,
    kind,
    route: buildRoute(`still-${id}`, [
      [pad.x + 14 - ahead - 1, pad.z],
      [pad.x + 14, pad.z],
    ]),
    s: ahead,
    hp: 1e5,
    maxHp: 1e5,
    speed: 0,
    lat: 0,
    phase: 0,
    landed: false,
    landTimer: 100,
    flash: 0,
    alive: true,
    sink: 0,
    gunCooldown: 1e9,
    role: 'assault',
    prong: 0,
    wait: 0,
  }
}

/** 一座 `kind` 工事对着一组靶子打 `seconds` 秒，返回每个靶子掉的耐久。 */
function shoot(kind: TierId, enemies: Enemy[], seconds = 6): number[] {
  const sim = new DefenseSim(PADS)
  sim.state.commander.act = 3
  place(sim, TP['bay-1'], kind)
  sim.state.enemies.push(...enemies)
  for (let t = 0; t < seconds; t += 0.05) sim.step(0.05)
  return enemies.map((e) => 1e5 - e.hp)
}

describe('克制矩阵（1.18.3 §3.2 / §3.4）', () => {
  const types = Object.keys(DAMAGE_MATRIX) as DamageType[]
  const armors = Object.keys(ARMOR_CLASSES) as ArmorClass[]

  it('每格都在 (0, 1.5]：软克制，永不为零；每种伤害、护甲都有名字和图标', () => {
    for (const t of types) {
      expect(DAMAGE_TYPES[t].icon).toBeTruthy()
      for (const a of armors) {
        expect(damageMultiplier(t, a), `${t}→${a}`).toBeGreaterThan(0)
        expect(damageMultiplier(t, a), `${t}→${a}`).toBeLessThanOrEqual(1.5)
      }
      for (const m of ['wood', 'stone', 'concrete'] as const) {
        expect(structureMultiplier(t, m)).toBeGreaterThan(0)
        expect(structureMultiplier(t, m)).toBeLessThanOrEqual(1.5)
      }
    }
  })

  it('基本环：穿刺克轻型、铁甲克穿刺、穿甲克铁甲；火焰克木盾与飞行；破片只克飞行', () => {
    const best = (t: DamageType) =>
      armors.reduce((a, b) => (DAMAGE_MATRIX[t][b] > DAMAGE_MATRIX[t][a] ? b : a))
    expect(best('pierce')).toBe('light')
    expect(best('ap')).toBe('plate')
    expect(best('fire')).toBe('shield')
    expect(best('flak')).toBe('flyer')
    expect(DAMAGE_MATRIX.pierce.plate).toBeLessThan(DAMAGE_MATRIX.pierce.shield)
    expect(DAMAGE_MATRIX.blast.shield).toBeGreaterThan(DAMAGE_MATRIX.blast.plate)
    expect(DAMAGE_MATRIX.ap.colossus).toBeGreaterThan(1)
  })

  it('海盗打工事：火克木构、爆破克石构、穿甲克钢混；箭与枪弹对建筑都打折', () => {
    expect(STRUCTURE_MATRIX.fire.wood).toBeGreaterThan(1)
    expect(STRUCTURE_MATRIX.blast.stone).toBeGreaterThan(1)
    expect(STRUCTURE_MATRIX.ap.concrete).toBeGreaterThan(1)
    for (const m of ['wood', 'stone', 'concrete'] as const)
      expect(STRUCTURE_MATRIX.pierce[m]).toBeLessThan(1)
  })
})

describe('标签', () => {
  it('链内伤害类型不变（升级只变强，不改它克谁）；开火的级都有够得着的域，不开火的没有', () => {
    for (const chain of CHAIN_LIST) {
      const armed = chain.tiers.filter((t) => t.weapon)
      expect(new Set(armed.map((t) => t.damageType)).size, chain.id).toBeLessThanOrEqual(1)
      for (const t of chain.tiers) {
        if (t.weapon) {
          expect(t.damageType, t.id).not.toBeNull()
          expect(t.targets.length, t.id).toBeGreaterThan(0)
        } else {
          expect(t.damageType, t.id).toBeNull()
          expect(t.targets, t.id).toEqual([])
        }
      }
    }
    expect(TIERS.arrow.damageType).toBe('pierce')
    expect(TIERS.cannon.damageType).toBe('blast')
    expect(TIERS.mortar.damageType).toBe('ap')
    expect(TIERS.flak.targets).toEqual(['air'])
    expect(TIERS.asm.targets).toEqual(['surface'])
  })

  it('材质按级：一、二级木构，三级石构，四级钢混；石墙是石构', () => {
    for (const t of TIER_LIST) {
      if (t.id === 'stonewall') continue
      expect(t.material, t.id).toBe(t.tier <= 2 ? 'wood' : t.tier === 3 ? 'stone' : 'concrete')
    }
    expect(TIERS.stonewall.material).toBe('stone')
  })

  it('每种敌人都有作战域、护甲类型和自己的伤害类型；登陆兵在陆地、R1 三幕都是轻型', () => {
    for (const e of Object.values(ENEMIES)) {
      expect(['surface', 'ground', 'air', 'sub']).toContain(e.domain)
      expect(ARMOR_CLASSES[e.armorClass]).toBeDefined()
      expect(DAMAGE_TYPES[e.damageType]).toBeDefined()
      expect(e.domain === 'ground').toBe(!!e.ground)
    }
    expect(ENEMIES.transport.armorClass).toBe('plate')
    expect(ENEMIES.longboat.armorClass).toBe('shield')
    for (const act of [1, 2, 3] as const) expect(MARINE_ACT[act].armorClass).toBe('light')
  })
})

describe('结算与索敌', () => {
  it('同一座工事打不同护甲：伤害正好差矩阵里的倍率', () => {
    const [light] = shoot('arrow', [target('skiff', 1)])
    const [shield] = shoot('arrow', [target('longboat', 1)])
    const [plate] = shoot('arrow', [target('transport', 1)])
    expect(light).toBeGreaterThan(0)
    expect(shield! / light!).toBeCloseTo(DAMAGE_MATRIX.pierce.shield / DAMAGE_MATRIX.pierce.light)
    expect(plate! / light!).toBeCloseTo(DAMAGE_MATRIX.pierce.plate / DAMAGE_MATRIX.pierce.light)
    // 穿甲反过来：打铁甲是打轻型的两倍。
    const [apLight] = shoot('coastal', [target('skiff', 1)], 10)
    const [apPlate] = shoot('coastal', [target('transport', 1)], 10)
    expect(apPlate! / apLight!).toBeCloseTo(DAMAGE_MATRIX.ap.plate / DAMAGE_MATRIX.ap.light)
  })

  it('射击链升级不再是降级：机枪阵地打登陆兵和打装甲船都不比火枪塔差', () => {
    const marine = () => shoot('machinegun', [target('marine', 1)])[0]!
    expect(marine()).toBeGreaterThan(shoot('musket', [target('marine', 1)])[0]!)
    expect(shoot('machinegun', [target('transport', 1)])[0]!).toBeGreaterThan(
      shoot('musket', [target('transport', 1)])[0]!,
    )
  })

  it('目标优先级：重击链先打铁甲，射击链先打轻型，都不管谁走得更远', () => {
    // 划艇走得更远（旧规则会打它），运输船在后面。
    const heavy = shoot('ballista', [target('skiff', 1, 6), target('transport', 2, 0)], 8)
    expect(heavy[0]).toBe(0)
    expect(heavy[1]).toBeGreaterThan(0)
    const shot = shoot('arrow', [target('transport', 1, 6), target('skiff', 2, 0)])
    expect(shot[0]).toBe(0)
    expect(shot[1]).toBeGreaterThan(0)
    // 没有偏好的目标时照旧打走得最远的。
    const same = shoot('arrow', [target('skiff', 1, 0), target('skiff', 2, 6)])
    expect(same[0]).toBe(0)
    expect(same[1]).toBeGreaterThan(0)
  })

  it('作战域：重击链不打陆地上的登陆兵；射击链、炮击链打得到', () => {
    expect(shoot('coastal', [target('marine', 1)], 10)[0]).toBe(0)
    expect(shoot('arrow', [target('marine', 1)])[0]).toBeGreaterThan(0)
    expect(shoot('cannon', [target('marine', 1)], 10)[0]).toBeGreaterThan(0)
    // 防空链现在还没有空中目标：对海面、陆地都不开火。
    expect(shoot('flak', [target('skiff', 1), target('marine', 2)])).toEqual([0, 0])
  })

  it('海盗的箭打木构工事只算一半、打石构四分之一', () => {
    const hit = (kind: TierId) => {
      const sim = new DefenseSim(PADS)
      sim.state.commander.act = 3
      place(sim, TP['bay-1'], kind)
      const tower = sim.state.towers.get(TP['bay-1'])!
      // 不让它还手，只看挨打。
      tower.cooldown = 1e9
      const skiff = target('skiff', 1)
      skiff.gunCooldown = 0
      sim.state.enemies.push(skiff)
      const before = tower.hp
      for (let t = 0; t < 2 && tower.hp === before; t += 0.05) sim.step(0.05)
      return before - tower.hp
    }
    const arrow = ENEMIES.skiff.gun!.damage
    expect(hit('arrow')).toBeCloseTo(arrow * STRUCTURE_MATRIX.pierce.wood)
    expect(hit('musket')).toBeCloseTo(arrow * STRUCTURE_MATRIX.pierce.stone)
    expect(hit('machinegun')).toBeCloseTo(arrow * STRUCTURE_MATRIX.pierce.concrete)
  })
})

describe('登陆口的防守画像（指挥官 R2 起按缺口选战术）', () => {
  it('按维度分开：只有箭塔 → 对轻型强、对铁甲弱；加重击链只补铁甲、不补陆地；木栅记在障碍上', () => {
    const sim = new DefenseSim(PADS)
    sim.state.commander.act = 3
    const corridor = sim.map.corridors.find((c) => c.gate === sim.map.gates[0]!.id)!
    const empty = sim.defenseProfile(corridor)
    expect(empty).toEqual({ light: 0, shield: 0, plate: 0, ground: 0, air: 0, block: 0, recon: 0 })
    const gate = sim.map.gates[0]!
    const spots = cellsNear(gate.x, gate.z, 4, PADS)
    place(sim, spots[0]!.id, 'arrow')
    const arrows = sim.defenseProfile(corridor)
    expect(arrows.light).toBeGreaterThan(0)
    expect(arrows.plate / arrows.light).toBeCloseTo(
      DAMAGE_MATRIX.pierce.plate / DAMAGE_MATRIX.pierce.light,
    )
    expect(arrows.air).toBe(0)
    place(sim, spots[1]!.id, 'coastal')
    const mixed = sim.defenseProfile(corridor)
    expect(mixed.plate).toBeGreaterThan(arrows.plate * 3)
    expect(mixed.ground).toBeCloseTo(arrows.ground)
    // 木栅压在行军路旁（路线中点最近的空地）。
    const march = marchRoute(gate)
    const mid = routePose(march, march.length / 2)
    place(sim, cellsNear(mid.x, mid.z, 1, [...PADS, ...spots])[0]!.id, 'palisade')
    place(sim, spots[3]!.id, 'beacon')
    const full = sim.defenseProfile(corridor)
    expect(full.block).toBe(TIERS.palisade.block!.slow)
    expect(full.recon).toBe(TIERS.beacon.aura!.range)
  })
})
