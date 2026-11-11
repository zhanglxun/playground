import {
  CHAINS,
  INCOME_SOURCES,
  OBSTACLES,
  SMOKE_DROP,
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
import { buildRoute, routePose } from './routes'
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
  | 'none'
  | 'arrows'
  | 'oneChain'
  | 'heavyOnly'
  | 'smart'
  | 'noAir'
  | 'gunsOnly'
  | 'logisticsOnly'
  /** 1.18.3 R6.4：同 smart，再按情报（信号塔以上看得到战术）给这次主攻的口补对口工事。 */
  | 'counter'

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
 * - counter：同 smart；第二幕起把侦察升到信号塔（看得到战术），集结时按这次的战术给主攻的口补一座对口工事
 *   （空袭 / 立体强攻 / 斩首 → 防空，炮击压制 / 掩护突击 / 立体强攻 → 重击，破桩 / 火船 → 射击）。
 *
 * 整备期里机器人先把能做的都做完，再点「启航」；整备期不计入 `seconds`（真人想等多久都行）。
 */
export function playCampaign(
  strategy: Strategy,
  limitSeconds = 3600,
  /** 每个子步之后调用（调参时打印时间线用）。 */
  probe?: (sim: DefenseSim, seconds: number) => void,
  /** 开局金币（缺省 = `START_COINS`）：集合统计时换不同的开局，看胜负是不是抛硬币。 */
  opts: { startCoins?: number } = {},
) {
  const sim = new DefenseSim(PADS, undefined, { starterShed: true })
  if (opts.startCoins !== undefined) sim.state.coins = opts.startCoins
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
  /** 1.18.3 R6.4 counter：已经补过对口工事的（幕:进攻:链）。 */
  const countered = new Set<string>()
  /** 1.18.3 R6：机场候选（两个登陆口中点附近的可建位，第三幕算一次）。 */
  let airfield: PadDef[] | null = null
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
  const smartLike = strategy === 'smart' || strategy === 'counter'
  const careful = smartLike || strategy === 'gunsOnly' || strategy === 'noAir'
  // 1.18.3 R3：认真玩家把四条火力链都铺开（火攻链克木盾与帆船——第二、三幕的船多是木盾）。
  const chains: ChainId[] = careful
    ? ['artillery', 'heavy', 'shot', 'flame']
    : strategy === 'heavyOnly'
      ? ['heavy']
      : ['shot']
  const upgrades = careful || strategy === 'oneChain' || strategy === 'heavyOnly'
  const logistics = smartLike || strategy === 'noAir' || strategy === 'logisticsOnly'
  let round = 0
  const repairs = false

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
    if ((smartLike || strategy === 'noAir') && !gatesCovered()) return false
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
    // 1.18.3 R6：航空队——第三幕一座机场，建在两个登陆口中间（飞机两头都够得着），钱富余再升直升机坪。
    // 不造防空的对照组（noAir）也不造飞机。排在重建之前：第三幕空袭把工事炸成废墟，钱全花在重建上就永远攒不出机场。
    if (careful && strategy !== 'noAir' && sim.act >= 3 && gatesCovered() && guns() >= 6) {
      const owned = ownedOf('aviation')
      if (owned.length === 0) {
        if (!airfield) {
          const open = sim.map.gates.filter((g) => g.act <= sim.act)
          const mx = open.reduce((n, g) => n + g.x, 0) / open.length
          const mz = open.reduce((n, g) => n + g.z, 0) / open.length
          airfield = [...PADS, ...buildableCells()]
            .filter((p) => canBuildOn('aviation', p.site))
            .sort((a, b) => Math.hypot(a.x - mx, a.z - mz) - Math.hypot(b.x - mx, b.z - mz))
            .slice(0, 40)
        }
        const free = airfield
          .filter(
            (p) =>
              !sim.state.towers.has(p.id) &&
              canBuildOn('aviation', p.site) &&
              sim.placementProblem(p.id) === null,
          )
          [0]
        if (free && sim.state.coins >= TIERS.airstrip.cost + 60 && sim.build(free.id, 'aviation').ok) return true
      } else
        for (const t of owned) {
          const next = sim.upgradeTarget(t.padId)
          if (t.state === 'ok' && next && sim.state.coins >= next.cost + 150 && sim.upgrade(t.padId).ok)
            return true
        }
    }
    // 1.18.3 R6.4 counter：看得到战术（信号塔以上）就在集结时给主攻的口补一座对口工事（每次进攻每条链一座）。
    if (strategy === 'counter' && sim.act >= 2) {
      for (const t of ownedOf('recon')) {
        const next = sim.upgradeTarget(t.padId)
        if (t.state === 'ok' && next && next.tier <= 3 && next.unlockAct <= sim.act && sim.state.coins >= next.cost + 100)
          if (sim.upgrade(t.padId).ok) return true
      }
      const gate = c.prongs[0]?.gate ?? c.targetGate
      if ((c.phase === 'muster' || c.phase === 'assault') && gate && sim.intelLevel() >= 2) {
        const want: ChainId[] = []
        const has = (...ids: string[]) => c.tactics.some((x) => ids.includes(x))
        if (has('airRaid', 'combined', 'decapitation')) want.push('air')
        if (has('bombard', 'suppress', 'combined')) want.push('heavy')
        if (has('breach', 'fireship')) want.push('shot')
        for (const chain of want) {
          const key = `${sim.act}:${c.assault}:${chain}`
          if (countered.has(key)) continue
          const free = airSpots(gate).find(
            (p) => !sim.state.towers.has(p.id) && canBuildOn(chain, p.site) && sim.placementProblem(p.id) === null,
          )
          const cost = CHAINS[chain].tiers[0]!.cost
          if (free && sim.state.coins >= cost + 40 && sim.build(free.id, chain).ok) {
            countered.add(key)
            return true
          }
        }
      }
    }
    let rebuilt = false
    for (const tower of sim.state.towers.values())
      if (tower.state === 'ruin' && sim.rebuild(tower.padId).ok) rebuilt = true
    if (rebuilt) return true
    // 1.18.3 R4.5：舷炮能打垮工事、进攻后只回 10% 耐久——认真的玩家把掉到一半以下的工事修好（最伤的先修）。
    if (careful) {
      const hurt = [...sim.state.towers.values()]
        .filter((t) => t.state === 'ok' && t.hp < t.maxHp * 0.5)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
      for (const t of hurt)
        if (sim.state.coins >= sim.repairCost(t.padId) + 80 && sim.repair(t.padId).ok) return true
    }
    if (strategy === 'logisticsOnly') return buildLogistics()
    const targets = new Set(c.prongs.map((p) => p.gate))
    // 第三幕两个口都开着，幕末总攻打哪个口事先不知道：认真的玩家两边均衡布防（弱的口先补），
    // 目标口只稍微优先。以前一律先建目标口，结果火力全堆在第一幕的沙滩，总攻碰巧打要塞岸就 10 秒丢掉总部——
    // 整局胜负成了抛硬币（2026-11-11 实测：HEAD 上 smart 按 10 种开局金币只赢 4 局）。
    const balance = careful && sim.act >= 3
    const weight = (g: (typeof sim.map.gates)[number]) =>
      (targets.has(g.id) ? (balance ? -3 : -100) : 0) + attack(g.id)
    const order = sim.map.gates
      .filter((g) => g.act <= sim.act)
      .sort((a, b) => weight(a) - weight(b))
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
    // 1.18.3 R3：侦察链——烟幕突击的烟要靠侦察链看穿（克制环 5）。每个登陆口一座，
    // 建在离这个口各条走廊"放烟点"（`SMOKE_DROP`）最近的可建位上：建在内陆就够不着海面上的烟。
    if (careful && gatesCovered()) {
      for (const g of order) {
        const drops = sim.map.corridors
          .filter((k) => k.gate === g.id)
          .map((k) => {
            const r = buildRoute(k.id, k.points)
            return routePose(r, r.length * SMOKE_DROP)
          })
        const far = (p: PadDef) => Math.max(...drops.map((d) => Math.hypot(d.x - p.x, d.z - p.z)))
        const have = airSpots(g.id).some((p) => {
          const t = sim.state.towers.get(p.id)
          return t && TIERS[t.kind].chain === 'recon' && t.state === 'ok'
        })
        if (have) continue
        const free = airSpots(g.id)
          .filter(
            (p) =>
              !sim.state.towers.has(p.id) &&
              canBuildOn('recon', p.site) &&
              sim.placementProblem(p.id) === null,
          )
          .sort((a, b) => far(a) - far(b))[0]
        if (free && sim.state.coins >= TIERS.beacon.cost + 40 && sim.build(free.id, 'recon').ok)
          return true
      }
    }
    // 1.18.3 R5：守备队——每个开放的登陆口一座（第三幕两座），建在离行军路起点（船泊位）最近的空地上，
    // 士兵站到路上拦登陆兵（盾兵、重装兵射击链打不动，得靠人挡住再慢慢磨）。
    if (careful && gatesCovered() && guns() >= 6) {
      const want = 1
      for (const g of order) {
        const have = near(g.id).filter((p) => {
          const t = sim.state.towers.get(p.id)
          return t && TIERS[t.kind].chain === 'garrison'
        }).length
        if (have >= want) continue
        // 士兵去离营地最近的那条行军路：只挑"最近的路就是这个口的路"的空地，否则兵会跑去别的口
        // （实测第三幕三座守备队全站在沙滩那条路上，要塞岸一个兵都没有）。同样合格的，离这条路越近越好。
        const own = marchRoute(sim.map.gates.find((x) => x.id === g.id)!)
        const others = sim.map.gates.filter((x) => x.id !== g.id).map((x) => marchRoute(x))
        const toRoute = (r: ReturnType<typeof marchRoute>, p: PadDef) => {
          let best = Infinity
          for (let d = 0; d <= r.length; d += 2) {
            const q = routePose(r, d)
            best = Math.min(best, Math.hypot(q.x - p.x, q.z - p.z))
          }
          return best
        }
        const free = near(g.id)
          .filter(
            (p) =>
              !sim.state.towers.has(p.id) &&
              canBuildOn('garrison', p.site) &&
              sim.placementProblem(p.id) === null,
          )
          .map((p) => ({ p, d: toRoute(own, p), o: Math.min(Infinity, ...others.map((r) => toRoute(r, p))) }))
          .filter((x) => x.d < x.o && x.d <= TIERS.militia.garrison!.post)
          .sort((a, b) => a.d - b.d)[0]?.p
        if (free && sim.state.coins >= TIERS.militia.cost + 40 && sim.build(free.id, 'garrison').ok)
          return true
      }
    }
    // 1.18.3 R6：第三幕来直升机和轰炸机，旧的瞭望台 / 排铳打不动：防空先升到这一幕的级（只留 60 的预备）。
    if (careful && strategy !== 'noAir' && sim.act >= 3)
      for (const t of ownedOf('air')) {
        const next = sim.upgradeTarget(t.padId)
        if (t.state === 'ok' && next && next.unlockAct <= sim.act && sim.state.coins >= next.cost + 60 && sim.upgrade(t.padId).ok)
          return true
      }
    // 1.18.3 R5：守备队、修理所解锁了下一级就升（第三幕的机枪班是重装兵唯一的克星：穿甲 ×1.5）。
    if (careful && sim.act >= 3)
      for (const chain of ['garrison'] as const)
        for (const t of ownedOf(chain)) {
          const next = sim.upgradeTarget(t.padId)
          if (
            t.state === 'ok' &&
            next &&
            next.unlockAct <= sim.act &&
            // 只花富余的钱：升级预留留给炮（实测留 40 时整局 0/10）。
            sim.state.coins >= next.cost + 150 &&
            sim.upgrade(t.padId).ok
          )
            return true
        }
    // 1.18.3 R5：修理所——第二幕起每个开放的登陆口一座，建在罩住自家工事最多的空地上（舷炮能打垮工事、回血只剩 10%）。
    if (smartLike && repairs && sim.act >= 2 && gatesCovered()) {
      for (const g of order) {
        const have = near(g.id).some((p) => {
          const t = sim.state.towers.get(p.id)
          return t && TIERS[t.kind].chain === 'repair'
        })
        if (have) continue
        const r = TIERS.workshop.repair!.radius
        const covered = (p: PadDef) =>
          [...sim.state.towers.values()].filter((t) => {
            const q = sim.getPad(t.padId)!
            return Math.hypot(q.x - p.x, q.z - p.z) <= r
          }).length
        const free = near(g.id)
          .filter(
            (p) =>
              !sim.state.towers.has(p.id) &&
              canBuildOn('repair', p.site) &&
              sim.placementProblem(p.id) === null,
          )
          .sort((a, b) => covered(b) - covered(a))[0]
        if (free && sim.state.coins >= TIERS.workshop.cost + 60 && sim.build(free.id, 'repair').ok)
          return true
      }
    }
    // 后勤排在防空之后：空袭会炸掉重炮，先把天上的口子堵上再攒钱。
    if (logistics && buildLogistics()) return true
    // 1.18.3 R3：海障链——暗桩拖慢冲滩的船，铁索拦大船，水雷炸一次。炮铺到 6 座以后，
    // 在目标登陆口的海位上布暗桩（第一幕每口 1 个、第二幕 2 个、第三幕铺满），每口挑 1 个升到当幕最高级。
    // 只花"升级预留"之外的余钱：机器人实测，拿攒着升级炮的钱去铺、去补海障，整局胜率从 4/10 掉到 0/10；
    // 海障免费时胜率反而升到 8/10——海障值得建，但不能挤掉炮的升级。
    if (careful && guns() >= 6) {
      const reserve = 220
      const want = sim.act === 1 ? 1 : sim.act === 2 ? 2 : 4
      for (const gid of targets) {
        const pads = sim.seaPads.filter((p) => p.gate === gid)
        const owned = pads.filter((p) => sim.state.obstacles.has(p.id))
        for (const pad of owned) {
          const o = sim.state.obstacles.get(pad.id)!
          if (o.broken && sim.state.coins >= sim.rebuildCost(pad.id) + reserve && sim.rebuild(pad.id).ok)
            return true
        }
        if (owned.length < want) {
          const free = pads.find((p) => !sim.state.obstacles.has(p.id))
          if (free && sim.state.coins >= OBSTACLES.stakes.cost + reserve && sim.build(free.id, 'obstacle').ok)
            return true
        }
        const lead = owned[0]
        const next = lead ? sim.obstacleUpgradeTarget(lead.id) : null
        if (lead && next && sim.state.coins >= next.cost + reserve * 1.5 && sim.upgrade(lead.id).ok)
          return true
      }
    }
    // 铺得差不多了（塔位够三座）就先升级再扩建：升级比新建划算，也不会把炮位铺得太薄。
    const total = guns()
    if (careful && total >= 5 && sim.state.coins > 100)
      for (const gid of targets)
        for (const p of near(gid))
          if (gunSite(p) && sim.state.towers.has(p.id) && sim.upgrade(p.id).ok) return true
    for (const g of order) {
      if (careful && !balance && attack(g.id) >= 3 && !targets.has(g.id)) continue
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

/**
 * 10 种开局金币（260–350）的集合（1.18.3 §0 第 9 条）：单跑默认开局的胜负基本是抛硬币
 * （第三幕总攻非黑即白），基线按这 10 局里赢了几局判。结果按策略缓存（同一个测试文件里只跑一次）。
 */
export const ENSEMBLE_COINS: readonly number[] = [260, 270, 280, 290, 300, 310, 320, 330, 340, 350]
const ensembleCache = new Map<Strategy, { won: boolean; minutes: number; coreHp: number; sim: DefenseSim }[]>()
export function playEnsemble(strategy: Strategy) {
  let runs = ensembleCache.get(strategy)
  if (!runs) {
    runs = ENSEMBLE_COINS.map((startCoins) => {
      const { sim, seconds } = playCampaign(strategy, 5400, undefined, { startCoins })
      return { won: sim.state.phase === 'victory', minutes: seconds / 60, coreHp: sim.state.coreHp, sim }
    })
    ensembleCache.set(strategy, runs)
  }
  return runs
}
