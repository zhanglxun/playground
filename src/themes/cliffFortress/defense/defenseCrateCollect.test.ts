import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { ECONOMY } from './defenseData'
import { createDefenseController } from './defenseController'
import { dropLoot } from './defenseLogistics'
import { PADS } from './defensePads'
import { DefenseSim } from './defenseSim'

/** 在 (x, z) 放一只价值确定的战利品箱，返回它。 */
function drop(sim: DefenseSim, x = 10, z = 10) {
  const crate = dropLoot(sim.state.logistics, 1, 'transport', 100, x, z)
  expect(crate).not.toBeNull()
  return crate!
}

function stepSeconds(sim: DefenseSim, seconds: number) {
  for (let i = 0; i < seconds * 20; i++) sim.step(0.05)
}

describe('点海上的战利品箱', () => {
  it('非战斗阶段点中：入账一次、箱子消失、记作打捞收入', () => {
    for (const phase of ['prep', 'cruise', 'retreat'] as const) {
      const sim = new DefenseSim(PADS)
      sim.state.commander.phase = phase
      sim.state.commander.timer = 1e6
      const crate = drop(sim)
      const before = sim.state.coins
      expect(sim.canCollectCrates()).toBe(true)
      expect(sim.collectCrate(crate.id)).toEqual({ ok: true })
      expect(sim.state.coins).toBe(before + crate.value)
      expect(sim.state.income.salvage).toBe(crate.value)
      expect(sim.state.logistics.crates).toHaveLength(0)
      // 只能收一次。
      expect(sim.collectCrate(crate.id).ok).toBe(false)
      expect(sim.state.coins).toBe(before + crate.value)
    }
  })

  it('战斗阶段不能点：给出原因，箱子和钱都不动', () => {
    for (const phase of ['muster', 'assault'] as const) {
      const sim = new DefenseSim(PADS)
      sim.state.commander.phase = phase
      const crate = drop(sim)
      const before = sim.state.coins
      expect(sim.canCollectCrates()).toBe(false)
      const r = sim.collectCrate(crate.id)
      expect(r.ok).toBe(false)
      expect(sim.state.coins).toBe(before)
      expect(sim.state.logistics.crates).toHaveLength(1)
    }
  })

  it('点不存在 / 已过期的箱子不入账', () => {
    const sim = new DefenseSim(PADS)
    sim.state.commander.phase = 'cruise'
    const before = sim.state.coins
    expect(sim.collectCrate(999).ok).toBe(false)
    expect(sim.state.coins).toBe(before)
  })
})

describe('战斗期暂停战利品箱老化', () => {
  it('集结（战斗）阶段箱子不老，回到巡航后继续计时直到过期', () => {
    const sim = new DefenseSim(PADS)
    sim.state.commander.phase = 'muster'
    sim.state.commander.timer = 1e6
    const crate = drop(sim)
    stepSeconds(sim, 30)
    expect(crate.age).toBe(0)
    sim.state.commander.phase = 'cruise'
    stepSeconds(sim, 10)
    expect(crate.age).toBeGreaterThan(9)
    stepSeconds(sim, ECONOMY.loot.life)
    expect(sim.state.logistics.crates).toHaveLength(0)
  })

  it('整备期同样不老（沿用原规则）', () => {
    const sim = new DefenseSim(PADS)
    sim.state.commander.phase = 'prep'
    const crate = drop(sim)
    stepSeconds(sim, 20)
    expect(crate.age).toBe(0)
  })
})

describe('控制器：射线拾取与指令', () => {
  it('射线对准水面上的箱子能点中，偏出半径点不中', () => {
    const c = createDefenseController()
    const crate = dropLoot(c.sim.state.logistics, 1, 'transport', 100, 12, -8)!
    const down = new THREE.Vector3(0, -1, 0)
    expect(c.pickCrate(new THREE.Ray(new THREE.Vector3(12, 30, -8), down))).toBe(crate.id)
    expect(
      c.pickCrate(new THREE.Ray(new THREE.Vector3(12 + ECONOMY.loot.pickRadius + 1, 30, -8), down)),
    ).toBeNull()
    c.dispose()
  })

  it('collectCrate 指令：非战斗阶段入账，战斗阶段给出提示', () => {
    const c = createDefenseController()
    c.sim.state.commander.phase = 'cruise'
    const crate = dropLoot(c.sim.state.logistics, 1, 'transport', 100, 12, -8)!
    const before = c.sim.state.coins
    c.command({ type: 'collectCrate', id: crate.id })
    expect(c.sim.state.coins).toBe(before + crate.value)
    c.sim.state.commander.phase = 'assault'
    const crate2 = dropLoot(c.sim.state.logistics, 2, 'transport', 100, 12, -8)!
    c.command({ type: 'collectCrate', id: crate2.id })
    expect(c.sim.state.logistics.crates).toHaveLength(1)
    expect(c.getView().message).toContain('等打退了再去捞')
    c.dispose()
  })
})
