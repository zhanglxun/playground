import {
  actPhrase,
  ACTS,
  BROADSIDE,
  CHAINS,
  COMMANDER,
  ECONOMY,
  INCOME_SOURCES,
  TIERS,
  LIMITS,
  canBuildOn,
  isChainId,
  nextTier,
  totalInvestment,
  type ActId,
  type ChainId,
  type TierDef,
  type TierId,
  type WeaponKind,
  CORE,
  ENEMIES,
  LANDING,
  MARINE_ACT,
  START_COINS,
  hpMultiplier,
  type EnemyKind,
  type IncomeSource,
  type PadDef,
  type TacticId,
  TACTIC_TUNING,
  damageMultiplier,
  structureMultiplier,
  type ArmorClass,
  type DamageType,
  type EnemyDef,
  type XZ,
} from './defenseData'
// shedSpots 虽然住在 defenseTestPads（机器人与测试共用的选址），逻辑是正式的：开局赠送的补给棚也用它。
import { shedSpots } from './defenseTestPads'

import {
  collectCrateById,
  collectPackById,
  dropLoot,
  freshLogistics,
  logisticsGround,
  refreshWrecks,
  stepLogistics,
  type LogisticsContext,
  type LogisticsGround,
  type LogisticsState,
  type Station,
} from './defenseLogistics'
import { HQ_POSITION, marchRoute } from './defenseMarch'
import { GROUND_SPACING, groundPadById } from './defensePads'
import { tierAnchor } from './tierModels'
import { parseCheckpoint, type DefenseCheckpoint } from './defenseSave'
import { seaMap, type Corridor, type SeaMap } from './map/seaMap'
import {
  freshCommander,
  freshMothership,
  isClimax,
  ringAhead,
  resetEscorts,
  rushMainCorridor,
  stepCommander,
  type CommanderHost,
  type CommanderPhase,
  type CommanderState,
  type MothershipState,
} from './pirateCommander'
import { buildRoute, routePose, type Route } from './routes'

/**
 * 海防塔防模拟（纯逻辑，不碰 three.js）。
 *
 * - 固定 1/20 秒子步；`step(dt)` 接受任意 dt，内部切成子步，所以倍速与暂停都安全。
 * - **没有任何随机数**：同样的指令序列必得同样的结果，测试可以直接跑几十波。
 * - 渲染只读 `state`，用 `drainEvents()` 取一次性事件（开火、命中、击沉……）做特效。
 */

/** 进行中 / 失守 / 通关。进攻节奏在 `state.commander.phase` 里。 */
export type Phase = 'play' | 'over' | 'victory'
export type TowerState = 'ok' | 'ruin'

export interface Enemy {
  id: number
  kind: EnemyKind
  /** 这艘船自己的航线（母船放船时拼出来的）。 */
  route: Route
  /** 沿航线已走的距离。 */
  s: number
  hp: number
  maxHp: number
  speed: number
  /** 横向偏移（垂直航向，米）：每艘船在航道里走自己的线，不排成一条队。 */
  lat: number
  /** 摇摆相位。 */
  phase: number
  /** 进攻船 / 侦察船（侦察船不登陆、不开火，走完航线就回母船报信）。 */
  role: 'assault' | 'scout'
  /** 第几路（侦察船为 -1）。 */
  prong: number
  /** 在船舷边排队还要等几秒才出发（`Infinity` = 等出击命令）。 */
  wait: number
  /** 已经靠岸登陆：船停在泊位洗劫金币（登陆兵到了总部则攻击总部），直到被击沉。 */
  landed: boolean
  /** 这艘船的登陆兵已经放出（只放一次）。 */
  unloaded?: boolean
  /** 空中单位：要去炸的工事（`null` = 岛上没有工事，改炸总部）；还剩几枚炸弹。 */
  targetPad?: string | null
  bombs?: number
  /** 覆盖数据表里的护甲类型（登陆兵按幕变强）。 */
  armorClass?: ArmorClass
  landTimer: number
  /** 刚被命中的闪光 1→0，渲染用。 */
  flash: number
  /** 放行命令后额外的出发延迟（秒，佯攻的主攻一路）；只在放行那一刻用。 */
  delay?: number
  /** 掩护突击的炮艇：走到航线 `s` 处停下，压制 `seconds` 秒（走到之后才开始倒计时）。 */
  hold?: { s: number; seconds: number }
  /** 掩护突击的运输船等：同一路的炮艇都到位之后，再等这么久才冲。 */
  suppressLead?: number
  /** 已经抢到手的金币（洗劫累计）与洗劫次数；抢够次数就掉头逃离。 */
  looted?: number
  trips?: number
  fleeing?: boolean
  alive: boolean
  /** 被击沉后的下沉进度 0→1；活着时为 0。 */
  sink: number
  gunCooldown: number
}

/** 一个登陆口按维度分开的防守强度，见 `DefenseSim.defenseProfile`。 */
export interface DefenseProfile {
  /** 对轻型 / 木盾 / 铁甲的有效每秒伤害（走廊末段各采样点的平均）。 */
  light: number
  shield: number
  plate: number
  /** 对登陆兵的有效每秒伤害（行军路线上的平均）。 */
  ground: number
  /** 对空的有效每秒伤害。 */
  air: number
  /** 最强的拖慢比例（0–1）。 */
  block: number
  /** 最强的侦察光环（射程加成比例）。 */
  recon: number
}

export interface Tower {
  /** 当前这一级的 id；链与级数从数据表 `TIERS[kind]` 推出。 */
  kind: TierId
  padId: string
  hp: number
  maxHp: number
  state: TowerState
  cooldown: number
  /** 炮口朝向，世界 xz 平面里的弧度（atan2(dz, dx)）。 */
  angle: number
  /** 刚开过火的后坐力 1→0，渲染用。 */
  recoil: number
}

export interface Shell {
  weapon: WeaponKind
  /** 伤害类型：打海盗查 `DAMAGE_MATRIX`，打工事查 `STRUCTURE_MATRIX`；缺省 = 不乘倍率。 */
  dtype?: DamageType
  damage: number
  splash: number
  targetEnemy?: number
  targetPad?: string
  /** 母船舷炮的炮弹：只掉耐久，不会把工事打成废墟。 */
  nonLethal?: boolean
  /** 我方工事打出的弹：开火的等级（音效按它区分石弹与炮弹口径）。 */
  tier?: TierId
  ey: number
  id: number
  sx: number
  sy: number
  sz: number
  ex: number
  ez: number
  t: number
  duration: number
}

export type DefenseEvent =
  | { type: 'shot'; padId: string; x: number; y: number; z: number; weapon: WeaponKind }
  /**
   * 弹着：`target` 是先被命中的敌人种类，没命中时按落点是水面还是岸上（音效按它选材质）；
   * `tier` 是我方开火工事的等级（敌方弹为 undefined）。
   */
  | {
      type: 'splash'
      x: number
      z: number
      hit: boolean
      weapon: WeaponKind
      target: EnemyKind | 'water' | 'ground'
      tier?: TierId
    }
  | { type: 'enemyShot'; x: number; z: number; weapon: WeaponKind }
  | { type: 'kill'; x: number; z: number; kind: EnemyKind; bounty: number }
  | { type: 'landed'; kind: EnemyKind; x: number; z: number }
  /** 洗劫：船在滩头抢金币（`damage` 为 0）；登陆兵在总部攻击（`damage` > 0、`stolen` 为 0、`hq` 为 true）。 */
  | {
      type: 'raid'
      kind: EnemyKind
      x: number
      z: number
      damage: number
      stolen: number
      hq?: boolean
    }
  /** 洗劫够了：船带着赃款（`looted`，可能为 0）掉头离开。 */
  | { type: 'fled'; kind: EnemyKind; x: number; z: number; looted: number }
  /** 村民集资开始 / 结束（金币归零、无力建造时的兜底救济）。 */
  | { type: 'relief'; on: boolean }
  /** 工事受伤：`cause` 是来袭的弹种，火船爆炸波及为 'blast'。 */
  | { type: 'towerHit'; padId: string; cause: WeaponKind | 'blast' }
  | { type: 'towerDown'; padId: string }
  | { type: 'commander'; phase: CommanderPhase; gate: string | null; act: ActId }
  | { type: 'launch'; x: number; z: number; kind: EnemyKind; role: 'assault' | 'scout' }
  | { type: 'tactic'; tactics: TacticId[]; act: ActId }
  /** 火船自爆：`padId` 是被直接命中的工事（射程内没有工事时为 null）。 */
  | {
      type: 'blast'
      x: number
      z: number
      padId: string | null
      radius: number
      /** 空袭的炸弹（缺省 = 火船自爆）。 */
      bomb?: boolean
    }
  /** 母船舷炮开火：从 (x, z) 朝 `padId` 那座工事。 */
  | { type: 'broadside'; x: number; z: number; padId: string }
  | { type: 'scout'; result: 'back' | 'lost'; gate: string | null }
  | { type: 'assaultClear'; act: ActId; climax: boolean; reward: number }
  | { type: 'actClear'; act: ActId; reward: number }
  | { type: 'victory' }
  | { type: 'over'; act: ActId }
  /** 进账：`source` 是来源，`(x, z)` 是飘字位置（拿不到位置的来源为 undefined）。 */
  | { type: 'income'; source: IncomeSource; amount: number; x?: number; z?: number }

export interface DefenseState {
  phase: Phase
  coins: number
  coreHp: number
  coreMax: number
  /** 打到过的最远进度（幕 × 10 + 本幕进攻次数），跨重开保留。 */
  best: number
  commander: CommanderState
  mothership: MothershipState
  enemies: Enemy[]
  towers: Map<string, Tower>
  shells: Shell[]
  /** 本局各来源的累计进账（机器人统计与界面用；不含拆除退款）。 */
  income: Record<IncomeSource, number>
  /** 补给包、巡逻车、巡逻艇、战利品箱、沉船点（渲染逐帧读；不进存档）。 */
  logistics: LogisticsState
}

export type CommandResult = { ok: true } | { ok: false; reason: string }

const SUBSTEP = 1 / 20
/** 测试台跳幕时金币至少补到这么多（够在这一幕摆出像样的防线）。 */
const DEBUG_COINS: Readonly<Record<ActId, number>> = { 1: 400, 2: 1200, 3: 2600 }
const SINK_SECONDS = 1.2

/** 无随机数的确定性散列（0–1）：同一艘船永远得到同样的偏移与速度。 */
const unit = (id: number, salt: number): number => {
  const v = Math.sin(id * 12.9898 + salt * 78.233) * 43758.5453
  return v - Math.floor(v)
}

const FADE_DISTANCE = 14

/** 一艘船在航道上走了 s 时的真实位置：航线中心线 + 横向偏移（临近终点逐渐收拢）+ 轻微摇摆。 */
export function enemyPose(
  enemy: Pick<Enemy, 'route' | 'lat' | 'phase' | 's'>,
  s: number = enemy.s,
): { x: number; z: number; dx: number; dz: number } {
  const pose = routePose(enemy.route, s)
  const remain = Math.max(0, enemy.route.length - s)
  // 刚从母船下水的头几米也收拢（从船舷出来，不是凭空在一侧出现）。
  const start = Math.min(1, s / 8)
  const fade = Math.min(1, remain / FADE_DISTANCE)
  const off = (enemy.lat + Math.sin(s * 0.11 + enemy.phase) * 0.9) * fade * start
  return { x: pose.x - pose.dz * off, z: pose.z + pose.dx * off, dx: pose.dx, dz: pose.dz }
}

export class DefenseSim {
  readonly state: DefenseState
  /** 固定位 + 已经建了工事的地面位（地面位按需登记，见 `getPad`）。 */
  private readonly pads: Map<string, PadDef>
  /** 解析过的地面位缓存（选中但没建的格子也在这里）。 */
  private readonly groundPads = new Map<string, PadDef>()
  private events: DefenseEvent[] = []
  private nextId = 1
  private accumulator = 0
  private checkpoint: DefenseCheckpoint | null = null
  private readonly padList: readonly PadDef[]
  private groundCache: LogisticsGround | null = null
  /** 测试台：防线耐久不会掉到 0。 */
  debugInvincible = false
  readonly map: SeaMap
  private readonly host: CommanderHost

  /** 开局送一座补给棚（正式游戏开；旧测试 / 机器人默认空手起步）。 */
  private readonly starterShed: boolean

  constructor(
    pads: readonly PadDef[],
    map: SeaMap = seaMap(),
    options: { starterShed?: boolean } = {},
  ) {
    this.starterShed = options.starterShed ?? false
    this.padList = pads
    this.pads = new Map(pads.map((pad) => [pad.id, pad]))
    this.map = map
    this.state = this.freshState(0)
    this.host = {
      map,
      defenseScore: (corridor) => this.defenseScore(corridor),
      enemiesAlive: () => this.state.enemies.filter((e) => e.alive && e.role === 'assault').length,
      dispatch: (kind, route, opts) => this.spawn(kind, route, opts),
      release: () => this.release(),
      // 按缺口选战术：主攻登陆口对空火力不足 → 空袭加分；对铁甲（重炮）不足 → 炮击压制加分。第一幕不针对。
      tacticGap: (c) => {
        const gate = c.prongs[0]?.gate ?? c.targetGate
        const corridor = this.map.corridors.find((k) => k.gate === gate)
        const w = TACTIC_TUNING.gap.weight[c.act]
        if (!corridor || w <= 0) return {}
        const p = this.defenseProfile(corridor)
        return {
          airRaid: p.air < TACTIC_TUNING.gap.air ? w : 0,
          bombard: p.plate < TACTIC_TUNING.gap.plate ? w : 0,
        }
      },
      onPhase: (phase, c) => {
        if (phase === 'muster') this.checkpoint = this.save()
        if (phase === 'cruise') refreshWrecks(this.state.logistics, c.act, c.totalAssaults)
        this.events.push({ type: 'commander', phase, gate: c.targetGate, act: c.act })
      },
      onTactic: (tactics, c) =>
        this.events.push({ type: 'tactic', tactics: [...tactics], act: c.act }),
      fireBroadside: (from, range, damage) => this.fireBroadside(from, range, damage),
      onAssaultCleared: (c, climax) => this.assaultCleared(c, climax),
    }
  }

  get act(): ActId {
    return this.state.commander.act
  }

  /** 地形与海图推导出来的静态数据（包位、沉船点、码头下水点），按需算一次。 */
  get ground(): LogisticsGround {
    return (this.groundCache ??= logisticsGround(this.map, this.padList))
  }

  private freshState(best: number): DefenseState {
    return {
      phase: 'play',
      coins: START_COINS,
      coreHp: CORE.maxHp,
      coreMax: CORE.maxHp,
      best,
      commander: freshCommander('prep'),
      mothership: freshMothership(this.map),
      enemies: [],
      towers: this.starterTowers(),
      shells: [],
      income: Object.fromEntries(INCOME_SOURCES.map((k) => [k, 0])) as Record<IncomeSource, number>,
      logistics: freshLogistics(this.ground),
    }
  }

  /**
   * 开局赠送两座后勤工事（不花钱）：
   * - 补给棚：立在最北、离岸远、通到巡逻环线的那块安全空地上（`shedSpots()[0]`），一开局就有被动进账，
   *   并能亲眼看到巡逻车出去收集装箱；
   * - 小码头：立在码头位上，巡逻艇平时停在港里，**海上有战利品箱时才出海**去捞（战斗间隙），
   *   让“海上漂来的箱子可以由艇打捞”从第一幕起就看得见，而不是要自己摸索的隐藏玩法。
   */
  private starterTowers(): Map<string, Tower> {
    const towers = new Map<string, Tower>()
    if (!this.starterShed) return towers
    const add = (padId: string, def: TierDef) =>
      towers.set(padId, {
        padId,
        kind: def.id,
        hp: def.hp,
        maxHp: def.hp,
        state: 'ok',
        cooldown: 0,
        angle: 0,
        recoil: 0,
      })
    const shed = shedSpots()[0]
    if (shed) add(shed.id, TIERS.shed)
    const dock = this.padList.find((p) => p.site === 'dock')
    if (dock) add(dock.id, TIERS.pier)
    return towers
  }

  /** 唯一的进账入口：加钱、记账、发 `income` 事件。 */
  private income(source: IncomeSource, amount: number, x?: number, z?: number): void {
    if (!(amount > 0)) return
    this.state.coins += amount
    this.state.income[source] += amount
    if (source !== 'relief') this.sinceIncome = 0
    this.events.push({ type: 'income', source, amount, x, z })
  }

  /** 进度编码：幕 × 10 + 本幕已打退的进攻次数。 */
  progress(): number {
    const c = this.state.commander
    return c.act * 10 + c.assault
  }

  /**
   * 一条走廊末段的防守分：末 40 米上每隔 4 米采一点，累加覆盖到这一点的完好工事的每秒伤害。
   * 指挥官挑分最低的登陆口进攻。
   */
  defenseScore(corridor: Corridor): number {
    const route = buildRoute(corridor.id, corridor.points)
    let score = 0
    for (let d = Math.max(0, route.length - 40); d <= route.length; d += 4) {
      const p = routePose(route, d)
      for (const tower of this.state.towers.values()) {
        if (tower.state !== 'ok') continue
        const pad = this.getPad(tower.padId)!
        const def = this.statsOf(tower)
        const d = Math.hypot(pad.x - p.x, pad.z - p.z)
        if (def.weapon && def.targets.includes('surface') && d <= def.range)
          score += def.damage / def.interval
        // 工事链：拖慢近岸敌船，折成防守分（一道木栅 ≈ 半座箭塔）。
        if (def.block && d <= def.block.radius) score += def.block.slow * 40
      }
    }
    // 登陆兵的行军路线：整条路上的平均火力（折成与走廊末段相当的 11 个采样点），所以长路线不吃亏。
    const gate = this.map.gates.find((g) => g.id === corridor.gate)
    if (gate) {
      const march = marchRoute(gate)
      let sum = 0,
        n = 0
      for (let d = 0; d <= march.length; d += 4) {
        const p = routePose(march, d)
        n++
        for (const tower of this.state.towers.values()) {
          if (tower.state !== 'ok') continue
          const pad = this.getPad(tower.padId)!
          const def = this.statsOf(tower)
          const dist = Math.hypot(pad.x - p.x, pad.z - p.z)
          if (def.weapon && def.targets.includes('ground') && dist <= def.range)
            sum += def.damage / def.interval
          if (def.block && dist <= def.block.radius) sum += def.block.slow * 40
        }
      }
      score += n > 0 ? (sum / n) * 11 : 0
    }
    return score
  }

  private assaultCleared(c: CommanderState, climax: boolean): boolean {
    const s = this.state
    const reward = COMMANDER.assaultReward[0] + COMMANDER.assaultReward[1] * c.act
    this.income('assault', reward)
    // 零登陆：一艘都没让登岸，守得干净额外有奖（战斗来源）。
    if (c.landings === 0)
      this.income('zeroLanding', ECONOMY.zeroLanding[0] + ECONOMY.zeroLanding[1] * c.act)
    s.coreHp = Math.min(s.coreMax, s.coreHp + 2)
    // 受损但没被摧毁的工事，进攻间隙回复 25% 耐久。
    for (const tower of s.towers.values())
      if (tower.state === 'ok') tower.hp = Math.min(tower.maxHp, tower.hp + tower.maxHp * 0.25)
    this.events.push({ type: 'assaultClear', act: c.act, climax, reward })
    s.best = Math.max(s.best, c.act * 10 + c.assault + 1)
    if (climax) {
      const actReward = ACTS[c.act].reward
      this.income('act', actReward)
      this.events.push({ type: 'actClear', act: c.act, reward: actReward })
      if (c.act === 3) {
        s.phase = 'victory'
        this.events.push({ type: 'victory' })
        return true
      }
    }
    return false
  }

  getPad(id: string): PadDef | undefined {
    const known = this.pads.get(id)
    if (known) return known
    let ground = this.groundPads.get(id)
    if (!ground) {
      ground = groundPadById(id) ?? undefined
      if (ground) this.groundPads.set(id, ground)
    }
    return ground
  }

  /** 这个位现在不能建的原因（能建则 null）：地面位要离其它工事够远。 */
  placementProblem(padId: string): string | null {
    const pad = this.getPad(padId)
    if (!pad) return '这里不能建造'
    if (this.state.towers.has(padId)) return '这里已经有工事了'
    if (pad.site === 'ground')
      for (const tower of this.state.towers.values()) {
        const at = this.getPad(tower.padId)
        if (at && Math.hypot(at.x - pad.x, at.z - pad.z) < GROUND_SPACING - 1e-6)
          return '离旁边的工事太近'
      }
    return null
  }

  /** 渲染取走自上次以来的一次性事件。 */
  drainEvents(): DefenseEvent[] {
    const out = this.events
    this.events = []
    return out
  }

  /** 重新开一局（保留最高波数记录）。 */
  restart(): void {
    const best = this.state.best
    Object.assign(this.state, this.freshState(best))
    this.accumulator = 0
    this.sinceIncome = 0
    this.reliefAcc = 0
    this.reliefSpent = 0
    this.reliefOn = false
    this.nextId = 1
    this.checkpoint = null
    this.events = []
    // 地面位登记回到只剩固定位（新一局还没建任何地面工事）。
    this.pads.clear()
    for (const pad of this.padList) this.pads.set(pad.id, pad)
    for (const padId of this.state.towers.keys()) {
      const pad = this.getPad(padId)
      if (pad) this.pads.set(padId, pad)
    }
  }

  /**
   * 一个登陆口的防守「画像」（1.18.3 §7.1）：不是一个总分，而是按维度分开——对轻型 / 木盾 / 铁甲的有效火力
   * （走廊末 40 米上能打海面的工事，每秒伤害 × 克制倍率）、对陆地的火力（行军路线上的平均值）、
   * 对空火力、障碍强度（最强的拖慢比例）、侦察覆盖（最强的射程光环）。
   * R1 只算不用；R2 起指挥官据此挑玩家最缺的那一维对应的战术。
   */
  defenseProfile(corridor: Corridor): DefenseProfile {
    const out: DefenseProfile = {
      light: 0,
      shield: 0,
      plate: 0,
      ground: 0,
      air: 0,
      block: 0,
      recon: 0,
    }
    const towers = [...this.state.towers.values()].filter((t) => t.state === 'ok')
    const covering = (x: number, z: number, fn: (def: TierDef, dist: number) => void) => {
      for (const tower of towers) {
        const pad = this.getPad(tower.padId)!
        fn(this.statsOf(tower), Math.hypot(pad.x - x, pad.z - z))
      }
    }
    const route = buildRoute(corridor.id, corridor.points)
    let samples = 0
    for (let d = Math.max(0, route.length - 40); d <= route.length; d += 4) {
      const p = routePose(route, d)
      samples++
      covering(p.x, p.z, (def, dist) => {
        if (def.block && dist <= def.block.radius) out.block = Math.max(out.block, def.block.slow)
        if (!def.weapon || !def.damageType || dist > def.range) return
        const dps = def.damage / def.interval
        if (def.targets.includes('surface'))
          for (const armor of ['light', 'shield', 'plate'] as const)
            out[armor] += dps * damageMultiplier(def.damageType, armor)
        if (def.targets.includes('air')) out.air += dps * damageMultiplier(def.damageType, 'flyer')
      })
    }
    for (const armor of ['light', 'shield', 'plate', 'air'] as const) out[armor] /= samples || 1
    const gate = this.map.gates.find((g) => g.id === corridor.gate)
    if (gate) {
      const march = marchRoute(gate)
      let n = 0
      for (let d = 0; d <= march.length; d += 4) {
        const p = routePose(march, d)
        n++
        covering(p.x, p.z, (def, dist) => {
          if (def.block && dist <= def.block.radius) out.block = Math.max(out.block, def.block.slow)
          if (def.weapon && def.damageType && def.targets.includes('ground') && dist <= def.range)
            out.ground += (def.damage / def.interval) * damageMultiplier(def.damageType, 'light')
        })
      }
      out.ground /= n || 1
      for (const tower of towers) {
        const aura = TIERS[tower.kind].aura
        const pad = this.getPad(tower.padId)!
        if (aura && Math.hypot(pad.x - gate.x, pad.z - gate.z) <= aura.radius + 20)
          out.recon = Math.max(out.recon, aura.range)
      }
    }
    return out
  }

  /**
   * 侦察情报的档位（1.18.3 §7.3）：0 = 没有侦察设施；1 = 烽火台 / 灯塔（提前知道进攻方向）；
   * 2 = 信号塔（再知道战术）；3 = 雷达站（再知道来袭的构成）。取完好的侦察链里最高的一级。
   */
  intelLevel(): 0 | 1 | 2 | 3 {
    let level = 0
    for (const tower of this.state.towers.values()) {
      const def = TIERS[tower.kind]
      if (def.chain !== 'recon' || tower.state !== 'ok') continue
      level = Math.max(level, def.tier <= 2 ? 1 : def.tier === 3 ? 2 : 3)
    }
    return level as 0 | 1 | 2 | 3
  }

  /** 玩家此刻看不看得到进攻方向：出击后船都下水了，谁都看得见；在那之前要有侦察链。 */
  targetKnown(): boolean {
    return this.state.commander.phase === 'assault' || this.intelLevel() >= 1
  }

  // ---------- 指令 ----------

  /** 一座工事此刻的有效数据：当前级的数据表 + 侦察链光环给的射程加成。 */
  statsOf(tower: Tower): TierDef {
    const def = TIERS[tower.kind]
    if (!def.weapon) return def
    const pad = this.getPad(tower.padId)!
    let bonus = 0
    for (const other of this.state.towers.values()) {
      const aura = TIERS[other.kind].aura
      if (!aura || other.state !== 'ok') continue
      const at = this.getPad(other.padId)!
      if (Math.hypot(at.x - pad.x, at.z - pad.z) <= aura.radius) bonus = Math.max(bonus, aura.range)
    }
    return bonus > 0 ? { ...def, range: def.range * (1 + bonus) } : def
  }

  /** 这个位能建哪些链（按位类型）。 */
  canBuildHere(padId: string, chain: ChainId): boolean {
    const pad = this.getPad(padId)
    return !!pad && canBuildOn(chain, pad.site)
  }

  /** 建一条链的一级。 */
  build(padId: string, chain: ChainId = 'shot'): CommandResult {
    if (!isChainId(chain)) return { ok: false, reason: '未知工事' }
    const def = CHAINS[chain].tiers[0]!
    if (this.act < def.unlockAct)
      return { ok: false, reason: `${actPhrase(def.unlockAct)}解锁${def.name}` }
    const pad = this.getPad(padId)
    if (!pad) return { ok: false, reason: '这里不能建造' }
    if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
    if (this.state.towers.has(padId)) return { ok: false, reason: '这里已经有工事了' }
    if (!canBuildOn(chain, pad.site)) return { ok: false, reason: '这类工事不能建在这个位上' }
    const problem = this.placementProblem(padId)
    if (problem) return { ok: false, reason: problem }
    if (this.state.towers.size >= LIMITS.towers) return { ok: false, reason: '工事数量到上限了' }
    if (this.state.coins < def.cost) return { ok: false, reason: '金币不够' }
    this.state.coins -= def.cost
    this.pads.set(padId, pad)
    this.state.towers.set(padId, {
      padId,
      kind: def.id,
      hp: def.hp,
      maxHp: def.hp,
      state: 'ok',
      cooldown: 0.5,
      angle: 0,
      recoil: 0,
    })
    return { ok: true }
  }

  rebuildCost(padId?: string): number {
    const tower = padId ? this.state.towers.get(padId) : undefined
    return Math.round(
      tower
        ? totalInvestment(tower.kind) * TIERS[tower.kind].rebuildRate
        : TIERS.arrow.cost * TIERS.arrow.rebuildRate,
    )
  }

  /** 这座工事升一级会升成什么（链顶为 null）。 */
  upgradeTarget(padId: string): TierDef | null {
    const tower = this.state.towers.get(padId)
    return tower ? nextTier(tower.kind) : null
  }

  upgrade(padId: string): CommandResult {
    const tower = this.state.towers.get(padId)
    if (!tower || tower.state !== 'ok' || this.state.phase !== 'play')
      return { ok: false, reason: '当前无法升级' }
    const next = nextTier(tower.kind)
    if (!next) return { ok: false, reason: '已经是这条链的顶级' }
    if (this.act < next.unlockAct)
      return { ok: false, reason: `${actPhrase(next.unlockAct)}解锁${next.name}` }
    if (this.state.coins < next.cost) return { ok: false, reason: '金币不够' }
    this.state.coins -= next.cost
    const missing = tower.maxHp - tower.hp
    tower.kind = next.id
    tower.maxHp = next.hp
    tower.hp = Math.max(1, next.hp - missing)
    return { ok: true }
  }

  repairCost(padId: string): number {
    const t = this.state.towers.get(padId)
    return t && t.state === 'ok'
      ? Math.ceil((1 - t.hp / t.maxHp) * totalInvestment(t.kind) * 0.3)
      : 0
  }

  repair(padId: string): CommandResult {
    const t = this.state.towers.get(padId)
    if (!t || t.state !== 'ok' || t.hp >= t.maxHp || this.state.phase !== 'play')
      return { ok: false, reason: '无需修理' }
    const cost = this.repairCost(padId)
    if (this.state.coins < cost) return { ok: false, reason: '金币不够' }
    this.state.coins -= cost
    t.hp = t.maxHp
    return { ok: true }
  }

  rebuild(padId: string): CommandResult {
    const tower = this.state.towers.get(padId)
    if (!tower || tower.state !== 'ruin') return { ok: false, reason: '这里没有废墟' }
    if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
    const cost = this.rebuildCost(padId)
    if (this.state.coins < cost) return { ok: false, reason: '金币不够' }
    this.state.coins -= cost
    tower.state = 'ok'
    tower.hp = tower.maxHp
    tower.cooldown = 0.5
    return { ok: true }
  }

  sellRefund(padId?: string): number {
    const t = padId ? this.state.towers.get(padId) : undefined
    return Math.round(
      t
        ? totalInvestment(t.kind) * TIERS[t.kind].refundRate
        : TIERS.arrow.cost * TIERS.arrow.refundRate,
    )
  }

  sell(padId: string): CommandResult {
    const tower = this.state.towers.get(padId)
    if (!tower) return { ok: false, reason: '这里没有工事' }
    if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
    if (tower.state === 'ok') this.state.coins += this.sellRefund(padId)
    this.state.towers.delete(padId)
    return { ok: true }
  }

  /** 整备期点「启航」：开始本幕的第一次巡航（只有开局与过幕之后才有整备期）。 */
  startAct(): CommandResult {
    const c = this.state.commander
    if (this.state.phase !== 'play' || c.phase !== 'prep')
      return { ok: false, reason: '现在不在整备期' }
    c.phase = 'cruise'
    c.timer = ECONOMY.startCruise
    c.prongs = []
    // 整备期里母船有的是时间补给：启航时甲板是满的。
    this.state.mothership.stock = this.state.mothership.stockMax
    return { ok: true }
  }

  /** 现在能不能点海上的战利品箱：只在非战斗阶段（整备 / 巡航 / 撤退）。 */
  canCollectCrates(): boolean {
    const c = this.state.commander
    return (
      this.state.phase === 'play' &&
      (c.phase === 'prep' || c.phase === 'cruise' || c.phase === 'retreat')
    )
  }

  /** 玩家点海上的战利品箱：只在非战斗阶段，打仗时顾不上。 */
  collectCrate(id: number): CommandResult {
    if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
    if (!this.canCollectCrates()) return { ok: false, reason: '海盗还在进攻，等打退了再去捞' }
    const got = collectCrateById(this.state.logistics, id, this.logisticsContext(false))
    return got > 0 ? { ok: true } : { ok: false, reason: '这只箱子已经沉了' }
  }

  /** 玩家点补给包：随时可收（整备期里没有新包，但已有的包还能收）。 */
  collectPack(id: number): CommandResult {
    if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
    const got = collectPackById(this.state.logistics, id, this.logisticsContext(false))
    return got > 0 ? { ok: true } : { ok: false, reason: '这个补给包已经没了' }
  }

  /** 按母船此刻的状态估计离集结还有多久：巡航里取「倒计时」与「开到入口的航程」中较长的。 */
  musterEta(): number {
    const c = this.state.commander
    if (c.phase !== 'cruise') return c.phase === 'retreat' ? Infinity : 0
    const main = this.map.corridors.find((k) => k.id === c.targetCorridor)
    const travel = main
      ? ringAhead(this.map, this.state.mothership.s, main.ringS) / COMMANDER.cruiseSpeed
      : 0
    return Math.max(c.timer, travel)
  }

  private stations(chain: 'supply' | 'harbor'): Station[] {
    const out: Station[] = []
    for (const tower of this.state.towers.values()) {
      const def = TIERS[tower.kind]
      if (tower.state === 'ok' && def.chain === chain)
        out.push({ pad: this.getPad(tower.padId)!, def })
    }
    return out
  }

  private logisticsContext(live = true): LogisticsContext {
    const c = this.state.commander
    const calm =
      live && this.state.phase === 'play' && (c.phase === 'cruise' || c.phase === 'retreat')
    return {
      map: this.map,
      ground: this.ground,
      act: c.act,
      calm,
      aging: this.state.phase === 'play' && c.phase !== 'prep',
      crateAging: this.state.phase === 'play' && (c.phase === 'cruise' || c.phase === 'retreat'),
      boatsMayGo: calm && this.musterEta() > ECONOMY.boat.recall,
      depots: this.stations('supply'),
      docks: this.stations('harbor'),
      pay: (source, amount, x, z) => this.income(source, amount, x, z),
    }
  }

  /** 巡航/集结时玩家主动迎战：跳过剩余等待，剩余秒数 × 0.5 换金币。母船还没到位就等它到位。 */
  hurry(): CommandResult {
    const c = this.state.commander
    if (this.state.phase !== 'play' || (c.phase !== 'cruise' && c.phase !== 'muster'))
      return { ok: false, reason: '海盗正在进攻或撤退' }
    if (c.timer <= 0) return { ok: false, reason: '母船正在赶往集结点' }
    this.income('hurry', this.hurryBonus())
    c.timer = 0
    // 母船改去朝前最近的那条主攻走廊，不再绕远路。
    rushMainCorridor(c, this.state.mothership, this.map)
    return { ok: true }
  }

  hurryBonus(): number {
    const c = this.state.commander
    return c.phase === 'cruise' || c.phase === 'muster'
      ? Math.max(0, Math.floor(c.timer * COMMANDER.hurryBonus))
      : 0
  }

  /**
   * 存档只存「两次进攻之间」的状态：进攻中退出，恢复到这次集结前（`checkpoint`）。
   * 读回来以后指挥官从巡航重新开始（短巡航），母船补满。
   */
  save(): DefenseCheckpoint {
    const s = this.state
    const c = s.commander
    if ((c.phase === 'assault' || c.phase === 'muster' || s.phase === 'over') && this.checkpoint)
      return structuredClone({ ...this.checkpoint, best: s.best })
    const salvaged = s.logistics.wrecks.filter((w) => w.done).map((w) => w.id)
    return {
      version: 4,
      commander: {
        actTactics: [...c.actTactics],
        lastTactic: c.lastTactic,
        lastHurt: c.lastHurt,
      },
      income: { ...s.income },
      ...(c.phase === 'prep' ? { prep: true as const } : {}),
      ...(salvaged.length ? { salvaged } : {}),
      act: c.act,
      assault: c.assault,
      totalAssaults: c.totalAssaults,
      tension: c.tension,
      mothershipS: s.mothership.s,
      coins: s.coins,
      coreHp: s.coreHp,
      best: s.best,
      // 冷却与后坐力是运行时状态，存档里统一归位（读回来也是这样），存档才可比较。
      towers: [...s.towers.values()].map((t) => ({ ...t, cooldown: 0.5, recoil: 0 })),
    }
  }

  restore(value: unknown): boolean {
    const save = parseCheckpoint(value, (id) => this.getPad(id))
    if (!save) return false
    this.restart()
    for (const t of save.towers) this.pads.set(t.padId, this.getPad(t.padId)!)
    const s = this.state
    Object.assign(s, {
      phase: 'play',
      coins: save.coins,
      coreHp: save.coreHp,
      coreMax: CORE.maxHp,
      best: Math.max(s.best, save.best),
      towers: new Map(save.towers.map((t) => [t.padId, { ...t, cooldown: 0.5, recoil: 0 }])),
    })
    // 读档回到「两次进攻之间」：从短巡航重新开始；只有存档时就在整备期，才回整备期。
    Object.assign(s.commander, freshCommander(), {
      phase: save.prep ? 'prep' : 'cruise',
      act: save.act,
      assault: save.assault,
      totalAssaults: save.totalAssaults,
      tension: save.tension,
      timer: save.prep ? 0 : COMMANDER.cruise[1],
      ...(save.commander ?? {}),
    })
    if (save.income) Object.assign(s.income, save.income)
    // 包、车、艇、箱子不存档，读档后重新生成；已打捞的沉船点按幕记录。
    s.logistics.wreckAct = save.act
    for (const w of s.logistics.wrecks) w.done = !!save.salvaged?.includes(w.id)
    s.mothership.s = save.mothershipS % this.map.ring.length
    s.mothership.v = 0
    resetEscorts(s.mothership, save.act, this.map.ring.length)
    if (isClimax(s.commander)) s.mothership.stockMax = COMMANDER.climaxStockMax
    s.mothership.stock = s.mothership.stockMax
    this.checkpoint = structuredClone(save)
    return true
  }

  retry(): CommandResult {
    if (this.state.phase !== 'over' || !this.checkpoint)
      return { ok: false, reason: '没有可重试的进度' }
    const best = this.state.best
    this.restore(this.checkpoint)
    this.state.best = best
    return { ok: true }
  }

  // ---------- 测试台（开发版 / ?defenseTest=1） ----------

  /**
   * 直接跳到某一幕的某次进攻（`assault` = 本幕常规次数时是幕末总攻），清场后从短巡航开始；
   * 金币至少补到这一幕的测试预算，已建的工事保留。
   */
  debugJump(act: ActId, assault = 0): void {
    const s = this.state
    if (s.phase !== 'play') this.restart()
    const c = s.commander
    s.enemies = []
    s.shells = []
    Object.assign(c, freshCommander(), {
      phase: 'cruise',
      act,
      assault: Math.min(assault, ACTS[act].assaults),
      totalAssaults: c.totalAssaults,
      tension: c.tension,
      timer: 8,
    })
    s.mothership.v = 0
    resetEscorts(s.mothership, act, this.map.ring.length)
    s.mothership.stockMax = isClimax(c) ? COMMANDER.climaxStockMax : COMMANDER.stockMax
    s.mothership.stock = s.mothership.stockMax
    s.coins = Math.max(s.coins, DEBUG_COINS[act])
    s.coreHp = s.coreMax
    this.checkpoint = null
  }

  /** 跳过等待：巡航计时清零、母船直接停到主攻走廊入口、侦察算回报，马上进入集结。 */
  debugAssaultNow(): void {
    const s = this.state
    const c = s.commander
    if (s.phase !== 'play' || c.phase === 'assault') return
    if (c.phase === 'prep') this.startAct()
    if (c.phase === 'retreat') {
      c.phase = 'cruise'
      c.timer = 0
      return
    }
    if (c.phase === 'cruise') {
      c.timer = 0
      if (!c.prongs.length) stepCommander(c, s.mothership, this.host, 0)
      const main = this.map.corridors.find((k) => k.id === c.targetCorridor)
      if (main) {
        s.mothership.s = main.ringS
        s.mothership.v = 0
      }
      for (const e of s.mothership.escorts) {
        const prong = c.prongs.find((p) => s.mothership.escorts.indexOf(e) === p.source)
        const k = prong && this.map.corridors.find((x) => x.id === prong.corridor)
        if (k) {
          e.s = k.ringS
          e.v = 0
          e.mode = 'station'
        }
      }
      for (const e of s.enemies) if (e.role === 'scout') e.alive = false
      s.enemies = s.enemies.filter((e) => e.alive)
      if (c.scout === 'none' || c.scout === 'out') c.scout = 'back'
    } else if (c.phase === 'muster') c.timer = Math.min(c.timer, 3)
  }

  // ---------- 推进 ----------

  step(dt: number): void {
    if (!(dt > 0)) return
    this.accumulator += Math.min(dt, 1)
    while (this.accumulator >= SUBSTEP - 1e-9) {
      this.accumulator -= SUBSTEP
      this.tick(SUBSTEP)
    }
  }

  private tick(dt: number): void {
    const s = this.state
    if (s.phase !== 'play') {
      this.settleSinking(dt)
      this.updateShells(dt)
      return
    }
    stepCommander(s.commander, s.mothership, this.host, dt)
    if (s.phase !== 'play') return
    stepLogistics(s.logistics, this.logisticsContext(), dt)
    this.stepRelief(dt)
    this.moveEnemies(dt)
    this.updateTowers(dt)
    this.updateShells(dt)
    this.settleSinking(dt)
    if (this.debugInvincible && s.coreHp < 1) s.coreHp = 1
    if (s.coreHp <= 0) {
      s.coreHp = 0
      s.phase = 'over'
      this.events.push({ type: 'over', act: s.commander.act })
    }
  }

  /** 距上一笔（非集资）进账过了多少秒：集资只在“真的卡死”——没钱且一直没有任何进账——时才开。 */
  private sinceIncome = 0
  private reliefAcc = 0
  /** 这一幕已经集资补了多少（每幕上限 `ECONOMY.relief.perAct`）。 */
  private reliefSpent = 0
  private reliefAct: ActId = 1
  private reliefOn = false

  /**
   * 村民集资：钱包低于「最便宜的一级工事」，**并且已经 `grace` 秒没有任何其他进账**（击沉赏金、补给、打捞都算）
   * 才开：每秒进账一点、补到够造一座箭塔为止。正常对局里钱总在流动，不会触发；只有“被抢光、
   * 又没有火力去赚钱”的死局才会。只补到门槛，不会攒出更多；钱够了立刻停。
   */
  private stepRelief(dt: number): void {
    const s = this.state
    const need = TIERS.arrow.cost
    this.sinceIncome += dt
    if (s.coins >= need) {
      this.reliefAcc = 0
      if (this.reliefOn) {
        this.reliefOn = false
        this.events.push({ type: 'relief', on: false })
      }
      return
    }
    if (this.sinceIncome < ECONOMY.relief.grace) {
      this.reliefAcc = 0
      return
    }
    if (!this.reliefOn) {
      this.reliefOn = true
      this.events.push({ type: 'relief', on: true })
    }
    if (this.reliefAct !== s.commander.act) {
      this.reliefAct = s.commander.act
      this.reliefSpent = 0
    }
    const left = ECONOMY.relief.perAct - this.reliefSpent
    if (left < 1) return
    this.reliefAcc += ECONOMY.relief.rate * dt
    const whole = Math.min(Math.floor(this.reliefAcc), need - s.coins, left)
    if (whole >= 1) {
      this.reliefAcc -= whole
      this.reliefSpent += whole
      this.income('relief', whole)
    }
  }

  private spawn(
    kind: EnemyKind,
    route: Route,
    opts: Parameters<CommanderHost['dispatch']>[2],
  ): boolean {
    if (this.state.enemies.length >= LIMITS.enemies) return false
    const def = ENEMIES[kind]
    // 重型空中单位有在场上限（面数预算，1.18.3 §14.3）。
    if (def.cap && this.state.enemies.filter((e) => e.alive && e.kind === kind).length >= def.cap)
      return false
    const scout = opts.role === 'scout'
    // 空中单位不走海图走廊：从带队船的位置直线飞向要炸的工事。
    let targetPad: string | null | undefined
    if (def.bomb) {
      const from = routePose(route, 0)
      targetPad = this.airTarget(from.x, from.z)
      route = this.airRoute(from, targetPad, `air-${this.nextId}`)
    }
    // 远程炮船：开到外海的炮击位置停下，打完驶离。
    const hold = opts.hold ?? def.standoff
    const hp = Math.round(def.hp * hpMultiplier(this.state.commander.totalAssaults))
    const id = this.nextId++
    const start = routePose(route, 0)
    this.events.push({ type: 'launch', x: start.x, z: start.z, kind, role: opts.role })
    this.state.enemies.push({
      id,
      kind,
      route,
      s: 0,
      hp,
      maxHp: hp,
      speed: scout ? def.speed * COMMANDER.scoutSpeed : def.speed * (0.82 + unit(id, 2) * 0.36),
      // 侦察船走中线（原路往返）；进攻船各走各的偏移。
      lat: scout ? 0 : (unit(id, 1) - 0.5) * 5,
      phase: unit(id, 3) * Math.PI * 2,
      role: opts.role,
      prong: opts.prong,
      wait: opts.wait,
      delay: opts.delay,
      hold: hold ? { s: Math.max(0, route.length - hold.back), seconds: hold.seconds } : undefined,
      suppressLead: opts.suppressLead,
      targetPad,
      bombs: def.bomb?.count,
      landed: false,
      // 空中单位飞到位后等这么久投第一枚（撞上去的风筝不等）。
      landTimer: def.bomb && !def.bomb.kamikaze ? 1.5 : 0,
      flash: 0,
      alive: true,
      sink: 0,
      gunCooldown: 1,
    })
    return true
  }

  /** 出击命令：各路排队等着的船按吊下水的顺序，一艘接一艘出发。 */
  private release(): void {
    const rank = new Map<number, number>()
    for (const e of this.state.enemies) {
      if (!e.alive || e.wait !== Infinity) continue
      const k = rank.get(e.prong) ?? 0
      rank.set(e.prong, k + 1)
      e.wait = k * COMMANDER.dispatchGap + (e.delay ?? 0)
    }
  }

  private moveEnemies(dt: number): void {
    const s = this.state
    for (const enemy of s.enemies) {
      if (!enemy.alive) continue
      const def = ENEMIES[enemy.kind]
      enemy.flash = Math.max(0, enemy.flash - dt * 5)
      if (enemy.wait > 0) {
        // 在船舷边排队：不走、不开火。
        enemy.wait = Math.max(0, enemy.wait - dt)
        continue
      }
      if (enemy.fleeing) {
        // 抢够了：沿原航线倒退着驶离（渲染按倒车转向），退到起点就消失；路上仍然可以被击沉。
        enemy.s = Math.max(0, enemy.s - enemy.speed * dt)
        if (enemy.s <= 0) {
          enemy.alive = false
          enemy.sink = 1
        }
        continue
      }
      if (enemy.suppressLead !== undefined && !enemy.landed) {
        // 掩护突击：同一路的炮艇还在赶往压制位置就先等着；都到位（或被击沉）后再等 lead 秒。
        const pending = s.enemies.some(
          (o) =>
            o.alive &&
            o.prong === enemy.prong &&
            o.hold &&
            o.suppressLead === undefined &&
            !o.fleeing &&
            o.s < o.hold.s - 0.5,
        )
        if (pending) continue
        enemy.suppressLead = Math.max(0, enemy.suppressLead - dt)
        if (enemy.suppressLead > 0) continue
      }
      if (!enemy.landed) {
        // 压制中的炮艇停在压制位置，倒计时结束才继续前进。
        const hold = enemy.hold
        let limit = enemy.route.length
        if (hold && hold.seconds > 0) {
          limit = Math.min(limit, hold.s)
          if (enemy.s >= hold.s - 1e-6) hold.seconds = Math.max(0, hold.seconds - dt)
        }
        // 工事链的拦截：近岸时被木栅 / 石墙 / 碉堡拖慢（取最强的一个）。
        const slow =
          enemy.role === 'scout' || def.domain === 'air' ? 0 : this.blockAt(enemyPose(enemy)).slow
        enemy.s = Math.min(limit, enemy.s + enemy.speed * (1 - slow) * dt)
        // 远程炮船打完了就掉头驶离（不靠岸）。
        if (def.standoff && hold && hold.seconds <= 0) enemy.fleeing = true
      }
      const pose = enemyPose(enemy)
      if (def.bomb) {
        this.stepAir(enemy, pose, dt)
        continue
      }
      if (enemy.role === 'scout') {
        if (enemy.s >= enemy.route.length) {
          // 回到母船：报信，收起来。
          enemy.alive = false
          enemy.sink = 1
          s.commander.scout = 'back'
          this.events.push({ type: 'scout', result: 'back', gate: s.commander.targetGate })
        }
        continue
      }
      if (def.suicide) {
        // 火船：不开火、不登陆；离最近的工事够近，或者已经开到航线终点，就自爆。
        const near = this.nearestTower(pose.x, pose.z, def.suicide.trigger)
        if (near || enemy.s >= enemy.route.length) this.detonate(enemy, pose)
        continue
      }
      if (def.gun) {
        enemy.gunCooldown -= dt
        if (enemy.gunCooldown <= 0) {
          const target = this.nearestTower(pose.x, pose.z, def.gun.range)
          if (target) {
            if (s.shells.length < LIMITS.projectiles) {
              enemy.gunCooldown = def.gun.interval
              const pad = this.getPad(target.padId)!
              const dist = Math.hypot(pose.x - pad.x, pose.z - pad.z)
              s.shells.push({
                id: this.nextId++,
                sx: pose.x,
                sy: -11,
                sz: pose.z,
                ex: pad.x,
                ez: pad.z,
                ey: (pad.lift ?? 0) + 1.8 * (pad.scale ?? 1),
                t: 0,
                duration: Math.max(0.15, dist / (def.weapon === 'bullet' ? 85 : 32)),
                weapon: def.weapon,
                dtype: def.damageType,
                damage: def.gun.damage,
                splash: 0,
                targetPad: target.padId,
              })
              this.events.push({ type: 'enemyShot', x: pose.x, z: pose.z, weapon: def.weapon })
            }
          }
        }
      }
      if (!enemy.landed && enemy.s >= enemy.route.length) {
        enemy.landed = true
        enemy.landTimer = def.ground ? LANDING.hqInterval : LANDING.firstDelay
        if (!def.ground) {
          s.commander.landings++
          this.events.push({ type: 'landed', kind: enemy.kind, x: pose.x, z: pose.z })
          this.unloadMarines(enemy, pose)
        }
      }
      if (enemy.landed) {
        enemy.landTimer -= dt
        if (enemy.landTimer <= 0) {
          // 工事链挡着，洗劫 / 攻击的间隔更长。
          const guard = 1 + this.blockAt(pose).guard
          if (def.ground) {
            // 登陆兵到了总部：攻击总部（唯一会扣总部耐久的来源）。
            enemy.landTimer = LANDING.hqInterval * guard
            s.coreHp -= def.landDamage
            this.events.push({
              type: 'raid',
              kind: enemy.kind,
              x: pose.x,
              z: pose.z,
              damage: def.landDamage,
              stolen: 0,
              hq: true,
            })
          } else {
            // 船在滩头洗劫：只抢金币。
            enemy.landTimer = LANDING.interval * guard
            // 保底线以下抢不动：玩家永远留得下一件便宜工事的本钱。
            const stolen = Math.min(Math.max(0, s.coins - LANDING.coinFloor), def.steal)
            s.coins -= stolen
            enemy.looted = (enemy.looted ?? 0) + stolen
            enemy.trips = (enemy.trips ?? 0) + 1
            this.events.push({
              type: 'raid',
              kind: enemy.kind,
              x: pose.x,
              z: pose.z,
              damage: 0,
              stolen,
            })
            // 抢够了回数就掉头走（不论抢到多少），洗劫不再是无底洞，船也不会赖着不走。
            if (enemy.trips >= LANDING.plunderTrips) {
              enemy.fleeing = true
              this.events.push({
                type: 'fled',
                kind: enemy.kind,
                x: pose.x,
                z: pose.z,
                looted: enemy.looted,
              })
            }
          }
        }
      }
    }
  }

  /** 空中单位挑目标：离它最近的重炮（炮击 / 重击链）优先，其次别的开火工事，再次其余；没有工事 → null（炸总部）。 */
  private airTarget(x: number, z: number): string | null {
    let best: string | null = null
    let bestScore = Infinity
    for (const tower of this.state.towers.values()) {
      if (tower.state !== 'ok') continue
      const def = TIERS[tower.kind]
      const pad = this.getPad(tower.padId)!
      const rank = def.chain === 'artillery' || def.chain === 'heavy' ? 0 : def.weapon ? 1 : 2
      const score = rank * 1000 + Math.hypot(pad.x - x, pad.z - z)
      if (score < bestScore) {
        bestScore = score
        best = tower.padId
      }
    }
    return best
  }

  private airRoute(from: { x: number; z: number }, targetPad: string | null, id: string): Route {
    const pad = targetPad ? this.getPad(targetPad) : undefined
    const to: XZ = pad ? [pad.x, pad.z] : HQ_POSITION
    // 起点和终点重合时航线长度为零：挪开一点。
    const start: XZ =
      Math.hypot(to[0] - from.x, to[1] - from.z) < 0.5 ? [to[0] - 0.5, to[1]] : [from.x, from.z]
    return buildRoute(id, [start, to])
  }

  /**
   * 空中单位：直线飞到目标工事头顶，按间隔投弹（目标吃全额，半径内其余按比例），投完返航；风筝是连罐撞上去。
   * 目标中途垮了就换一个；岛上没有工事时改炸总部。
   */
  private stepAir(enemy: Enemy, pose: { x: number; z: number }, dt: number): void {
    const def = ENEMIES[enemy.kind]
    const bomb = def.bomb!
    const s = this.state
    const tower = enemy.targetPad ? s.towers.get(enemy.targetPad) : undefined
    if ((enemy.targetPad && tower?.state !== 'ok') || (!enemy.targetPad && s.towers.size > 0)) {
      const next = this.airTarget(pose.x, pose.z)
      if (next !== (enemy.targetPad ?? null)) {
        enemy.targetPad = next
        enemy.route = this.airRoute(pose, next, `air-${enemy.id}-${this.nextId++}`)
        enemy.s = 0
        return
      }
    }
    if (enemy.s < enemy.route.length) return
    enemy.landTimer -= dt
    if (enemy.landTimer > 0) return
    enemy.landTimer = bomb.interval
    enemy.bombs = (enemy.bombs ?? bomb.count) - 1
    if (enemy.targetPad) {
      const at = this.getPad(enemy.targetPad)!
      for (const other of [...s.towers.values()]) {
        if (other.state !== 'ok') continue
        const pad = this.getPad(other.padId)!
        const hit = other.padId === enemy.targetPad
        if (!hit && Math.hypot(pad.x - at.x, pad.z - at.z) > bomb.radius) continue
        this.damageTower(
          other.padId,
          hit ? bomb.damage : bomb.damage * bomb.splash,
          true,
          'blast',
          def.damageType,
        )
      }
      this.events.push({
        type: 'blast',
        x: at.x,
        z: at.z,
        padId: enemy.targetPad,
        radius: Math.max(3, bomb.radius),
        bomb: true,
      })
    } else {
      s.coreHp -= def.landDamage
      this.events.push({
        type: 'raid',
        kind: enemy.kind,
        x: pose.x,
        z: pose.z,
        damage: def.landDamage,
        stolen: 0,
        hq: true,
      })
    }
    if (bomb.kamikaze) {
      enemy.alive = false
      enemy.sink = 0.001
    } else if (enemy.bombs <= 0) enemy.fleeing = true
  }

  /** 这件武器够不够得着这个敌人：作战域对得上，或者是射击链打低空的风筝。 */
  private reaches(def: TierDef, enemy: EnemyDef): boolean {
    return def.targets.includes(enemy.domain) || (def.lowAir && enemy.low === true)
  }

  /** 船靠岸：放出登陆兵，沿这个登陆口的陆路行军路线去攻占总部。 */
  private unloadMarines(ship: Enemy, at: { x: number; z: number }): void {
    const def = ENEMIES[ship.kind]
    if (ship.unloaded || !def.marines) return
    ship.unloaded = true
    // 船停在哪个登陆口的泊位上，就走哪条路线。
    let gate = this.map.gates[0]
    let best = Infinity
    for (const g of this.map.gates) {
      const d = Math.hypot(g.x - at.x, g.z - at.z)
      if (d < best) {
        best = d
        gate = g
      }
    }
    if (!gate) return
    const route = marchRoute(gate)
    const mdef = ENEMIES.marine
    const strength = MARINE_ACT[this.state.commander.act]
    for (let k = 0; k < def.marines + strength.extra; k++) {
      if (this.state.enemies.length >= LIMITS.enemies) return
      const hp = Math.round(
        mdef.hp * strength.hp * hpMultiplier(this.state.commander.totalAssaults),
      )
      const id = this.nextId++
      this.state.enemies.push({
        id,
        kind: 'marine',
        armorClass: strength.armorClass,
        route,
        s: 0,
        hp,
        maxHp: hp,
        speed: mdef.speed * (0.9 + unit(id, 2) * 0.2),
        // 士兵并排走，不排成一条线。
        lat: (unit(id, 1) - 0.5) * 1.6,
        phase: unit(id, 3) * Math.PI * 2,
        role: 'assault',
        prong: ship.prong,
        wait: k * LANDING.marineGap,
        landed: false,
        landTimer: 0,
        flash: 0,
        alive: true,
        sink: 0,
        gunCooldown: 1,
      })
    }
  }

  /** 工事受伤：耐久归零变废墟（`lethal` 为 false 时最多打到 1 点耐久）。只动工事，从不碰防线。 */
  private damageTower(
    padId: string,
    damage: number,
    lethal = true,
    cause: WeaponKind | 'blast' = 'shell',
    dtype?: DamageType,
  ): void {
    const tower = this.state.towers.get(padId)
    if (!tower || tower.state !== 'ok') return
    // 海盗打工事按材质结算（1.18.3 §3.4）：火克木构、爆破克石构、穿甲克钢混，箭与枪弹对建筑都打折。
    const hit = dtype ? damage * structureMultiplier(dtype, TIERS[tower.kind].material) : damage
    tower.hp = Math.max(lethal ? 0 : 1, tower.hp - hit)
    this.events.push({ type: 'towerHit', padId, cause })
    if (tower.hp === 0) {
      tower.state = 'ruin'
      this.state.commander.towersLost++
      this.events.push({ type: 'towerDown', padId })
    }
  }

  /** 火船自爆：最近的工事吃全额伤害，爆炸半径内的其余工事按比例受伤；火船自毁（不给赏金、不算登陆）。 */
  private detonate(enemy: Enemy, at: { x: number; z: number }): void {
    const def = ENEMIES[enemy.kind].suicide!
    const target = this.nearestTower(at.x, at.z, def.radius)
    for (const tower of [...this.state.towers.values()]) {
      if (tower.state !== 'ok') continue
      const pad = this.getPad(tower.padId)!
      if (Math.hypot(pad.x - at.x, pad.z - at.z) > def.radius) continue
      this.damageTower(
        tower.padId,
        tower === target ? def.damage : def.damage * def.splash,
        true,
        'blast',
        ENEMIES[enemy.kind].damageType,
      )
    }
    enemy.alive = false
    enemy.sink = 0.001
    this.events.push({
      type: 'blast',
      x: at.x,
      z: at.z,
      padId: target?.padId ?? null,
      radius: def.radius,
    })
  }

  /** 母船舷炮：朝射程内最近的工事打一发（只掉耐久）。 */
  private fireBroadside(from: readonly [number, number], range: number, damage: number): boolean {
    const target = this.nearestTower(from[0], from[1], range)
    if (!target || this.state.shells.length >= LIMITS.projectiles) return false
    const pad = this.getPad(target.padId)!
    const dist = Math.hypot(from[0] - pad.x, from[1] - pad.z)
    this.state.shells.push({
      id: this.nextId++,
      sx: from[0],
      sy: 4,
      sz: from[1],
      ex: pad.x,
      ez: pad.z,
      ey: (pad.lift ?? 0) + 1.8 * (pad.scale ?? 1),
      t: 0,
      duration: Math.max(0.5, dist / BROADSIDE.speed),
      weapon: 'shell',
      dtype: 'blast',
      damage,
      splash: 0,
      targetPad: target.padId,
      nonLethal: true,
    })
    this.events.push({ type: 'broadside', x: from[0], z: from[1], padId: target.padId })
    return true
  }

  /** (x, z) 处受工事链拦截的程度：航速降低比例、洗劫间隔延长比例（各取半径内最强的）。 */
  private blockAt(at: { x: number; z: number }): { slow: number; guard: number } {
    let slow = 0,
      guard = 0
    for (const tower of this.state.towers.values()) {
      const block = TIERS[tower.kind].block
      if (!block || tower.state !== 'ok') continue
      const pad = this.getPad(tower.padId)!
      if (Math.hypot(pad.x - at.x, pad.z - at.z) > block.radius) continue
      slow = Math.max(slow, block.slow)
      guard = Math.max(guard, block.guard)
    }
    return { slow, guard }
  }

  private nearestTower(x: number, z: number, range: number): Tower | null {
    let best: Tower | null = null,
      bestDist = range
    for (const tower of this.state.towers.values()) {
      if (tower.state !== 'ok') continue
      const pad = this.getPad(tower.padId)!
      const dist = Math.hypot(pad.x - x, pad.z - z)
      if (dist <= bestDist) {
        bestDist = dist
        best = tower
      }
    }
    return best
  }

  private updateTowers(dt: number): void {
    for (const tower of this.state.towers.values()) {
      tower.recoil = Math.max(0, tower.recoil - dt * 4)
      if (tower.state !== 'ok') continue
      tower.cooldown -= dt
      const def = this.statsOf(tower)
      // 不开火的（木栅、烽火台、瞭望台）与只打空中的（高射炮：空中敌人第三幕才有）不找目标。
      if (!def.weapon || def.targets.length === 0) continue
      const pad = this.getPad(tower.padId)!
      // 目标：只找够得着的作战域；先挑自己克制的护甲类型（`prefer` 靠前的优先），同档里打沿航线走得最远的。
      let target: Enemy | null = null
      let targetRank = Infinity
      for (const enemy of this.state.enemies) {
        const edef = ENEMIES[enemy.kind]
        if (!enemy.alive || (enemy.wait > 0 && edef.ground)) continue
        if (!this.reaches(def, edef)) continue
        const pose = enemyPose(enemy)
        if (Math.hypot(pose.x - pad.x, pose.z - pad.z) > def.range) continue
        const at = def.prefer.indexOf(enemy.armorClass ?? edef.armorClass)
        const rank = at < 0 ? def.prefer.length : at
        if (!target || rank < targetRank || (rank === targetRank && enemy.s > target.s)) {
          target = enemy
          targetRank = rank
        }
      }
      if (!target) continue
      const now = enemyPose(target)
      tower.angle = Math.atan2(now.z - pad.z, now.x - pad.x)
      if (tower.cooldown > 0) continue
      if (this.state.shells.length >= LIMITS.projectiles) continue
      // 提前量：迭代求炮弹到达时目标会在哪儿。
      let t = Math.hypot(now.x - pad.x, now.z - pad.z) / def.shellSpeed
      let aim = now
      for (let i = 0; i < 3; i++) {
        aim = target.landed ? now : enemyPose(target, target.s + target.speed * t)
        t = Math.hypot(aim.x - pad.x, aim.z - pad.z) / def.shellSpeed
      }
      tower.cooldown = def.interval
      tower.recoil = 1
      tower.angle = Math.atan2(aim.z - pad.z, aim.x - pad.x)
      const anchor = tierAnchor(tower.kind)
      const scale = pad.scale ?? 1
      const muzzle = anchor.muzzle ?? ([1.5, 0.5, 0] as const)
      const sx =
        pad.x + (Math.cos(tower.angle) * muzzle[0] - Math.sin(tower.angle) * muzzle[2]) * scale
      const sz =
        pad.z + (Math.sin(tower.angle) * muzzle[0] + Math.cos(tower.angle) * muzzle[2]) * scale
      const sy = (pad.lift ?? 0) + (anchor.headY + muzzle[1]) * scale
      this.state.shells.push({
        weapon: def.weapon,
        dtype: def.damageType ?? undefined,
        damage: def.damage,
        splash: def.splash,
        targetEnemy: target.id,
        tier: tower.kind,
        ey: ENEMIES[target.kind].altitude ?? (ENEMIES[target.kind].ground ? 0.9 : -11.6),
        id: this.nextId++,
        sx,
        sy,
        sz,
        ex: aim.x,
        ez: aim.z,
        t: 0,
        duration: Math.max(0.2, t),
      })
      this.events.push({
        type: 'shot',
        weapon: def.weapon,
        padId: tower.padId,
        x: sx,
        y: sy,
        z: sz,
      })
    }
  }

  private updateShells(dt: number): void {
    const s = this.state
    const alive: Shell[] = []
    for (const shell of s.shells) {
      shell.t += dt
      if (shell.t < shell.duration) {
        alive.push(shell)
        continue
      }
      if (shell.targetPad) {
        this.damageTower(shell.targetPad, shell.damage, !shell.nonLethal, shell.weapon, shell.dtype)
        continue
      }
      let hitAny = false
      let firstHit: EnemyKind | null = null
      for (const enemy of s.enemies) {
        if (!enemy.alive || (shell.splash === 0 && enemy.id !== shell.targetEnemy)) continue
        const pose = enemyPose(enemy)
        const def = ENEMIES[enemy.kind]
        if (def.ground && enemy.wait > 0) continue
        // 溅射不跨作战域：打海面的炮弹炸不到头顶的气球，高射炮的破片也落不到船上。
        if (shell.tier && enemy.id !== shell.targetEnemy && !this.reaches(TIERS[shell.tier], def))
          continue
        if (Math.hypot(pose.x - shell.ex, pose.z - shell.ez) > shell.splash + def.radius) continue
        hitAny = true
        firstHit ??= enemy.kind
        enemy.flash = 1
        // 克制结算（1.18.3 §3.2）：伤害 × 伤害类型对护甲类型的倍率，最低 1 点。
        const armor = enemy.armorClass ?? def.armorClass
        enemy.hp -= Math.max(
          1,
          shell.damage * (shell.dtype ? damageMultiplier(shell.dtype, armor) : 1),
        )
        if (enemy.hp <= 0) {
          enemy.alive = false
          enemy.sink = 0.001
          const bounty = enemy.role === 'scout' ? COMMANDER.scoutBounty : def.bounty
          this.income('bounty', bounty, pose.x, pose.z)
          if (enemy.role !== 'scout' && def.domain === 'surface')
            dropLoot(s.logistics, enemy.id, enemy.kind, bounty, pose.x, pose.z)
          this.events.push({
            type: 'kill',
            x: pose.x,
            z: pose.z,
            kind: enemy.kind,
            bounty,
          })
          if (enemy.role === 'scout') {
            s.commander.scout = 'lost'
            this.events.push({ type: 'scout', result: 'lost', gate: s.commander.targetGate })
          }
        }
      }
      this.events.push({
        type: 'splash',
        x: shell.ex,
        z: shell.ez,
        hit: hitAny,
        weapon: shell.weapon,
        target: firstHit ?? (shell.ey > 0 ? 'ground' : 'water'),
        tier: shell.tier,
      })
    }
    s.shells = alive
  }

  private settleSinking(dt: number): void {
    const s = this.state
    for (const enemy of s.enemies)
      if (!enemy.alive && enemy.sink > 0 && enemy.sink < 1)
        enemy.sink = Math.min(1, enemy.sink + dt / SINK_SECONDS)
    if (s.enemies.some((e) => !e.alive && e.sink >= 1))
      s.enemies = s.enemies.filter((e) => e.alive || e.sink < 1)
  }
}
