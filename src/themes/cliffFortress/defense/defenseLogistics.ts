import {
  ECONOMY,
  type ActId,
  type EnemyKind,
  type IncomeSource,
  type PadDef,
  type TierDef,
  type XZ,
} from './defenseData'
import { drivePath, pathLength } from './defenseRoads'
import { packSlots, type PackSlot } from './defenseSites'
import type { SeaMap } from './map/seaMap'
import { buildRoute, routePose, type Route } from './routes'
import { distanceToSegment } from '../../shared/polygonField'

/**
 * 海防经济的单位层（1.18.0 E1）：补给包、巡逻车、巡逻艇、战利品箱、沉船打捞点。
 * 纯逻辑、固定 1/20 秒子步、确定性（散列，无随机数）；渲染只读 `LogisticsState`。
 *
 * 阶段门控（由 `DefenseSim` 算好传进来）：
 * - `calm`（巡航 / 撤退）：刷包、被动收入、巡逻车出站、巡逻艇出海；集结 / 出击 / 整备期全部暂停；
 * - `aging`：包与箱子的寿命照常流逝（整备期除外）。
 */

export const unit = (id: number, salt: number): number => {
  const v = Math.sin(id * 12.9898 + salt * 78.233) * 43758.5453
  return v - Math.floor(v)
}

export interface Pack {
  id: number
  slot: number
  x: number
  z: number
  value: number
  /** 已存活的秒数。 */
  age: number
}

/** home：在站里；toPack：直奔某个补给包；toHome：回站。 */
export type CarMode = 'home' | 'toPack' | 'toHome'
export interface PatrolCar {
  id: string
  padId: string
  /** 这座补给站的第几辆。 */
  k: number
  mode: CarMode
  x: number
  z: number
  /** 朝向（单位向量）。 */
  dx: number
  dz: number
  /** toPack 时要去的补给包 id（0 = 没有）。 */
  target: number
  /** 当前行车折线与走到第几个点（toPack / toHome）。 */
  path: XZ[]
  pathI: number
  /** 在站里等多久才出发。 */
  wait: number
}

export interface Crate {
  id: number
  x: number
  z: number
  value: number
  age: number
  /** 哪艘艇正在去捞（艇 id，没有为 ''）。 */
  claimedBy: string
}

export interface Wreck {
  id: number
  x: number
  z: number
  /** 本次刷新时定下的价值（40–90）。 */
  value: number
  active: boolean
  /** 这一幕已经捞过。 */
  done: boolean
  claimedBy: string
}

export type BoatMode = 'docked' | 'out' | 'collect' | 'return'
export interface PatrolBoat {
  id: string
  padId: string
  k: number
  mode: BoatMode
  x: number
  z: number
  dx: number
  dz: number
  route: Route | null
  s: number
  target: { kind: 'crate' | 'wreck'; id: number } | null
  timer: number
  /** 已装的件数的价值。 */
  cargo: number[]
}

export interface LogisticsState {
  packs: Pack[]
  cars: PatrolCar[]
  boats: PatrolBoat[]
  crates: Crate[]
  wrecks: Wreck[]
  packSeq: number
  packTimer: number
  crateSeq: number
  passiveAcc: number
  /** 沉船点按幕记录：这一幕已经捞过的点 id 在 `wrecks[].done`；换幕时清掉。 */
  wreckAct: ActId
}

/** 地形与海图推导出来的静态数据（只算一次）。 */
export interface LogisticsGround {
  slots: readonly PackSlot[]
  sites: readonly { id: number; x: number; z: number }[]
  dockWater: Record<string, XZ | null>
}

export interface Station {
  pad: PadDef
  def: TierDef
}

/** `DefenseSim` 每个子步传进来的上下文。 */
export interface LogisticsContext {
  map: SeaMap
  ground: LogisticsGround
  act: ActId
  /** 巡航 / 撤退：非战斗且非整备。 */
  calm: boolean
  /** 补给包的寿命是否流逝。 */
  aging: boolean
  /** 战利品箱的寿命是否流逝：只在非战斗阶段（巡航 / 撤退）。战斗中箱子停着不老，打赢之后再去捞。 */
  crateAging: boolean
  /** 巡逻艇是否可以出海（calm 且离集结还有 ≥ 8 秒）。 */
  boatsMayGo: boolean
  depots: readonly Station[]
  docks: readonly Station[]
  pay(source: IncomeSource, amount: number, x: number, z: number): void
}

export function freshLogistics(ground: LogisticsGround, act: ActId = 1): LogisticsState {
  return {
    packs: [],
    cars: [],
    boats: [],
    crates: [],
    wrecks: ground.sites.map((s) => ({
      id: s.id,
      x: s.x,
      z: s.z,
      value: 0,
      active: false,
      done: false,
      claimedBy: '',
    })),
    packSeq: 0,
    packTimer: 0,
    crateSeq: 0,
    passiveAcc: 0,
    wreckAct: act,
  }
}

// ---------- 地形 / 海图推导 ----------

const groundCache = new WeakMap<SeaMap, Map<readonly PadDef[], LogisticsGround>>()
/**
 * 沉船打捞点：外海安静区——环线内侧、净空 ≥ 6、离环线 ≥ 10、离每个登陆口 ≥ 30、离每条走廊 ≥ 12，
 * 并且从每个码头的下水点水路可达；最远点采样撒开，至少 `ECONOMY.wreck.minSites` 个。
 */
export function logisticsGround(map: SeaMap, pads: readonly PadDef[]): LogisticsGround {
  let perMap = groundCache.get(map)
  if (!perMap) groundCache.set(map, (perMap = new Map()))
  const hit = perMap.get(pads)
  if (hit) return hit
  const docks = pads.filter((p) => p.site === 'dock')
  const dockWater: Record<string, XZ | null> = {}
  for (const d of docks) dockWater[d.id] = map.nearestWater(d.x, d.z, 14)
  const origin = docks.map((d) => dockWater[d.id]).find((w) => !!w) ?? null
  const ringPoly = map.ring.points.map((p) => [p.x, p.z] as const)
  const ringDistance = (x: number, z: number) => {
    let d = Infinity
    for (let i = 0; i < ringPoly.length; i++)
      d = Math.min(d, distanceToSegment(x, z, ringPoly[i]!, ringPoly[(i + 1) % ringPoly.length]!))
    return d
  }
  const candidates: XZ[] = []
  if (origin) {
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity
    for (const p of map.ring.points) {
      x0 = Math.min(x0, p.x)
      x1 = Math.max(x1, p.x)
      z0 = Math.min(z0, p.z)
      z1 = Math.max(z1, p.z)
    }
    for (let x = Math.ceil(x0 / 6) * 6; x < x1; x += 6)
      for (let z = Math.ceil(z0 / 6) * 6; z < z1; z += 6) {
        if (Math.hypot(x - origin[0], z - origin[1]) > ECONOMY.wreck.maxTrip) continue
        if (map.clearance(x, z) < 6) continue
        if (!insidePolygon(x, z, ringPoly) || ringDistance(x, z) < 10) continue
        if (map.gates.some((g) => Math.hypot(g.x - x, g.z - z) < 30)) continue
        if (
          map.corridors.some((k) =>
            k.points.some((p, i) => i > 0 && distanceToSegment(x, z, k.points[i - 1]!, p) < 12),
          )
        )
          continue
        candidates.push([x, z])
      }
  }
  // 最远点采样（起点 = 离码头最近的候选），逐个验证水路可达。
  const sites: { id: number; x: number; z: number }[] = []
  if (origin && candidates.length) {
    // 水路可达，且从码头开过去不超过 `ECONOMY.wreck.maxTrip`（来回要赶在一个巡航窗口里）。
    const reach = docks.map((d) => map.waterReach(dockWater[d.id]!))
    const reachable = (c: XZ) =>
      reach.every((r) => {
        const d = r(c[0], c[1])
        return d !== null && d <= ECONOMY.wreck.maxTrip
      })
    const dead = new Set<number>()
    const chosen: XZ[] = []
    const pick = (score: (c: XZ) => number): boolean => {
      for (;;) {
        let best = -1,
          bestScore = -Infinity
        candidates.forEach((c, i) => {
          if (dead.has(i)) return
          const v = score(c)
          if (v > bestScore + 1e-9) {
            bestScore = v
            best = i
          }
        })
        if (best < 0 || (chosen.length && bestScore < 20)) return false
        dead.add(best)
        if (reachable(candidates[best]!)) {
          chosen.push(candidates[best]!)
          return true
        }
      }
    }
    pick((c) => -Math.hypot(c[0] - origin[0], c[1] - origin[1]))
    while (chosen.length < 8)
      if (!pick((c) => Math.min(...chosen.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))))) break
    chosen.forEach(([x, z], id) => sites.push({ id, x, z }))
  }
  const ground = { slots: packSlots(pads), sites, dockWater }
  perMap.set(pads, ground)
  return ground
}

function insidePolygon(
  x: number,
  z: number,
  poly: readonly (readonly [number, number])[],
): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i]!,
      [bx, bz] = poly[j]!
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside
  }
  return inside
}

// ---------- 补给包 ----------

export const packValue = (act: ActId, seq: number): number =>
  ECONOMY.pack.base +
  (act - 1) * ECONOMY.pack.perAct +
  Math.floor(unit(seq, 7) * (ECONOMY.pack.spread + 1))

function spawnPacks(st: LogisticsState, ctx: LogisticsContext, dt: number): void {
  if (!ctx.calm || !ctx.ground.slots.length) return
  st.packTimer += dt
  if (st.packTimer < ECONOMY.pack.interval) return
  if (st.packs.length >= ECONOMY.pack.max) {
    st.packTimer = ECONOMY.pack.interval
    return
  }
  st.packTimer = 0
  const n = ctx.ground.slots.length
  const seq = st.packSeq++
  const start = Math.floor(unit(seq, 5) * n)
  for (let k = 0; k < n; k++) {
    const slot = ctx.ground.slots[(start + k) % n]!
    if (st.packs.some((p) => p.slot === slot.id)) continue
    st.packs.push({
      id: seq + 1,
      slot: slot.id,
      x: slot.x,
      z: slot.z,
      value: packValue(ctx.act, seq),
      age: 0,
    })
    return
  }
}

/** 玩家点包：返回收益（0 = 没有这个包）。 */
export function collectPackById(st: LogisticsState, id: number, ctx: LogisticsContext): number {
  const i = st.packs.findIndex((p) => p.id === id)
  if (i < 0) return 0
  const pack = st.packs[i]!
  st.packs.splice(i, 1)
  ctx.pay('pack', pack.value, pack.x, pack.z)
  return pack.value
}

/** 玩家点战利品箱：返回收益（0 = 没有这只箱子）。艇已经认领也照收，艇下一次选目标时自然跳过。 */
export function collectCrateById(st: LogisticsState, id: number, ctx: LogisticsContext): number {
  const i = st.crates.findIndex((c) => c.id === id)
  if (i < 0) return 0
  const crate = st.crates[i]!
  st.crates.splice(i, 1)
  ctx.pay('salvage', crate.value, crate.x, crate.z)
  return crate.value
}

// ---------- 巡逻车 ----------

const carId = (padId: string, k: number) => `${padId}#${k}`

function reconcileCars(st: LogisticsState, ctx: LogisticsContext): void {
  const want = new Map<string, Station & { k: number }>()
  for (const d of ctx.depots)
    for (let k = 0; k < (d.def.supply?.cars ?? 0); k++) want.set(carId(d.pad.id, k), { ...d, k })
  st.cars = st.cars.filter((c) => want.has(c.id))
  for (const [id, d] of want)
    if (!st.cars.some((c) => c.id === id))
      st.cars.push({
        id,
        padId: d.pad.id,
        k: d.k,
        mode: 'home',
        x: d.pad.x,
        z: d.pad.z,
        dx: 1,
        dz: 0,
        target: 0,
        path: [],
        pathI: 0,
        wait: d.k * ECONOMY.car.stagger,
      })
}

/** 沿折线前进 `speed × dt`：更新位置与朝向，到终点返回 true。 */
function follow(car: PatrolCar, speed: number, dt: number): boolean {
  let left = speed * dt
  while (car.pathI < car.path.length) {
    const [tx, tz] = car.path[car.pathI]!
    const d = Math.hypot(tx - car.x, tz - car.z)
    if (d > 1e-6) {
      car.dx = (tx - car.x) / d
      car.dz = (tz - car.z) / d
    }
    if (d > left) {
      car.x += car.dx * left
      car.z += car.dz * left
      return false
    }
    car.x = tx
    car.z = tz
    left -= d
    car.pathI++
  }
  return true
}

function setPath(car: PatrolCar, path: XZ[]): void {
  car.path = path
  car.pathI = 1
}

/** 挑一个没人认领、路最短的包，设好行车路线；没有可去的包返回 false。 */
function pickTarget(car: PatrolCar, st: LogisticsState): boolean {
  const claimed = new Set(st.cars.filter((c) => c !== car && c.target).map((c) => c.target))
  let best: { pack: Pack; path: XZ[]; len: number } | null = null
  for (const pack of st.packs) {
    if (claimed.has(pack.id)) continue
    // 先用直线距离粗筛，再对前几名算真实路长。
    const path = drivePath([car.x, car.z], [pack.x, pack.z])
    if (!path) continue
    const len = pathLength(path)
    if (!best || len < best.len - 1e-9) best = { pack, path, len }
  }
  if (!best) return false
  car.target = best.pack.id
  car.mode = 'toPack'
  setPath(car, best.path)
  return true
}

function sendHome(car: PatrolCar, depot: Station): void {
  car.target = 0
  const path = drivePath([car.x, car.z], [depot.pad.x, depot.pad.z])
  if (path) {
    car.mode = 'toHome'
    setPath(car, path)
  } else {
    // 找不到路（不该发生）：直接回站，不画斜穿的假路。
    car.mode = 'home'
    car.wait = car.k * ECONOMY.car.stagger
  }
}

function stepCars(st: LogisticsState, ctx: LogisticsContext, dt: number): void {
  reconcileCars(st, ctx)
  for (const car of st.cars) {
    const depot = ctx.depots.find((d) => d.pad.id === car.padId)!
    const supply = depot.def.supply!
    if (car.mode === 'home') {
      car.x = depot.pad.x
      car.z = depot.pad.z
      if (!ctx.calm) continue
      car.wait -= dt
      // 等够了、而且岛上有包才出发——没有包就待在站里，不空跑。
      if (car.wait <= 0 && pickTarget(car, st)) car.wait = 0
      continue
    }
    if (!ctx.calm && car.mode === 'toPack') sendHome(car, depot)
    if (car.mode === 'toPack') {
      const pack = st.packs.find((p) => p.id === car.target)
      // 包被玩家点走 / 过期了：换一个，没有就回站。
      if (!pack && !pickTarget(car, st)) sendHome(car, depot)
      else if (follow(car, supply.carSpeed, dt)) {
        const here = st.packs.find((p) => p.id === car.target)
        if (here) {
          st.packs.splice(st.packs.indexOf(here), 1)
          ctx.pay('pack', Math.round(here.value * (1 + supply.packBonus)), here.x, here.z)
        }
        car.target = 0
        if (!pickTarget(car, st)) sendHome(car, depot)
      }
    } else if (car.mode === 'toHome') {
      if (follow(car, supply.carSpeed, dt)) {
        car.mode = 'home'
        car.target = 0
        car.wait = car.k * ECONOMY.car.stagger
      }
    }
  }
}

function stepPassive(st: LogisticsState, ctx: LogisticsContext, dt: number): void {
  if (!ctx.calm) return
  let rate = 0
  for (const d of ctx.depots) rate += d.def.supply?.passive ?? 0
  if (rate <= 0) return
  st.passiveAcc += rate * dt
  if (st.passiveAcc >= ECONOMY.passiveBatch) {
    const whole = Math.floor(st.passiveAcc)
    st.passiveAcc -= whole
    const at = ctx.depots[0]!.pad
    ctx.pay('passive', whole, at.x, at.z)
  }
}

// ---------- 战利品箱与沉船点 ----------

/** 击沉一艘船：按概率在沉没处留下战利品箱（确定性散列）。 */
export function dropLoot(
  st: LogisticsState,
  enemyId: number,
  kind: EnemyKind,
  bounty: number,
  x: number,
  z: number,
): Crate | null {
  const chance =
    kind === 'transport'
      ? ECONOMY.loot.chance.transport
      : kind === 'gunboat'
        ? ECONOMY.loot.chance.gunboat
        : ECONOMY.loot.chance.other
  if (unit(enemyId, 17) >= chance) return null
  const [lo, hi] = ECONOMY.loot.share
  const value = Math.max(1, Math.round(bounty * (lo + (hi - lo) * unit(enemyId, 19))))
  const crate: Crate = { id: ++st.crateSeq, x, z, value, age: 0, claimedBy: '' }
  st.crates.push(crate)
  if (st.crates.length > 24) st.crates.shift()
  return crate
}

export const wreckValue = (act: ActId, site: number): number =>
  ECONOMY.wreck.value[0] +
  Math.floor(unit(site * 7 + act, 13) * (ECONOMY.wreck.value[1] - ECONOMY.wreck.value[0] + 1))

/** 每次巡航开始：补到 2–3 个沉船点（跳过本幕已捞过的）；换幕时已捞记录清空。 */
export function refreshWrecks(st: LogisticsState, act: ActId, totalAssaults: number): void {
  if (st.wreckAct !== act) {
    st.wreckAct = act
    for (const w of st.wrecks) w.done = false
  }
  const [lo, hi] = ECONOMY.wreck.perCruise
  const target = lo + Math.floor(unit(totalAssaults + act * 31, 11) * (hi - lo + 1))
  let have = st.wrecks.filter((w) => w.active).length
  const n = st.wrecks.length
  const start = Math.floor(unit(totalAssaults + act * 17, 23) * Math.max(1, n))
  for (let k = 0; k < n && have < target; k++) {
    const w = st.wrecks[(start + k) % n]!
    if (w.active || w.done) continue
    w.active = true
    w.value = wreckValue(act, w.id)
    have++
  }
}

function age(st: LogisticsState, dt: number): void {
  for (const p of st.packs) p.age += dt
  st.packs = st.packs.filter((p) => p.age < ECONOMY.pack.life)
}

/** 战利品箱的寿命（只在 `crateAging` 时流逝）。 */
function ageCrates(st: LogisticsState, dt: number): void {
  for (const c of st.crates) c.age += dt
  st.crates = st.crates.filter((c) => c.age < ECONOMY.loot.life)
}

// ---------- 巡逻艇 ----------

const boatId = (padId: string, k: number) => `${padId}~${k}`

function reconcileBoats(st: LogisticsState, ctx: LogisticsContext): void {
  const want = new Map<string, Station & { k: number }>()
  for (const d of ctx.docks)
    for (let k = 0; k < (d.def.harbor?.boats ?? 0); k++) want.set(boatId(d.pad.id, k), { ...d, k })
  // 码头被打垮 / 拆了：艇上的货随它沉掉（丢掉），箱子与沉船点的占用解除。
  for (const b of st.boats) if (!want.has(b.id)) releaseClaim(st, b)
  st.boats = st.boats.filter((b) => want.has(b.id))
  for (const [id, d] of want) {
    if (st.boats.some((b) => b.id === id)) continue
    const water = ctx.ground.dockWater[d.pad.id] ?? [d.pad.x, d.pad.z]
    st.boats.push({
      id,
      padId: d.pad.id,
      k: d.k,
      mode: 'docked',
      x: water[0],
      z: water[1],
      dx: 1,
      dz: 0,
      route: null,
      s: 0,
      target: null,
      timer: 0,
      cargo: [],
    })
  }
}

function releaseClaim(st: LogisticsState, boat: PatrolBoat): void {
  for (const c of st.crates) if (c.claimedBy === boat.id) c.claimedBy = ''
  for (const w of st.wrecks) if (w.claimedBy === boat.id) w.claimedBy = ''
}

function setRoute(boat: PatrolBoat, path: readonly XZ[], mode: BoatMode): void {
  boat.route = buildRoute(`${boat.id}`, [[boat.x, boat.z], ...path])
  boat.s = 0
  boat.mode = mode
}

/** 选下一件要捞的东西：价值 / (距离 + 6) 最高且水路可达的战利品箱或沉船点；没有则 false。 */
function chooseTarget(st: LogisticsState, boat: PatrolBoat, ctx: LogisticsContext): boolean {
  const options: { kind: 'crate' | 'wreck'; id: number; x: number; z: number; score: number }[] = []
  for (const c of st.crates)
    if (c.claimedBy === '')
      options.push({
        kind: 'crate',
        id: c.id,
        x: c.x,
        z: c.z,
        score: c.value / (Math.hypot(c.x - boat.x, c.z - boat.z) + 6),
      })
  for (const w of st.wrecks)
    if (w.active && !w.done && w.claimedBy === '')
      options.push({
        kind: 'wreck',
        id: w.id,
        x: w.x,
        z: w.z,
        score: w.value / (Math.hypot(w.x - boat.x, w.z - boat.z) + 6),
      })
  options.sort((a, b) => b.score - a.score || a.id - b.id)
  for (const o of options) {
    const path = ctx.map.waterPath([boat.x, boat.z], [o.x, o.z])
    if (!path) continue
    boat.target = { kind: o.kind, id: o.id }
    if (o.kind === 'crate') st.crates.find((c) => c.id === o.id)!.claimedBy = boat.id
    else st.wrecks.find((w) => w.id === o.id)!.claimedBy = boat.id
    setRoute(boat, path.slice(1), 'out')
    return true
  }
  return false
}

function goHome(boat: PatrolBoat, ctx: LogisticsContext, st: LogisticsState): void {
  releaseClaim(st, boat)
  boat.target = null
  const dock = ctx.docks.find((d) => d.pad.id === boat.padId)!.pad
  const home = ctx.ground.dockWater[dock.id] ?? [dock.x, dock.z]
  const path = ctx.map.waterPath([boat.x, boat.z], home)
  if (!path) {
    // 回不去（不该发生）：就地算返航完成，货照结，免得卡死。
    boat.x = home[0]
    boat.z = home[1]
    boat.mode = 'return'
    boat.route = null
    return
  }
  setRoute(boat, path.slice(1), 'return')
}

function targetAlive(st: LogisticsState, boat: PatrolBoat): boolean {
  const t = boat.target
  if (!t) return false
  if (t.kind === 'crate') return st.crates.some((c) => c.id === t.id)
  const w = st.wrecks.find((x) => x.id === t.id)
  return !!w && w.active && !w.done
}

function stepBoats(st: LogisticsState, ctx: LogisticsContext, dt: number): void {
  reconcileBoats(st, ctx)
  for (const boat of st.boats) {
    const dock = ctx.docks.find((d) => d.pad.id === boat.padId)!
    const { speed, capacity } = dock.def.harbor!
    if (boat.mode === 'docked') {
      if (ctx.boatsMayGo) chooseTarget(st, boat, ctx)
      continue
    }
    // 战斗临近 / 阶段不允许：任何时候都先返航（收集停留中也一样）。
    if (!ctx.boatsMayGo && boat.mode !== 'return') goHome(boat, ctx, st)
    if (boat.mode === 'collect') {
      boat.timer -= dt
      if (boat.timer > 0) continue
      const t = boat.target
      if (t && targetAlive(st, boat)) {
        if (t.kind === 'crate') {
          const i = st.crates.findIndex((c) => c.id === t.id)
          boat.cargo.push(st.crates[i]!.value)
          st.crates.splice(i, 1)
        } else {
          const w = st.wrecks.find((x) => x.id === t.id)!
          boat.cargo.push(w.value)
          w.done = true
          w.active = false
          w.claimedBy = ''
        }
      }
      boat.target = null
      if (boat.cargo.length >= capacity || !chooseTarget(st, boat, ctx)) goHome(boat, ctx, st)
      continue
    }
    if (boat.mode === 'out' && !targetAlive(st, boat)) {
      // 目标没了（箱子漂散）：从当前位置重新选。
      boat.target = null
      if (!chooseTarget(st, boat, ctx)) goHome(boat, ctx, st)
    }
    if (boat.route && (boat.mode === 'out' || boat.mode === 'return')) {
      boat.s = Math.min(boat.route.length, boat.s + speed * dt)
      const p = routePose(boat.route, boat.s)
      boat.x = p.x
      boat.z = p.z
      boat.dx = p.dx
      boat.dz = p.dz
      if (boat.s < boat.route.length - 1e-9) continue
      boat.route = null
    }
    if (boat.mode === 'out') {
      boat.mode = 'collect'
      boat.timer = ECONOMY.boat.dwell
    } else if (boat.mode === 'return') {
      // 到码头：结算（飘字），空船待命。
      const total = boat.cargo.reduce((a, b) => a + b, 0)
      boat.cargo = []
      boat.mode = 'docked'
      if (total > 0) ctx.pay('salvage', total, boat.x, boat.z)
    }
  }
}

/** 一个子步：刷包 → 寿命 → 补给站被动收入 → 巡逻车 → 巡逻艇。 */
export function stepLogistics(st: LogisticsState, ctx: LogisticsContext, dt: number): void {
  if (ctx.aging) age(st, dt)
  if (ctx.crateAging) ageCrates(st, dt)
  spawnPacks(st, ctx, dt)
  stepPassive(st, ctx, dt)
  stepCars(st, ctx, dt)
  stepBoats(st, ctx, dt)
}

/** 每秒被动产出（看板用）。 */
export const passiveRate = (depots: readonly Station[]): number =>
  depots.reduce((n, d) => n + (d.def.supply?.passive ?? 0), 0)
