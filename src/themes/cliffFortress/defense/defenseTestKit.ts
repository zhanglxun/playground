import { TIERS, canBuildOn, type ChainId, type TierId } from './defenseData'
import { PADS } from './defensePads'
import { DefenseSim } from './defenseSim'

/** 直接把一座某级的工事放到位上（绕过建造流程，测数值用）。 */
export function place(sim: DefenseSim, padId: string, kind: TierId): void {
  const def = TIERS[kind]
  sim.state.towers.set(padId, {
    padId,
    kind,
    hp: def.hp,
    maxHp: def.hp,
    state: 'ok',
    cooldown: 0,
    angle: 0,
    recoil: 0,
  })
}

export type Strategy = 'none' | 'arrows' | 'oneChain' | 'smart'

/**
 * 四种「玩家」跑完整战役（无头、确定性）：
 * - none：一座都不建。
 * - arrows：只造一级箭塔，按登陆口轮流铺，不升级。
 * - oneChain：只走射击链（建塔 + 升级），不碰别的链。
 * - smart：看母船的目标登陆口布防，射击 / 炮击 / 重击三条链轮着建，钱多了升级，废墟先重建，
 *   塔够多以后在拦截位立木栅。
 */
export function playCampaign(strategy: Strategy, limitSeconds = 3600) {
  const sim = new DefenseSim(PADS)
  const near = (gid: string) => {
    const g = sim.map.gates.find((x) => x.id === gid)!
    return PADS.filter((p) => Math.hypot(g.x - p.x, g.z - p.z) < 26).sort(
      (a, b) => Math.hypot(g.x - a.x, g.z - a.z) - Math.hypot(g.x - b.x, g.z - b.z),
    )
  }
  const chains: ChainId[] = strategy === 'smart' ? ['artillery', 'heavy', 'shot'] : ['shot']
  const upgrades = strategy === 'smart' || strategy === 'oneChain'
  let t = 0
  let round = 0
  for (; t < limitSeconds && sim.state.phase === 'play'; t += 0.05) {
    if (strategy !== 'none') {
      const c = sim.state.commander
      for (const tower of sim.state.towers.values())
        if (tower.state === 'ruin') sim.rebuild(tower.padId)
      const attack = (gid: string) =>
        near(gid).filter((p) => p.site !== 'block' && sim.state.towers.has(p.id)).length
      const targets = new Set(c.prongs.map((p) => p.gate))
      const order = sim.map.gates
        .filter((g) => g.act <= sim.act)
        .sort(
          (a, b) =>
            (targets.has(a.id) ? -100 : 0) +
            attack(a.id) -
            ((targets.has(b.id) ? -100 : 0) + attack(b.id)),
        )
      let built = false
      // 铺得差不多了（塔位够三座）就先升级再扩建：升级比新建划算，也不会把炮位铺得太薄。
      const total = [...sim.state.towers.values()].filter((x) => x.state === 'ok').length
      if (strategy === 'smart' && total >= 5 && sim.state.coins > 100)
        for (const gid of targets) {
          for (const p of near(gid))
            if (sim.state.towers.has(p.id) && sim.upgrade(p.id).ok) {
              built = true
              break
            }
          if (built) break
        }
      if (!built)
        for (const g of order) {
          if (strategy === 'smart' && attack(g.id) >= 3 && !targets.has(g.id)) continue
          // 轮着挑链：每次建造换一条，三条链都铺开。
          for (let k = 0; k < chains.length && !built; k++) {
            const chain = chains[(round + k) % chains.length]!
            const free = near(g.id).find(
              (p) => !sim.state.towers.has(p.id) && canBuildOn(chain, p.site),
            )
            if (free && sim.build(free.id, chain).ok) {
              built = true
              round++
            }
          }
          if (built) break
        }
      if (!built && strategy === 'smart' && sim.state.coins > 120)
        for (const g of sim.map.gates) {
          const free = near(g.id).find((p) => p.site === 'block' && !sim.state.towers.has(p.id))
          if (free && attack(g.id) >= 2 && sim.build(free.id, 'works').ok) {
            built = true
            break
          }
        }
      if (!built && upgrades)
        for (const gid of targets)
          for (const p of near(gid)) if (sim.state.towers.has(p.id) && sim.upgrade(p.id).ok) break
    }
    sim.step(0.05)
  }
  return { sim, seconds: t }
}
