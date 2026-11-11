import {
  INCOME_SOURCES,
  type PadDef,
  TIERS,
  canBuildOn,
  type ChainId,
  type IncomeSource,
  type TierId,
} from './defenseData'
import { GROUND_SPACING, PADS, buildableCells } from './defensePads'
import { shedSpots as shedSpotsShared } from './defenseTestPads'
import { marchRoadDistance, marchRoute } from './defenseMarch'
import { routePose } from './routes'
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

/** 把整备期跳过去（旧测试大多假定一开局就在巡航）。 */
export function startAct(sim: DefenseSim): DefenseSim {
  if (sim.state.commander.phase === 'prep') sim.startAct()
  return sim
}

/** 余钱升级时的链优先级：重击 > 炮击 > 射击（射击链被压低之后不再是首选）。 */
const CHAIN_RANK: Record<string, number> = { heavy: 0, artillery: 1, shot: 2, works: 3 }

export type Strategy =
  'none' | 'arrows' | 'oneChain' | 'heavyOnly' | 'smart' | 'noAir' | 'gunsOnly' | 'logisticsOnly'

/** 战斗来源：击沉赏金、打退奖励、过幕奖励、零登陆加成、提前迎战。 */
export const COMBAT_SOURCES: readonly IncomeSource[] = [
  'bounty',
  'assault',
  'act',
  'zeroLanding',
  'hurry',
]

/** 各来源占总收入的比例（0–1）。 */
export function incomeShares(sim: DefenseSim): {
  total: number
  combat: number
  passiveAndPack: number
  salvage: number
  bySource: Record<IncomeSource, number>
} {
  const by = sim.state.income
  const total = INCOME_SOURCES.reduce((n, k) => n + by[k], 0) || 1
  const sum = (keys: readonly IncomeSource[]) => keys.reduce((n, k) => n + by[k], 0) / total
  return {
    total,
    combat: sum(COMBAT_SOURCES),
    passiveAndPack: sum(['passive', 'pack']),
    salvage: sum(['salvage']),
    bySource: { ...by },
  }
}

/**
 * 玩家「画像」跑完整战役（无头、确定性）：
 * - none：一座都不建。
 * - arrows：只造一级箭塔，按登陆口轮流铺，不升级。
 * - oneChain：只走射击链（建塔 + 升级），不碰别的链。
 * - heavyOnly：只走重击链（建塔 + 升级）。重击链打不到陆地，兵上岸就没人管（1.18.3：没有万能链）。
 * - smart：看母船的目标登陆口布防，射击 / 炮击 / 重击三条链轮着建，钱多了升级，废墟先重建，
 *   塔够多以后在拦截位立木栅；并按炮位数量逐步建补给站与码头、升级后勤（补给包、战利品由车和艇自动收，
 *   机器人不点包）。
 * - noAir：同 smart，但一座防空也不造（1.18.3 R2 的对照：不造防空要吃空袭的亏）。
 * - gunsOnly：同 smart，但一座后勤也不造（对照用）。
 * - logisticsOnly：只造后勤（补给站、码头及其升级），不造一座炮。
 *
 * 整备期里机器人先把能做的都做完，再点「启航」；整备期不计入 `seconds`（真人想等多久都行）。
 */
export function playCampaign(
  strategy: Strategy,
  limitSeconds = 3600,
  /** 每个子步之后调用（调参时打印时间线用）。 */
  probe?: (sim: DefenseSim, seconds: number) => void,
) {
  const sim = new DefenseSim(PADS, undefined, { starterShed: true })
  /**
   * 这个登陆口「守得到」的位：离船泊位或登陆兵行军路线 ≤ 24 的固定位 + 地面位。地面位是全图可建格，
   * 机器人按固定的规矩选址（确定性）：泊位一侧与行军路线一侧交替，按离目标远近排，
   * 并互相拉开 `GROUND_SPACING`（排成一份有限的清单，免得每次都扫几百格）。
   */
  const nearCache = new Map<string, PadDef[]>()
  const near = (gid: string) => {
    const cached = nearCache.get(gid)
    if (cached) return cached
    const g = sim.map.gates.find((x) => x.id === gid)!
    const route = marchRoute(g)
    const pts: [number, number][] = []
    for (let d = 0; d <= route.length; d += 3) {
      const p = routePose(route, d)
      pts.push([p.x, p.z])
    }
    const toMooring = (p: { x: number; z: number }) => Math.hypot(g.x - p.x, g.z - p.z)
    const toRoute = (p: { x: number; z: number }) =>
      Math.min(...pts.map(([x, z]) => Math.hypot(x - p.x, z - p.z)))
    const cells = buildableCells()
    const spaced = (list: readonly PadDef[], key: (p: PadDef) => number, max: number) => {
      const sorted = list.filter((p) => key(p) <= 24).sort((a, b) => key(a) - key(b))
      const out: PadDef[] = []
      for (const p of sorted) {
        if (out.length >= max) break
        if (out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= GROUND_SPACING + 0.5)) out.push(p)
      }
      return out
    }
    const mooring = spaced([...PADS, ...cells], toMooring, 24)
    const march = spaced([...PADS, ...cells], toRoute, 24)
    const out: PadDef[] = []
    for (let i = 0; i < Math.max(mooring.length, march.length); i++)
      for (const p of [mooring[i], march[i]]) if (p && !out.includes(p)) out.push(p)
    nearCache.set(gid, out)
    return out
  }
  const airCache = new Map<string, PadDef[]>()
  const airSpots = (gid: string) => {
    let list = airCache.get(gid)
    if (!list) {
      const g = sim.map.gates.find((x) => x.id === gid)!
      const d = (p: PadDef) => Math.hypot(g.x - p.x, g.z - p.z)
      list = [...PADS, ...buildableCells()].filter((p) => d(p) <= 32).sort((p, q) => d(p) - d(q))
      airCache.set(gid, list)
    }
    return list
  }
  const gunSite = (p: { site: string }) => p.site === 'tower' || p.site === 'ground'
  const careful = strategy === 'smart' || strategy === 'gunsOnly' || strategy === 'noAir'
  const chains: ChainId[] = careful
    ? ['artillery', 'heavy', 'shot']
    : strategy === 'heavyOnly'
      ? ['heavy']
      : ['shot']
  const upgrades = careful || strategy === 'oneChain' || strategy === 'heavyOnly'
  const logistics = strategy === 'smart' || strategy === 'noAir' || strategy === 'logisticsOnly'
  let round = 0

  const attack = (gid: string) =>
    near(gid).filter((p) => gunSite(p) && sim.state.towers.has(p.id)).length
  /** 每个已开放的登陆口都有 ≥ 3 座炮：认真的玩家先把口子守住，再考虑后勤。 */
  const gatesCovered = () =>
    sim.map.gates.filter((g) => g.act <= sim.act).every((g) => attack(g.id) >= 3)

  const shedSpots = shedSpotsShared

  const ownedOf = (chain: ChainId) =>
    [...sim.state.towers.values()].filter((t) => TIERS[t.kind].chain === chain)
  const guns = () =>
    [...sim.state.towers.values()].filter(
      (t) => t.state === 'ok' && !['supply', 'harbor'].includes(TIERS[t.kind].chain),
    ).length

  /** 后勤：按炮位数量逐步铺开（logisticsOnly 一路铺满）。返回有没有花钱。 */
  const buildLogistics = (): boolean => {
    if ((strategy === 'smart' || strategy === 'noAir') && !gatesCovered()) return false
    const g = strategy === 'logisticsOnly' ? 99 : guns()
    const wantSheds = g >= 14 ? 4 : g >= 12 ? 3 : g >= 9 ? 2 : g >= 6 ? 1 : 0
    const wantPier = g >= 6
    const reserve = strategy === 'logisticsOnly' ? 0 : 40
    const sheds = shedSpots()
    const owned = sheds.filter((p) => sim.state.towers.has(p.id)).length
    if (owned < wantSheds) {
      const free = sheds.find((p) => !sim.state.towers.has(p.id))
      if (free && sim.state.coins >= TIERS.shed.cost + reserve && sim.build(free.id, 'supply').ok)
        return true
    }
    const dock = PADS.find((p) => p.site === 'dock')!
    if (wantPier && !sim.state.towers.has(dock.id))
      if (sim.state.coins >= TIERS.pier.cost + reserve && sim.build(dock.id, 'harbor').ok)
        return true
    // 升级后勤：有余钱、炮位够多时才升（升级比新建划算）。
    if (g >= 8)
      for (const chain of ['supply', 'harbor'] as const)
        for (const t of ownedOf(chain)) {
          const next = sim.upgradeTarget(t.padId)
          if (
            t.state === 'ok' &&
            next &&
            sim.state.coins >= next.cost + (strategy === 'logisticsOnly' ? 0 : 150) &&
            sim.upgrade(t.padId).ok
          )
            return true
        }
    return false
  }

  /** 做一件事（建造 / 升级 / 重建），返回有没有做成。 */
  const decide = (): boolean => {
    const c = sim.state.commander
    let rebuilt = false
    for (const tower of sim.state.towers.values())
      if (tower.state === 'ruin' && sim.rebuild(tower.padId).ok) rebuilt = true
    if (rebuilt) return true
    if (strategy === 'logisticsOnly') return buildLogistics()
    const targets = new Set(c.prongs.map((p) => p.gate))
    const order = sim.map.gates
      .filter((g) => g.act <= sim.act)
      .sort(
        (a, b) =>
          (targets.has(a.id) ? -100 : 0) +
          attack(a.id) -
          ((targets.has(b.id) ? -100 : 0) + attack(b.id)),
      )
    // 防空：第一幕第三次进攻起每个登陆口一座（幕末有风筝），第三幕两座（气球多了）；
    // 建在登陆口附近，重炮挨炸之前把来袭的打下来。
    if (careful && strategy !== 'noAir' && gatesCovered()) {
      const want = sim.act === 1 ? (c.assault >= 2 ? 1 : 0) : sim.act === 2 ? 1 : 2
      for (const g of order) {
        const have = airSpots(g.id).filter((p) => {
          const t = sim.state.towers.get(p.id)
          return t && TIERS[t.kind].chain === 'air'
        }).length
        if (have >= want) continue
        // 防空要罩得住挨炸的重炮：和炮放在一起（实测放到外圈就够不着悬停在重炮头顶的气球）。
        // 近处的位多半已经被炮占满，所以防空的候选放宽到登陆口 32 米内的任何可建格。
        const free = airSpots(g.id).find(
          (p) =>
            !sim.state.towers.has(p.id) &&
            canBuildOn('air', p.site) &&
            sim.placementProblem(p.id) === null,
        )
        if (free && sim.build(free.id, 'air').ok) return true
      }
    }
    // 后勤排在防空之后：空袭会炸掉重炮，先把天上的口子堵上再攒钱。
    if (logistics && buildLogistics()) return true
    // 铺得差不多了（塔位够三座）就先升级再扩建：升级比新建划算，也不会把炮位铺得太薄。
    const total = guns()
    if (careful && total >= 5 && sim.state.coins > 100)
      for (const gid of targets)
        for (const p of near(gid))
          if (gunSite(p) && sim.state.towers.has(p.id) && sim.upgrade(p.id).ok) return true
    for (const g of order) {
      if (careful && attack(g.id) >= 3 && !targets.has(g.id)) continue
      // 轮着挑链：每次建造换一条，三条链都铺开。
      for (let k = 0; k < chains.length; k++) {
        const chain = chains[(round + k) % chains.length]!
        const free = near(g.id).find(
          (p) =>
            !sim.state.towers.has(p.id) &&
            canBuildOn(chain, p.site) &&
            sim.placementProblem(p.id) === null,
        )
        if (!free) continue
        if (sim.build(free.id, chain).ok) {
          round++
          return true
        }
        // 买不起偏好的那条链：认真的玩家攒钱等它（炮位够多了的时候），不会退而求其次堆便宜货。
        if (
          careful &&
          guns() >= 8 &&
          sim.state.coins <
            TIERS[chain === 'shot' ? 'arrow' : chain === 'artillery' ? 'trebuchet' : 'ballista']
              .cost
        )
          break
      }
    }
    if (careful && sim.state.coins > 120)
      for (const g of sim.map.gates) {
        // 木栅 / 石墙压在行军路旁：离路最近的空地面位。
        const free = near(g.id).find(
          (p) =>
            p.site === 'ground' &&
            !sim.state.towers.has(p.id) &&
            sim.placementProblem(p.id) === null &&
            marchRoadDistance(p.x, p.z) < 7,
        )
        if (free && attack(g.id) >= 2 && sim.build(free.id, 'works').ok) return true
      }
    if (upgrades)
      for (const gid of targets)
        for (const p of near(gid))
          if (gunSite(p) && sim.state.towers.has(p.id) && sim.upgrade(p.id).ok) return true
    // 余钱多了：把全岛最低级的炮升一级（认真的玩家不会攥着钱）。
    if (careful && sim.state.coins > 150) {
      const list = [...sim.state.towers.values()]
        .filter((t) => t.state === 'ok' && !['supply', 'harbor'].includes(TIERS[t.kind].chain))
        .sort(
          (a, b) =>
            TIERS[a.kind].tier - TIERS[b.kind].tier ||
            (CHAIN_RANK[TIERS[a.kind].chain] ?? 9) - (CHAIN_RANK[TIERS[b.kind].chain] ?? 9) ||
            (a.padId < b.padId ? -1 : 1),
        )
      for (const t of list) if (sim.upgrade(t.padId).ok) return true
    }
    return false
  }

  let t = 0
  while (t < limitSeconds && sim.state.phase === 'play') {
    if (sim.state.commander.phase === 'prep') {
      // 整备期：不耗游戏时间，先把钱花完再启航。
      if (strategy !== 'none') for (let i = 0; i < 400 && decide(); i++);
      sim.startAct()
      continue
    }
    if (strategy !== 'none') decide()
    sim.step(0.05)
    t += 0.05
    probe?.(sim, t)
  }
  return { sim, seconds: t }
}
