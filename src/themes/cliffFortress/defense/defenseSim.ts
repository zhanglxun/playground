import {
  actPhrase,
  ACTS,
  BROADSIDE,
  CHAINS,
  COMMANDER,
  DEFENSE_BALANCE_REVISION,
  ECONOMY,
  ESCORT,
  FLEET,
  HARBOR_FLEET,
  AIR_WING,
  AIR_WING_TUNING,
  type WingKind,
  MOBILE,
  type FleetKind,
  type GroundKind,
  ESCORT_BOUNTY,
  MOTHERSHIP,
  INCOME_SOURCES,
  IGNITE,
  OBSTACLE,
  OBSTACLE_RATES,
  OBSTACLES,
  obstacleInvestment,
  SMOKE_DROP,
  nextObstacle,
  TIERS,
  LIMITS,
  canBuildOn,
  isChainId,
  nextTier,
  totalInvestment,
  type ActId,
  type ChainId,
  type EnemyDef,
  type ObstacleDef,
  type ObstacleKind,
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
  damageEscort,
  damageMothership,
  escortPosition,
  freshCommander,
  freshMothership,
  isClimax,
  mothershipPosition,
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
import { seaPads, type SeaPadDef } from './defenseSeaPads'
import { BattleRecorder, type CommandType, type DamageSource } from './defenseReport'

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
  /** 1.18.3 R3：被点燃的剩余秒数（燃烧中持续掉血）。 */
  burning?: number
  /** 1.18.3 R3：点燃的每秒伤害（按火对护甲的倍率结算）。 */
  burnDps?: number
  /** 战报：点着它的是谁（燃烧伤害算到它头上）、最后一下是谁打的（击杀算给它）。 */
  burnBy?: DamageSource
  lastHit?: DamageSource
  /** 1.18.3 R3：这个烟幕船已经放过烟（只放一次）。 */
  smoked?: boolean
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

/**
 * 机动单位（1.18.3 R5）：守备队的士兵、码头的战斗艇。由建筑推导（`syncUnits`），不单独存档，全自动。
 * 阵亡 / 被击沉后 `down` 秒倒计时，到点在营地 / 码头边重新出现。
 */
export interface MobileUnit {
  id: number
  role: 'soldier' | 'boat' | 'plane'
  /** 士兵：营地那一级（决定兵种与数值）；战斗艇：艇种；飞机（1.18.3 R6）：机种。 */
  type: TierId | FleetKind | WingKind
  /** 派出它的建筑。 */
  owner: string
  /** 同一座营地的第几名士兵（站位错开）。 */
  slot: number
  hp: number
  maxHp: number
  x: number
  z: number
  /** 朝向（弧度，绕 Y），渲染用。 */
  yaw: number
  cooldown: number
  /** 阵亡 / 被击沉后的倒计时（0 = 在场）。 */
  down: number
  /** 正在打（渲染里换攻击姿势）。 */
  fighting: boolean
  /** 战斗艇沿水路走的路点（到了就清空）。 */
  path?: XZ[]
  pathKey?: string
  /** 飞机：当前离台面的高度（起飞爬升、落回机坪；渲染用）。 */
  alt?: number
  /** 飞机：盘旋的相位（弧度）。 */
  orbit?: number
}

/**
 * 烟幕（1.18.3 R3 §3.3 遮蔽）：一片烟，云里的船不能被索敌，除非侦察链揭示。
 * 烟幕船在走廊中段放烟后掉头离开——烟留在原地，船队跟着从烟里过。
 */
export interface Smoke {
  x: number
  z: number
  radius: number
  /** 剩下的秒数（到 0 就散）。 */
  life: number
  /** 被我方侦察链看穿（每步按侦察光环重算）：看穿的烟不遮蔽。 */
  revealed: boolean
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
  /** 1.18.3 R3：被点燃的剩余秒数（木构被火打中后停火几秒）。 */
  burning?: number
  /** 1.18.3 R4.3：反舰导弹骚扰母船的倒计时（运行时状态，不存档）。 */
  harassCd?: number
}

/**
 * 海障（1.18.3 R3）：建在海位上的海上障碍。它不开火，靠阻挡与伤害起作用；
 * 被撞角船 / 破障艇砸坏后就没了（`broken`），玩家可以重造。
 */
export interface SeaObstacle {
  padId: string
  kind: ObstacleKind
  hp: number
  maxHp: number
  /** 被砸坏（血尽）。 */
  broken: boolean
}

export interface Shell {
  weapon: WeaponKind
  /** 伤害类型：打海盗查 `DAMAGE_MATRIX`，打工事查 `STRUCTURE_MATRIX`；缺省 = 不乘倍率。 */
  dtype?: DamageType
  /** 1.18.3 R3：火攻链的点燃参数——命中后目标开始持续掉血。 */
  ignite?: { dps: number; seconds: number }
  damage: number
  splash: number
  targetEnemy?: number
  targetPad?: string
  /** 1.18.3 R4：打母船（0）或护卫舰（编号 `uid`）的弹。 */
  targetShip?: number
  /** 1.18.3 R5：海盗打我方战斗艇的弹（单位编号）。 */
  targetUnit?: number
  /** 战报：谁打的（缺省取 `tier`）。 */
  source?: DamageSource
  /** 1.18.3 R4.3：反舰导弹的远程骚扰——命中削掉母船甲板上最多这么多艘小船。 */
  harass?: number
  /** 只掉耐久、不会把工事打成废墟（R4.5 之后舷炮也能打垮工事，目前没有弹用它）。 */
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
  | {
      type: 'shot'
      padId: string
      x: number
      y: number
      z: number
      weapon: WeaponKind
      /** 1.18.3 R6：飞机开火——我方飞机的 unit id / 海盗飞机的 enemy id（渲染按模型挂点放枪口火光）。 */
      plane?: number
      enemy?: number
    }
  /** 1.18.3 R6 指挥链：作战中心下令齐射（半径内的工事同时开火）。 */
  | { type: 'salvo'; padId: string; x: number; z: number; towers: number }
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
  | {
      type: 'kill'
      x: number
      z: number
      kind: EnemyKind
      bounty: number
      /** 战报：最后一下是谁打的。 */
      by?: DamageSource
    }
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
  /** 1.18.3 R3：海障被撞角船 / 破障艇砸坏了。 */
  | { type: 'obstacleBroken'; padId: string; x: number; z: number }
  /** 母船舷炮开火：从 (x, z) 朝 `padId` 那座工事。 */
  | {
      type: 'broadside'
      x: number
      z: number
      padId: string
      /** 护卫舰的小舷炮（R4.2）；`missile` = 决战里母船的导弹（R4.4）。 */
      small?: boolean
      missile?: boolean
    }
  /** 1.18.3 R4.5：母船舷炮再过几秒就开火（预备动作：炮口冒烟、音效）。 */
  | { type: 'broadsideReady'; x: number; z: number }
  /** 1.18.3 R4.3：反舰导弹骚扰命中母船，甲板上的小船被炸掉 `boats` 艘。 */
  | { type: 'harass'; x: number; z: number; boats: number }
  /** 1.18.3 R5：守备队士兵阵亡 / 战斗艇被击沉（过一阵在营地 / 码头边回来）。 */
  | { type: 'unitDown'; x: number; z: number; role: 'soldier' | 'boat' | 'plane' }
  /** 1.18.3 R5：修理所把一座废墟打折自动重建了。 */
  | { type: 'autoRebuild'; padId: string; cost: number }
  /** 1.18.3 R4：护卫舰被击沉（`mother` = 决战里母船被击沉）。 */
  | { type: 'shipSunk'; x: number; z: number; mother: boolean }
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
  /** 1.18.3 R3：建在海位上的海障（按海位 id 索引）。 */
  obstacles: Map<string, SeaObstacle>
  /** 1.18.3 R3：海面上的烟幕（烟里的船不能被索敌，除非侦察链揭示）。 */
  smokes: Smoke[]
  /** 1.18.3 R5：守备队士兵与战斗艇（由建筑推导，不存档）。 */
  units: MobileUnit[]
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

  /** 战报记录器（1.18.3 战报 v1）：纯旁听，不进存档、不影响模拟。 */
  readonly recorder = new BattleRecorder(DEFENSE_BALANCE_REVISION)
  /** 本局开始后的模拟秒数（战报的时间轴）。 */
  clock = 0

  /** 1.18.3 R3：海位（海障链的建造位），由走廊推导。 */
  readonly seaPads: readonly SeaPadDef[]
  private readonly seaPadById: ReadonlyMap<string, SeaPadDef>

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
    this.seaPads = seaPads(map)
    this.seaPadById = new Map(this.seaPads.map((pad) => [pad.id, pad]))
    this.state = this.freshState(0)
    this.host = {
      map,
      defenseScore: (corridor) => this.defenseScore(corridor),
      enemiesAlive: () => this.state.enemies.filter((e) => e.alive && e.role === 'assault').length,
      dispatch: (kind, route, opts) => this.spawn(kind, route, opts),
      release: () => this.release(),
      // 按缺口选战术：主攻登陆口对空火力不足 → 空袭加分；对铁甲（重炮）不足 → 炮击压制加分；
      // 1.18.3 R3：没有看得穿这个口放烟点的侦察 → 烟幕突击加分；这个口的海位上有完好的海障 → 破桩加分
      // （没有海障时撞角船无事可做，破桩只在第一幕教学轮换里出现）。第一幕不针对。
      tacticGap: (c) => {
        const gate = c.prongs[0]?.gate ?? c.targetGate
        const corridor = this.map.corridors.find((k) => k.gate === gate)
        const w = TACTIC_TUNING.gap.weight[c.act]
        if (!corridor || !gate || w <= 0) return {}
        const p = this.defenseProfile(corridor)
        const blind = this.smokeDrops(gate).some(
          (at) => !this.smokeRevealed({ ...at, radius: 0, life: 1, revealed: false }),
        )
        const barred = this.seaPads.some(
          (pad) => pad.gate === gate && this.state.obstacles.get(pad.id)?.broken === false,
        )
        return {
          airRaid: p.air < TACTIC_TUNING.gap.air ? w : 0,
          bombard: p.plate < TACTIC_TUNING.gap.plate ? w : 0,
          // 烟幕、破桩只给一半分：缺防空、缺重炮是更要命的口子，指挥官先打那里（实测给满分时，
          // 不造防空的玩家反而因为烟幕挤掉了空袭而 6/10 通关）。
          smoke: blind ? w * 0.5 : 0,
          breach: barred ? w * 0.5 : 0,
          // 1.18.3 R6：防空和重炮都薄 → 立体强攻；玩家建了「大脑」（指挥链、信号塔以上的侦察、机场）→ 斩首。
          combined: p.air < TACTIC_TUNING.gap.air && p.plate < TACTIC_TUNING.gap.plate ? w : 0,
          decapitation: [...this.state.towers.values()].some((t) => {
            const d = TIERS[t.kind]
            return (
              t.state === 'ok' &&
              (d.chain === 'command' || d.chain === 'aviation' || (d.chain === 'recon' && d.tier >= 3))
            )
          })
            ? w * 0.5
            : 0,
        }
      },
      onPhase: (phase, c) => {
        if (phase === 'muster') this.checkpoint = this.save()
        if (phase === 'muster') this.beginReport()
        // 决战紧跟在第三幕总攻打退之后、同一帧里：等总攻那份按「打退」收尾后再开决战这份
        // （在 feedRecorder 里），否则总攻那份被记成中途退出、决战那份被「打退」事件提前关掉。
        if (phase === 'decisive') this.decisiveReportDue = true
        // 决战开始时存一次：决战里退出或失守，从决战开头重来（不用再打一遍第三幕总攻）。
        if (phase === 'decisive') this.checkpoint = this.snapshot()
        if (phase === 'cruise') refreshWrecks(this.state.logistics, c.act, c.totalAssaults)
        this.events.push({ type: 'commander', phase, gate: c.targetGate, act: c.act })
      },
      onTactic: (tactics, c) =>
        this.events.push({ type: 'tactic', tactics: [...tactics], act: c.act }),
      fireBroadside: (from, range, damage, small) => this.fireBroadside(from, range, damage, small),
      onBroadsideReady: (from) => this.events.push({ type: 'broadsideReady', x: from[0], z: from[1] }),
      fireMissile: (from, range, damage) => this.fireMissile(from, range, damage),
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
      obstacles: new Map(),
      smokes: [],
      units: [],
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
    // 受损但没被摧毁的工事，进攻间隙回复一点耐久（1.18.3 R4.5：25% → 10%，以后由修理所补）。
    for (const tower of s.towers.values())
      if (tower.state === 'ok')
        tower.hp = Math.min(tower.maxHp, tower.hp + tower.maxHp * ECONOMY.assaultHeal)
    this.repairRebuild()
    this.events.push({ type: 'assaultClear', act: c.act, climax, reward })
    s.best = Math.max(s.best, c.act * 10 + c.assault + 1)
    if (climax) {
      const actReward = ACTS[c.act].reward
      this.income('act', actReward)
      this.events.push({ type: 'actClear', act: c.act, reward: actReward })
      // 第三幕总攻打退不再直接通关：进决战，母船船体归零才通关（1.18.3 R4.4，见 `sinkMothership`）。
    }
    return false
  }

  getPad(id: string): PadDef | undefined {
    const known = this.pads.get(id)
    if (known) return known
    const sea = this.seaPadById.get(id)
    if (sea) return sea
    let ground = this.groundPads.get(id)
    if (!ground) {
      ground = groundPadById(id) ?? undefined
      if (ground) this.groundPads.set(id, ground)
    }
    return ground
  }

  /**
   * 在海位上建一个海障（1.18.3 R3）。海障链不是炮：它不开火，靠阻挡与伤害起作用。
   * 一级是暗桩，往上是铁索 / 水雷 / 感应水雷（换一种障碍，不是叠加）。
   */
  buildObstacle(padId: string): CommandResult {
    if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
    if (!this.seaPadById.has(padId)) return { ok: false, reason: '这里不能建海障' }
    if (this.state.obstacles.has(padId)) return { ok: false, reason: '这里已经有海障了' }
    const def = OBSTACLES.stakes
    if (this.act < def.unlockAct) return { ok: false, reason: `${actPhrase(def.unlockAct)}解锁${def.name}` }
    if (this.state.coins < def.cost) return { ok: false, reason: '金币不够' }
    this.state.coins -= def.cost
    this.state.obstacles.set(padId, {
      padId,
      kind: def.id,
      hp: def.hp,
      maxHp: def.hp,
      broken: false,
    })
    return { ok: true }
  }

  /** 海障升级：换成下一级障碍（暗桩 → 铁索 → 水雷 → 感应水雷）。 */
  upgradeObstacle(padId: string): CommandResult {
    const obstacle = this.state.obstacles.get(padId)
    if (!obstacle) return { ok: false, reason: '这里没有海障' }
    if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
    const next = nextObstacle(obstacle.kind)
    if (!next) return { ok: false, reason: '已经是这条链的顶级' }
    if (this.act < next.unlockAct)
      return { ok: false, reason: `${actPhrase(next.unlockAct)}解锁${next.name}` }
    if (this.state.coins < next.cost) return { ok: false, reason: '金币不够' }
    this.state.coins -= next.cost
    obstacle.kind = next.id
    obstacle.maxHp = next.hp
    obstacle.hp = next.hp
    obstacle.broken = false
    return { ok: true }
  }

  /** 拆除海障：完好的按累计投入退 70%，砸坏的不退钱（与工事废墟一致）。 */
  sellObstacle(padId: string): CommandResult {
    const obstacle = this.state.obstacles.get(padId)
    if (!obstacle) return { ok: false, reason: '这里没有海障' }
    if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
    if (!obstacle.broken) this.state.coins += this.sellRefund(padId)
    this.state.obstacles.delete(padId)
    return { ok: true }
  }

  /** 海障的下一级（界面显示用）。 */
  obstacleUpgradeTarget(padId: string): ObstacleDef | null {
    const obstacle = this.state.obstacles.get(padId)
    return obstacle ? nextObstacle(obstacle.kind) : null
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
    this.recorder.startRun(false, this.clock)
    this.clock = 0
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
    // 1.18.3 R6 指挥链：半径内射击间隔缩短（多座取最大）。
    const haste = this.commandOver(pad)?.haste ?? 0
    if (bonus <= 0 && haste <= 0) return def
    return { ...def, range: def.range * (1 + bonus), interval: def.interval * (1 - haste) }
  }

  /** 罩住这个位的指挥链工事里最强的那座（按级）；没有返回 null。 */
  private commandOver(pad: { x: number; z: number }): (NonNullable<TierDef['command']> & { padId: string }) | null {
    let best: (NonNullable<TierDef['command']> & { padId: string; tier: number }) | null = null
    for (const other of this.state.towers.values()) {
      const def = TIERS[other.kind]
      if (!def.command || other.state !== 'ok') continue
      const at = this.getPad(other.padId)!
      if (Math.hypot(at.x - pad.x, at.z - pad.z) > def.command.radius) continue
      if (!best || def.tier > best.tier) best = { ...def.command, padId: other.padId, tier: def.tier }
    }
    return best
  }

  /** 指挥链：集火标记（指挥所 → 敌人 id）、齐射计时、这一发有齐射加成的工事。不进存档。 */
  private readonly marks = new Map<string, number>()
  private readonly salvoClock = new Map<string, number>()
  private readonly salvoReady = new Set<string>()

  /**
   * 指挥链每步：带 `mark` 的给半径（+30 米外沿）内冲得最靠前的敌人打标记；
   * 带 `salvo` 的在进攻中计时，到点且附近有敌人就让半径内的开火工事立刻开火、这一发加伤害。
   */
  private updateCommand(dt: number): void {
    const s = this.state
    const battle = s.commander.phase === 'assault' || s.commander.phase === 'decisive'
    this.marks.clear()
    for (const tower of s.towers.values()) {
      const cmd = TIERS[tower.kind].command
      if (!cmd || tower.state !== 'ok' || (!cmd.mark && !cmd.salvo)) continue
      const pad = this.getPad(tower.padId)!
      const reach = cmd.radius + 30
      let marked: Enemy | null = null
      let lead = -Infinity
      for (const e of s.enemies) {
        if (!e.alive || e.wait > 0) continue
        const p = enemyPose(e)
        if (Math.hypot(p.x - pad.x, p.z - pad.z) > reach) continue
        if (ENEMIES[e.kind].domain === 'surface' && this.concealedAt(p.x, p.z)) continue
        const progress = e.s / Math.max(1, e.route.length)
        if (progress > lead) {
          lead = progress
          marked = e
        }
      }
      if (cmd.mark && marked) this.marks.set(tower.padId, marked.id)
      if (!cmd.salvo) continue
      const clock = (this.salvoClock.get(tower.padId) ?? 0) + (battle ? dt : 0)
      if (clock < cmd.salvo.every || !marked) {
        this.salvoClock.set(tower.padId, Math.min(clock, cmd.salvo.every))
        continue
      }
      this.salvoClock.set(tower.padId, 0)
      let n = 0
      for (const other of s.towers.values()) {
        if (other.state !== 'ok' || !TIERS[other.kind].weapon) continue
        const at = this.getPad(other.padId)!
        if (Math.hypot(at.x - pad.x, at.z - pad.z) > cmd.radius) continue
        other.cooldown = 0
        this.salvoReady.add(other.padId)
        n++
      }
      if (n > 0) this.events.push({ type: 'salvo', padId: tower.padId, x: pad.x, z: pad.z, towers: n })
    }
  }

  /** 这个位能建哪些链（按位类型）。 */
  canBuildHere(padId: string, chain: ChainId): boolean {
    const pad = this.getPad(padId)
    return !!pad && canBuildOn(chain, pad.site)
  }

  /** 建一条链的一级。 */
  build(padId: string, chain: ChainId = 'shot'): CommandResult {
    return this.logged('build', padId, () => this.buildRaw(padId, chain))
  }

  private buildRaw(padId: string, chain: ChainId = 'shot'): CommandResult {
    if (!isChainId(chain)) return { ok: false, reason: '未知工事' }
    // 1.18.3 R3：海障链建在海位上，不进炮与工事那套（见 `buildObstacle`）。
    if (chain === 'obstacle') return this.buildObstacle(padId)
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
    const obstacle = padId ? this.state.obstacles.get(padId) : undefined
    if (obstacle) {
      const spec = OBSTACLES[obstacle.kind]
      const base = spec.blast ? spec.cost : obstacleInvestment(obstacle.kind)
      return Math.round(base * OBSTACLE_RATES.rebuild)
    }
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
    return this.logged('upgrade', padId, () => this.upgradeRaw(padId))
  }

  private upgradeRaw(padId: string): CommandResult {
    // 1.18.3 R3：海障链走自己的升级路径（换一种障碍）。
    if (this.state.obstacles.has(padId)) return this.upgradeObstacle(padId)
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
    const o = this.state.obstacles.get(padId)
    if (o)
      return o.broken
        ? 0
        : Math.ceil((1 - o.hp / o.maxHp) * obstacleInvestment(o.kind) * OBSTACLE_RATES.repair)
    const t = this.state.towers.get(padId)
    return t && t.state === 'ok'
      ? Math.ceil((1 - t.hp / t.maxHp) * totalInvestment(t.kind) * 0.3)
      : 0
  }

  repair(padId: string): CommandResult {
    return this.logged('repair', padId, () => this.repairRaw(padId))
  }

  private repairRaw(padId: string): CommandResult {
    const o = this.state.obstacles.get(padId)
    if (o) {
      if (o.broken || o.hp >= o.maxHp || this.state.phase !== 'play')
        return { ok: false, reason: '无需修理' }
      const cost = this.repairCost(padId)
      if (this.state.coins < cost) return { ok: false, reason: '金币不够' }
      this.state.coins -= cost
      o.hp = o.maxHp
      return { ok: true }
    }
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
    return this.logged('rebuild', padId, () => this.rebuildRaw(padId))
  }

  private rebuildRaw(padId: string): CommandResult {
    const obstacle = this.state.obstacles.get(padId)
    if (obstacle) {
      if (!obstacle.broken) return { ok: false, reason: '这里没有废墟' }
      if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
      const cost = this.rebuildCost(padId)
      if (this.state.coins < cost) return { ok: false, reason: '金币不够' }
      this.state.coins -= cost
      obstacle.broken = false
      obstacle.hp = obstacle.maxHp
      return { ok: true }
    }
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
    const o = padId ? this.state.obstacles.get(padId) : undefined
    if (o) return Math.round(obstacleInvestment(o.kind) * OBSTACLE_RATES.refund)
    const t = padId ? this.state.towers.get(padId) : undefined
    return Math.round(
      t
        ? totalInvestment(t.kind) * TIERS[t.kind].refundRate
        : TIERS.arrow.cost * TIERS.arrow.refundRate,
    )
  }

  sell(padId: string): CommandResult {
    return this.logged('sell', padId, () => this.sellRaw(padId))
  }

  private sellRaw(padId: string): CommandResult {
    if (this.state.obstacles.has(padId)) return this.sellObstacle(padId)
    const tower = this.state.towers.get(padId)
    if (!tower) return { ok: false, reason: '这里没有工事' }
    if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
    if (tower.state === 'ok') this.state.coins += this.sellRefund(padId)
    this.state.towers.delete(padId)
    return { ok: true }
  }

  /** 整备期点「启航」：开始本幕的第一次巡航（只有开局与过幕之后才有整备期）。 */
  startAct(): CommandResult {
    return this.logged('startAct', undefined, () => this.startActRaw())
  }

  private startActRaw(): CommandResult {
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
    return this.logged('collectCrate', undefined, () => this.collectCrateRaw(id))
  }

  private collectCrateRaw(id: number): CommandResult {
    if (this.state.phase !== 'play') return { ok: false, reason: '本局已经结束' }
    if (!this.canCollectCrates()) return { ok: false, reason: '海盗还在进攻，等打退了再去捞' }
    const got = collectCrateById(this.state.logistics, id, this.logisticsContext(false))
    return got > 0 ? { ok: true } : { ok: false, reason: '这只箱子已经沉了' }
  }

  /** 玩家点补给包：随时可收（整备期里没有新包，但已有的包还能收）。 */
  collectPack(id: number): CommandResult {
    return this.logged('collectPack', undefined, () => this.collectPackRaw(id))
  }

  private collectPackRaw(id: number): CommandResult {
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
    return this.logged('hurry', undefined, () => this.hurryRaw())
  }

  private hurryRaw(): CommandResult {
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
    if (
      (c.phase === 'assault' || c.phase === 'muster' || c.phase === 'decisive' || s.phase === 'over') &&
      this.checkpoint
    )
      return structuredClone({ ...this.checkpoint, best: s.best })
    return this.snapshot()
  }

  /** 此刻的检查点（不管在不在两次进攻之间）：`save` 与决战开头的存档点用。 */
  private snapshot(): DefenseCheckpoint {
    const s = this.state
    const c = s.commander
    const m = s.mothership
    const escortsSunk = m.escorts.filter((e) => e.sunk).length
    const salvaged = s.logistics.wrecks.filter((w) => w.done).map((w) => w.id)
    const obstacles = [...s.obstacles.values()].map((o) => ({
      padId: o.padId,
      kind: o.kind,
      hp: o.hp,
      broken: o.broken,
    }))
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
      ...(obstacles.length ? { obstacles } : {}),
      // 1.18.3 R4：母船伤损、本幕被击沉的护卫舰、决战中（都是可选字段，不提版本号）。
      ...(m.hp < m.maxHp || m.sails < 1 ? { mothership: { hp: m.hp, sails: m.sails } } : {}),
      ...(escortsSunk ? { escortsSunk } : {}),
      ...(c.phase === 'decisive' ? { decisive: true as const } : {}),
      act: c.act,
      assault: c.assault,
      totalAssaults: c.totalAssaults,
      tension: c.tension,
      mothershipS: s.mothership.s,
      coins: s.coins,
      coreHp: s.coreHp,
      best: s.best,
      // 冷却与后坐力是运行时状态，存档里统一归位（读回来也是这样），存档才可比较。
      // 燃烧也是运行时状态（存档只在两次进攻之间，不会有火），不进存档。
      towers: [...s.towers.values()].map((t) => {
        const copy = { ...t, cooldown: 0.5, recoil: 0 }
        delete copy.burning
        return copy
      }),
    }
  }

  restore(value: unknown): boolean {
    const save = parseCheckpoint(value, (id) => this.getPad(id))
    if (!save) return false
    this.restart()
    // 读档：战报按一局新的、接着打的记。
    this.recorder.startRun(true, this.clock)
    for (const t of save.towers) this.pads.set(t.padId, this.getPad(t.padId)!)
    const s = this.state
    Object.assign(s, {
      phase: 'play',
      coins: save.coins,
      coreHp: save.coreHp,
      coreMax: CORE.maxHp,
      best: Math.max(s.best, save.best),
      towers: new Map(save.towers.map((t) => [t.padId, { ...t, cooldown: 0.5, recoil: 0 }])),
      obstacles: new Map(
        (save.obstacles ?? []).map((o) => [
          o.padId,
          { ...o, maxHp: OBSTACLES[o.kind].hp },
        ]),
      ),
    })
    // 读档回到「两次进攻之间」：从短巡航重新开始；只有存档时就在整备期，才回整备期；决战存档回到决战开头。
    Object.assign(s.commander, freshCommander(), {
      phase: save.decisive ? 'decisive' : save.prep ? 'prep' : 'cruise',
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
    const m = s.mothership
    m.s = save.mothershipS % this.map.ring.length
    m.v = 0
    resetEscorts(m, save.act, this.map.ring.length, save.escortsSunk ?? 0)
    if (save.mothership) {
      m.hp = Math.min(m.maxHp, save.mothership.hp)
      m.sails = save.mothership.sails
    }
    if (isClimax(s.commander)) m.stockMax = COMMANDER.climaxStockMax
    m.stock = m.stockMax
    if (save.decisive)
      m.decisive = { index: -1, stage: 'sail', timer: 0, waves: 0, waved: false, missileTimer: 0 }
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
    const mark = this.events.length
    const playing = this.state.phase === 'play'
    this.tickInner(dt)
    if (playing) this.clock += dt
    this.feedRecorder(mark)
    if (this.recorder.recording) this.samplePressure()
  }

  /** 战报：这一步场上的海盗离总部多近、走了多远、同时有几个（R6.5：分清「碾压」与「险胜」）。 */
  private samplePressure(): void {
    let alive = 0
    let closest = Infinity
    let deepest = 0
    for (const e of this.state.enemies) {
      if (!e.alive || e.role !== 'assault' || e.wait > 0) continue
      alive++
      const p = enemyPose(e)
      closest = Math.min(closest, Math.hypot(p.x - HQ_POSITION[0], p.z - HQ_POSITION[1]))
      if (e.route.length > 0) deepest = Math.max(deepest, Math.min(1, e.s / e.route.length))
    }
    this.recorder.pressure(alive, closest, deepest, this.clock)
  }

  /** 场上工事耐久之和 / 满耐久之和（废墟算 0）。 */
  private structureHealth(): number {
    let hp = 0
    let max = 0
    for (const t of this.state.towers.values()) {
      max += t.maxHp
      if (t.state === 'ok') hp += t.hp
    }
    return max > 0 ? Math.round((hp / max) * 1000) / 1000 : 1
  }

  /**
   * 战报（1.18.3 战报 v1）：把这一步新出的事件喂给记录器——上岸、打总部、收入、丢工事、
   * 自动重建、海障被砸、机动单位倒下、护卫舰沉没、导弹骚扰、舷炮、派船、击杀、开火；
   * 一次进攻打完 / 失守 / 通关时收尾。伤害没有事件，在各处直接记（见 `hitEnemy`）。
   */
  /** 决战开始了、决战那份战报还没开（见 onPhase）。 */
  private decisiveReportDue = false

  private feedRecorder(from: number): void {
    const rec = this.recorder
    const s = this.state
    // 不经过总攻打退直接进的决战（读档、测试台跳过去）：这里补开。
    if (this.decisiveReportDue && !this.events.slice(from).some((e) => e.type === 'assaultClear')) {
      this.decisiveReportDue = false
      this.beginReport()
    }
    for (let i = from; i < this.events.length; i++) {
      const e = this.events[i]!
      switch (e.type) {
        case 'launch':
          if (e.role === 'assault') rec.sent(e.kind)
          break
        case 'landed':
          rec.landed(e.kind)
          break
        case 'raid':
          if (e.hq) rec.hq(e.kind, e.damage)
          break
        case 'income':
          rec.income(e.source, e.amount)
          break
        case 'kill':
          rec.kill(e.by, e.kind)
          break
        case 'shot': {
          const t = s.towers.get(e.padId)
          const fleet = t ? HARBOR_FLEET[t.kind] : undefined
          rec.shot(fleet ? `boat:${fleet}` : (t?.kind ?? 'unknown'))
          break
        }
        case 'towerDown':
          rec.loss('towersLost')
          break
        case 'autoRebuild':
          rec.loss('autoRebuilt')
          rec.spend('autoRebuild', e.cost)
          break
        case 'obstacleBroken':
          rec.loss('obstaclesBroken')
          break
        case 'unitDown':
          rec.loss(e.role === 'boat' ? 'boatDowns' : e.role === 'plane' ? 'planeDowns' : 'soldierDowns')
          break
        case 'shipSunk':
          if (!e.mother) rec.ship('escortsSunk')
          break
        case 'harass':
          rec.ship('harassHits')
          break
        case 'broadside':
          if (!e.small) rec.ship('broadsides')
          break
        case 'assaultClear':
          this.endReport('cleared')
          if (this.decisiveReportDue) {
            this.decisiveReportDue = false
            this.beginReport()
          }
          break
        case 'victory':
          this.endReport('victory')
          rec.finish('victory', s.commander.act, s.commander.assault, this.clock)
          break
        case 'over':
          this.endReport('lost')
          rec.finish('over', s.commander.act, s.commander.assault, this.clock)
          break
        default:
          break
      }
    }
  }

  private endReport(outcome: 'cleared' | 'lost' | 'victory'): void {
    const s = this.state
    this.recorder.end(outcome, this.clock, {
      core: s.coreHp,
      coins: s.coins,
      hull: s.mothership.hp,
      sails: s.mothership.sails,
      structure: this.structureHealth(),
    })
  }

  /** 一次进攻开始（集结 / 决战）：开一份战报，记下此刻的布防与数字。 */
  private beginReport(): void {
    const s = this.state
    const c = s.commander
    const build: Record<string, number> = {}
    const counts: Record<string, number> = {}
    for (const t of s.towers.values()) {
      if (t.state !== 'ok') continue
      build[t.kind] = (build[t.kind] ?? 0) + 1
      counts[t.kind] = (counts[t.kind] ?? 0) + 1
    }
    for (const o of s.obstacles.values()) if (!o.broken) build[o.kind] = (build[o.kind] ?? 0) + 1
    for (const u of s.units) {
      const key = u.role === 'boat' ? `boat:${u.type}` : `soldier:${u.type}`
      counts[key] = (counts[key] ?? 0) + 1
    }
    this.recorder.begin(
      {
        act: c.act,
        assault: c.assault,
        totalAssaults: c.totalAssaults,
        climax: isClimax(c),
        decisive: c.phase === 'decisive',
        tactics: c.tactics,
        reason: c.reason ?? null,
        prongs: c.prongs.length,
        gates: c.prongs.map((p) => p.gate),
        intel: this.intelLevel(),
        core: s.coreHp,
        coreMax: s.coreMax,
        coins: s.coins,
        hull: s.mothership.hp,
        hullMax: s.mothership.maxHp,
        structure: this.structureHealth(),
        build,
        counts,
      },
      this.clock,
    )
  }

  /** 战报：记一次操作（`cost` = 这一下花的钱，退款为负）。 */
  private logged<T extends CommandResult>(type: CommandType, pad: string | undefined, run: () => T): T {
    const before = this.state.coins
    const was = pad ? (this.state.towers.get(pad)?.kind ?? this.state.obstacles.get(pad)?.kind) : undefined
    const result = run()
    if (!result.ok) return result
    const cost = before - this.state.coins
    // 拆除之后位上就空了：记拆掉的是什么。
    const kind = pad ? (this.state.towers.get(pad)?.kind ?? this.state.obstacles.get(pad)?.kind ?? was) : undefined
    this.recorder.command({ t: Math.round(this.clock * 10) / 10, type, ...(pad ? { pad } : {}), ...(kind ? { kind } : {}), cost })
    if (type === 'build' || type === 'upgrade' || type === 'repair' || type === 'rebuild')
      this.recorder.spend(type, cost)
    else if (type === 'sell') this.recorder.spend('sell', cost)
    return result
  }

  private tickInner(dt: number): void {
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
    this.stepSmokes(dt)
    this.syncUnits()
    this.stepRepair(dt)
    this.moveEnemies(dt)
    this.updateTowers(dt)
    this.stepUnits(dt)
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
      targetPad = this.airTarget(from.x, from.z, kind)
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
      // 移动前的位置：放烟、破障、海障判定用；移动之后（开炮、登陆、洗劫）用新位置，见下面的 `pose`。
      const here = enemyPose(enemy)
      if (!enemy.landed) {
        // 压制中的炮艇停在压制位置，倒计时结束才继续前进。
        const hold = enemy.hold
        let limit = enemy.route.length
        if (hold && hold.seconds > 0) {
          limit = Math.min(limit, hold.s)
          if (enemy.s >= hold.s - 1e-6) hold.seconds = Math.max(0, hold.seconds - dt)
        }
        // 烟幕船：开到走廊靠岸的一段就停下放烟（它不上岸，也不参与抢滩），放完掉头走；
        // 烟留在原地，等 `linger` 秒后散——船队跟在它后面从烟里过。
        if (def.smoke) {
          const stop = enemy.route.length * SMOKE_DROP
          if (enemy.s < stop) {
            enemy.s = Math.min(stop, enemy.s + enemy.speed * dt)
            continue
          }
          enemy.s = stop
          if (!enemy.smoked) {
            enemy.smoked = true
            this.state.smokes.push({
              x: here.x,
              z: here.z,
              radius: def.smoke.radius,
              life: def.smoke.linger,
              revealed: false,
            })
          }
          enemy.fleeing = true
          continue
        }
        // 破障单位（撞角船 / 破障艇）：航线上够得着自己那类海障就停下来砸（它停着也照样挨打、照样烧）。
        let held = def.breaker ? this.stepBreaker(enemy, here, dt) : false
        // 1.18.3 R5：登陆兵被守备队士兵或陆障（工事链）挡住——停下来打穿它们才能往前走。
        if (def.ground && def.melee) held = this.stepMelee(enemy, here, dt) || held
        // 工事链的拦截：近岸时被木栅 / 石墙 / 碉堡拖慢（取最强的一个）。
        let slow = enemy.role === 'scout' || def.domain === 'air' ? 0 : this.blockAt(here).slow
        // 海障（1.18.3 R3）只管海面上的船：暗桩减速并轻伤、铁索拦大船、水雷碰上就炸。
        const ob = def.domain === 'surface' ? this.obstacleAt(here) : null
        if (ob) {
          const spec = OBSTACLES[ob.kind]
          // 破障艇排雷：它专拆的那类障碍对它不起作用（不然排雷艇一靠近就被炸）。
          const immune = def.breaker?.kinds?.includes(ob.kind) ?? false
          if (spec.blast && !immune && (!spec.blast.big || def.big)) {
            this.detonateObstacle(ob, here)
          } else if (!immune) {
            if (spec.slow) slow = Math.max(slow, spec.slow)
            // 暗桩的轻伤：按穿刺结算（小艇最吃亏，铁甲几乎无伤）。
            if (spec.dps)
              this.hitEnemy(enemy, spec.dps * dt * damageMultiplier('pierce', this.armorOf(enemy)), `obstacle:${ob.kind}`)
            if (spec.blocksBig && def.big) {
              // 大船撞在铁索上：停下来啃它（啃断为止，进攻不会被永久卡住）。
              held = true
              this.damageObstacle(ob.padId, OBSTACLE.chainGnaw * dt)
            }
          }
          if (enemy.alive && enemy.hp <= 0) this.sinkEnemy(enemy, here)
          if (!enemy.alive) continue
        }
        if (!held) enemy.s = Math.min(limit, enemy.s + enemy.speed * (1 - slow) * dt)
        // 远程炮船打完了就掉头驶离（不靠岸）。
        if (def.standoff && hold && hold.seconds <= 0) enemy.fleeing = true
      }
      const pose = enemyPose(enemy)
      if (def.bomb) {
        this.stepAir(enemy, pose, dt)
        continue
      }
      // 1.18.3 R3：燃烧（持续掉血）。被点燃的船继续开，但每秒掉血。
      if (enemy.burning) {
        enemy.burning = Math.max(0, enemy.burning - dt)
        const dps = enemy.burnDps ?? 0
        this.hitEnemy(enemy, dps * dt * damageMultiplier('fire', this.armorOf(enemy)), enemy.burnBy ?? 'burn')
        enemy.flash = 1
        if (enemy.hp <= 0) {
          this.sinkEnemy(enemy, pose)
          continue
        }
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
          // 1.18.3 R5：射程里有我方战斗艇、而且比最近的工事还近，就先打它。
          const boat = this.nearestUnit('boat', pose.x, pose.z, def.gun.range)
          const towerD = target
            ? Math.hypot(this.getPad(target.padId)!.x - pose.x, this.getPad(target.padId)!.z - pose.z)
            : Infinity
          if (boat && Math.hypot(boat.x - pose.x, boat.z - pose.z) < towerD) {
            if (s.shells.length < LIMITS.projectiles) {
              enemy.gunCooldown = def.gun.interval
              const dist = Math.hypot(pose.x - boat.x, pose.z - boat.z)
              s.shells.push({
                id: this.nextId++,
                sx: pose.x,
                sy: -11,
                sz: pose.z,
                ex: boat.x,
                ez: boat.z,
                ey: -11,
                t: 0,
                duration: Math.max(0.15, dist / (def.weapon === 'bullet' ? 85 : 32)),
                weapon: def.weapon,
                dtype: def.damageType,
                damage: def.gun.damage,
                splash: 0,
                targetUnit: boat.id,
              })
              this.events.push({ type: 'enemyShot', x: pose.x, z: pose.z, weapon: def.weapon })
            }
          } else if (target) {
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
                source: enemy.kind,
              })
              this.events.push({ type: 'enemyShot', x: pose.x, z: pose.z, weapon: def.weapon })
            }
          }
        }
      }
      if (!enemy.landed && enemy.s >= enemy.route.length) {
        // 1.18.3 R3：破障单位（撞角船 / 破障艇）不上岸——它们只拆海障与码头，砸完掉头走。
        if (def.breaker) {
          enemy.fleeing = true
          continue
        }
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
  private airTarget(x: number, z: number, kind?: EnemyKind): string | null {
    // 1.18.3 R6：武装直升机先压防空（防空链、航空队），其余先炸重炮；
    // 斩首战术里直升机改打「大脑」：指挥链、雷达站（侦察链顶级）、机场。
    const huntAir = kind ? ENEMIES[kind].hunts === 'air' : false
    const brain = huntAir && this.state.commander.tactics.includes('decapitation')
    let best: string | null = null
    let bestScore = Infinity
    for (const tower of this.state.towers.values()) {
      if (tower.state !== 'ok') continue
      const def = TIERS[tower.kind]
      const pad = this.getPad(tower.padId)!
      const first = brain
        ? def.chain === 'command' || def.chain === 'aviation' || (def.chain === 'recon' && def.tier >= 3)
        : huntAir
          ? def.chain === 'air' || def.chain === 'aviation'
          : def.chain === 'artillery' || def.chain === 'heavy'
      const rank = first ? 0 : def.weapon ? 1 : 2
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
    // 1.18.3 R6 空对空：武装直升机咬住射程里的我方飞机（借 `gunCooldown` 当节拍）。
    if (def.airToAir && !enemy.fleeing) {
      enemy.gunCooldown -= dt
      if (enemy.gunCooldown <= 0) {
        const plane = this.nearestUnit('plane', pose.x, pose.z, def.airToAir.range)
        if (plane && (plane.alt ?? 0) > 2) {
          enemy.gunCooldown = def.airToAir.interval
          this.hurtUnit(plane, def.airToAir.damage, 'pierce')
          this.events.push({
            type: 'shot',
            weapon: 'bullet',
            padId: plane.owner,
            x: pose.x,
            y: def.altitude ?? 8,
            z: pose.z,
            enemy: enemy.id,
          })
        }
      }
    }
    const tower = enemy.targetPad ? s.towers.get(enemy.targetPad) : undefined
    if ((enemy.targetPad && tower?.state !== 'ok') || (!enemy.targetPad && s.towers.size > 0)) {
      const next = this.airTarget(pose.x, pose.z, enemy.kind)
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
          enemy.kind,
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
    const strength = MARINE_ACT[this.state.commander.act]
    // 1.18.3 R5：按这一幕的兵种配比轮着放（最大余数法，确定性）：第二幕起混入盾兵、工兵，第三幕再加重装兵。
    const kinds = Object.keys(strength.mix) as GroundKind[]
    const placed = Object.fromEntries(kinds.map((k) => [k, 0])) as Record<GroundKind, number>
    for (let k = 0; k < def.marines + strength.extra; k++) {
      if (this.state.enemies.length >= LIMITS.enemies) return
      let kind: GroundKind = 'marine'
      let gap = -Infinity
      for (const g of kinds) {
        const want = strength.mix[g] * (k + 1) - placed[g]
        if (strength.mix[g] > 0 && want > gap + 1e-9) {
          gap = want
          kind = g
        }
      }
      placed[kind]++
      this.recorder.sent(kind)
      const gdef = ENEMIES[kind]
      const hp = Math.round(
        gdef.hp * strength.hp * hpMultiplier(this.state.commander.totalAssaults),
      )
      const id = this.nextId++
      this.state.enemies.push({
        id,
        kind,
        // 普通登陆兵沿用按幕的护甲（现在都是轻型）；变种用自己的护甲。
        ...(kind === 'marine' ? { armorClass: strength.armorClass } : {}),
        route,
        s: 0,
        hp,
        maxHp: hp,
        speed: gdef.speed * (0.9 + unit(id, 2) * 0.2),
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

  // ==================== 1.18.3 R5：机动单位（守备队士兵、战斗艇）、近战挡路、修理所 ====================

  /** 士兵站岗的位置：营地 `post` 米内最近的行军路上的点（缓存；没有路在范围内就站在营地边）。 */
  private soldierPost(padId: string, post: number): { x: number; z: number; dx: number; dz: number } {
    const key = `${padId}:${post}`
    let p = this.postCache.get(key)
    if (p) return p
    const pad = this.getPad(padId)!
    let best = { x: pad.x + 1.5, z: pad.z, dx: 1, dz: 0 }
    let bestD = post
    for (const gate of this.map.gates) {
      const route = marchRoute(gate)
      for (let s = 0; s <= route.length; s += 1) {
        const q = routePose(route, s)
        const d = Math.hypot(q.x - pad.x, q.z - pad.z)
        if (d < bestD) {
          bestD = d
          best = { x: q.x, z: q.z, dx: q.dx, dz: q.dz }
        }
      }
    }
    p = best
    this.postCache.set(key, p)
    return p
  }
  private readonly postCache = new Map<string, { x: number; z: number; dx: number; dz: number }>()

  /** 战斗艇的码头位置（码头位旁最近的水面）。 */
  private fleetHome(padId: string): XZ {
    let home = this.homeCache.get(padId)
    if (!home) {
      const pad = this.getPad(padId)!
      home = this.map.nearestWater(pad.x, pad.z, 14) ?? [pad.x, pad.z]
      this.homeCache.set(padId, home)
    }
    return home
  }
  private readonly homeCache = new Map<string, XZ>()

  /** 让场上的机动单位与建筑对上：营地出士兵、码头出战斗艇；建筑没了、成了废墟，单位跟着撤。 */
  private syncUnits(): void {
    const s = this.state
    const want: { owner: string; role: MobileUnit['role']; type: MobileUnit['type']; slot: number; hp: number }[] = []
    for (const tower of s.towers.values()) {
      if (tower.state !== 'ok') continue
      const def = TIERS[tower.kind]
      if (def.garrison)
        for (let k = 0; k < def.garrison.soldiers; k++)
          want.push({ owner: tower.padId, role: 'soldier', type: tower.kind, slot: k, hp: def.garrison.hp })
      const fleet = HARBOR_FLEET[tower.kind]
      if (fleet) want.push({ owner: tower.padId, role: 'boat', type: fleet, slot: 0, hp: FLEET[fleet].hp })
      // 1.18.3 R6 航空队：每种飞机一架（直升机坪保留机场的双翼机，占 0 号位）。
      def.airwing?.forEach((wing, k) =>
        want.push({ owner: tower.padId, role: 'plane', type: wing, slot: k, hp: AIR_WING[wing].hp }),
      )
    }
    const key = (u: { owner: string; slot: number; role: string }) => `${u.role}:${u.owner}:${u.slot}`
    const have = new Map(s.units.map((u) => [key(u), u]))
    const next: MobileUnit[] = []
    for (const w of want) {
      const old = have.get(key(w))
      if (old) {
        // 升级：换兵种 / 艇种，耐久上限跟着变（掉的血保留）。
        if (old.type !== w.type) {
          old.hp = Math.max(1, w.hp - (old.maxHp - old.hp))
          old.maxHp = w.hp
          old.type = w.type
        }
        next.push(old)
        continue
      }
      const pad = this.getPad(w.owner)!
      const at = w.role === 'boat' ? this.fleetHome(w.owner) : ([pad.x, pad.z] as XZ)
      next.push({
        id: this.nextId++,
        role: w.role,
        type: w.type,
        owner: w.owner,
        slot: w.slot,
        hp: w.hp,
        maxHp: w.hp,
        x: at[0],
        z: at[1],
        yaw: 0,
        cooldown: 0.5,
        down: 0,
        fighting: false,
        ...(w.role === 'plane' ? { alt: 0, orbit: unit(this.nextId, 5) * Math.PI * 2 } : {}),
      })
    }
    s.units = next
  }

  /** 最近的在场机动单位（`role` 这一类，`range` 米内）。 */
  private nearestUnit(role: MobileUnit['role'], x: number, z: number, range: number): MobileUnit | null {
    let best: MobileUnit | null = null
    let bestD = range
    for (const u of this.state.units) {
      if (u.role !== role || u.down > 0) continue
      const d = Math.hypot(u.x - x, u.z - z)
      if (d <= bestD) {
        bestD = d
        best = u
      }
    }
    return best
  }

  /**
   * 机动单位挨打：士兵持盾结阵、战斗艇是木壳，都按木盾算（穿刺只吃一半）；打倒了倒计时回来。
   * 2026-11-11 扫参：士兵按轻型算时 8 个登陆兵一秒多砍倒一个，整队只拖得住 3–5 秒，建了不如多建一座炮。
   */
  private hurtUnit(u: MobileUnit, damage: number, dtype: DamageType | undefined): void {
    // 飞机按飞行器算（防空、机枪打它都疼）。
    const armor: ArmorClass = u.role === 'plane' ? 'flyer' : 'shield'
    u.hp -= damage * (dtype ? damageMultiplier(dtype, armor) : 1)
    if (u.hp > 0) return
    u.hp = 0
    u.down =
      u.role === 'boat'
        ? MOBILE.boatRespawn
        : u.role === 'plane'
          ? AIR_WING_TUNING.respawn
          : MOBILE.soldierRespawn
    u.fighting = false
    u.path = undefined
    u.pathKey = undefined
    this.events.push({ type: 'unitDown', x: u.x, z: u.z, role: u.role })
  }

  /** 机动单位每步：倒计时回来、走位、开火。 */
  private stepUnits(dt: number): void {
    const s = this.state
    const c = s.commander
    for (const u of s.units) {
      if (u.down > 0) {
        u.down = Math.max(0, u.down - dt)
        if (u.down > 0) continue
        // 回来了：士兵回营地、战斗艇回码头，满血。
        const pad = this.getPad(u.owner)!
        const at = u.role === 'boat' ? this.fleetHome(u.owner) : ([pad.x, pad.z] as XZ)
        u.x = at[0]
        u.z = at[1]
        u.hp = u.maxHp
        if (u.role === 'plane') u.alt = 0
      }
      u.cooldown -= dt
      u.fighting = false
      if (u.role === 'soldier') this.stepSoldier(u, dt)
      else if (u.role === 'plane') this.stepPlane(u, dt)
      else this.stepFleetBoat(u, c.phase === 'muster' || c.phase === 'assault' || c.phase === 'decisive', dt)
    }
  }

  /**
   * 飞机（1.18.3 R6 航空队）：巡逻半径内有够得着的敌人就起飞去截（按 `prefer` 排，同档最近的），
   * 追到射程 80% 以内绕着它打；没活干就回机场——双翼机在机场上空盘旋，直升机落回机坪。
   * 岛上有雷达站时巡逻半径放大（雷达引导截击）。
   */
  private stepPlane(u: MobileUnit, dt: number): void {
    const def = AIR_WING[u.type as WingKind]
    const pad = this.getPad(u.owner)!
    let radar = false
    for (const t of this.state.towers.values()) if (t.kind === 'radar' && t.state === 'ok') radar = true
    const patrol = def.patrol * (radar ? AIR_WING_TUNING.radarPatrol : 1)
    let target: Enemy | null = null
    let rank = Infinity
    let bestD = Infinity
    for (const e of this.state.enemies) {
      if (!e.alive || e.wait > 0) continue
      const edef = ENEMIES[e.kind]
      if (!def.targets.includes(edef.domain)) continue
      const p = enemyPose(e)
      if (Math.hypot(p.x - pad.x, p.z - pad.z) > patrol) continue
      if (edef.domain === 'surface' && this.concealedAt(p.x, p.z)) continue
      const d = Math.hypot(p.x - u.x, p.z - u.z)
      const at = def.prefer.indexOf(this.armorOf(e))
      const r = (def.preferKinds?.includes(e.kind) ? -1 : 0) + (at < 0 ? def.prefer.length : at)
      if (r < rank || (r === rank && d < bestD)) {
        rank = r
        bestD = d
        target = e
      }
    }
    const climb = 6 * dt
    let gx: number
    let gz: number
    let cruise: number
    if (target) {
      const p = enemyPose(target)
      // 绕目标打：半径取射程的一半，边绕边开火（双翼机绕得快，直升机几乎悬停）。
      u.orbit = (u.orbit ?? 0) + dt * (u.type === 'biplane' ? 1.4 : 0.4)
      const r = def.range * 0.5
      gx = p.x + Math.cos(u.orbit) * r
      gz = p.z + Math.sin(u.orbit) * r
      cruise = def.altitude
    } else if (u.type === 'biplane') {
      u.orbit = (u.orbit ?? 0) + dt * 0.9
      gx = pad.x + Math.cos(u.orbit) * AIR_WING_TUNING.loiter
      gz = pad.z + Math.sin(u.orbit) * AIR_WING_TUNING.loiter
      cruise = def.altitude
    } else {
      gx = pad.x
      gz = pad.z
      cruise = Math.hypot(pad.x - u.x, pad.z - u.z) > 1 ? def.altitude : 0
    }
    // 先爬升再走：直升机在机坪上要升到一半高度才动。
    const alt = u.alt ?? 0
    u.alt = alt < cruise ? Math.min(cruise, alt + climb) : Math.max(cruise, alt - climb)
    const d = Math.hypot(gx - u.x, gz - u.z)
    if (d > 0.01 && u.alt >= def.altitude * 0.5) {
      const step = Math.min(d, def.speed * dt)
      u.x += ((gx - u.x) / d) * step
      u.z += ((gz - u.z) / d) * step
      u.yaw = Math.atan2(-(gz - u.z), gx - u.x)
    }
    if (!target) return
    const p = enemyPose(target)
    const dist = Math.hypot(p.x - u.x, p.z - u.z)
    if (dist > def.range || u.alt < def.altitude * 0.5) return
    u.fighting = true
    if (u.cooldown > 0 || this.state.shells.length >= LIMITS.projectiles) return
    u.cooldown = def.interval
    const edef = ENEMIES[target.kind]
    const ey = edef.domain === 'air' ? (edef.altitude ?? 8) : edef.ground ? 0.9 : -11.6
    const weapon = def.damageType === 'pierce' ? 'bullet' : 'shell'
    this.state.shells.push({
      id: this.nextId++,
      weapon,
      dtype: def.damageType,
      damage: def.damage,
      splash: def.splash,
      targetEnemy: target.id,
      source: `plane:${u.type}`,
      sx: u.x,
      sy: u.alt,
      sz: u.z,
      ex: p.x,
      ez: p.z,
      ey,
      t: 0,
      duration: Math.max(0.15, dist / 60),
    })
    this.events.push({ type: 'shot', weapon, padId: u.owner, x: u.x, y: u.alt, z: u.z, plane: u.id })
  }

  /** 士兵：走到行军路上的岗位站好，打射程里的登陆兵。 */
  private stepSoldier(u: MobileUnit, dt: number): void {
    const g = TIERS[u.type as TierId].garrison!
    const post = this.soldierPost(u.owner, g.post)
    // 三个人沿路的横向错开站成一排，正好把路堵住。
    const side = (u.slot - 1) * 1.1
    const tx = post.x - post.dz * side
    const tz = post.z + post.dx * side
    const d = Math.hypot(tx - u.x, tz - u.z)
    if (d > 0.05) {
      const step = Math.min(d, 3 * dt)
      u.x += ((tx - u.x) / d) * step
      u.z += ((tz - u.z) / d) * step
      u.yaw = Math.atan2(-(tz - u.z), tx - u.x)
    }
    let target: Enemy | null = null
    let bestD = g.range + 1
    for (const e of this.state.enemies) {
      if (!e.alive || !ENEMIES[e.kind].ground || e.wait > 0) continue
      const p = enemyPose(e)
      const dd = Math.hypot(p.x - u.x, p.z - u.z)
      if (dd < bestD) {
        bestD = dd
        target = e
      }
    }
    if (!target) return
    u.fighting = true
    const p = enemyPose(target)
    u.yaw = Math.atan2(-(p.z - u.z), p.x - u.x)
    if (u.cooldown > 0) return
    u.cooldown = g.interval
    this.hitEnemy(target, Math.max(1, g.damage * damageMultiplier(g.dtype, this.armorOf(target))), `soldier:${u.type}`)
    this.recorder.shot(`soldier:${u.type}`)
    target.flash = 1
    if (target.hp <= 0) this.sinkEnemy(target, p)
  }

  /** 战斗艇：集结 / 出击 / 决战时开到主攻走廊外段迎敌，平时回码头；打射程里的海面船。 */
  private stepFleetBoat(u: MobileUnit, battle: boolean, dt: number): void {
    const def = FLEET[u.type as FleetKind]
    const c = this.state.commander
    const corridor = battle
      ? this.map.corridors.find((k) => k.id === (c.prongs[0]?.corridor ?? c.targetCorridor))
      : null
    let goal: XZ = this.fleetHome(u.owner)
    if (corridor) {
      const route = buildRoute(corridor.id, corridor.points)
      const p = routePose(route, route.length * MOBILE.fleetPost)
      goal = [p.x + (u.slot - 0.5) * 3, p.z]
    }
    const key = `${Math.round(goal[0])},${Math.round(goal[1])}`
    if (u.pathKey !== key) {
      u.pathKey = key
      u.path = this.map.waterPath([u.x, u.z], goal) ?? [goal]
    }
    const next = u.path?.[0]
    if (next) {
      const d = Math.hypot(next[0] - u.x, next[1] - u.z)
      const step = def.speed * dt
      if (d <= step) {
        u.x = next[0]
        u.z = next[1]
        u.path!.shift()
      } else {
        u.x += ((next[0] - u.x) / d) * step
        u.z += ((next[1] - u.z) / d) * step
        u.yaw = Math.atan2(-(next[1] - u.z), next[0] - u.x)
      }
    }
    // 打射程里的海面船：按 `prefer` 排，同档打最近的。
    let target: Enemy | null = null
    let rank = Infinity
    let bestD = Infinity
    for (const e of this.state.enemies) {
      const edef = ENEMIES[e.kind]
      if (!e.alive || e.wait > 0 || edef.domain !== 'surface') continue
      const p = enemyPose(e)
      const d = Math.hypot(p.x - u.x, p.z - u.z)
      if (d > def.range) continue
      if (this.concealedAt(p.x, p.z)) continue
      const at = def.prefer.indexOf(this.armorOf(e))
      const r = at < 0 ? def.prefer.length : at
      if (r < rank || (r === rank && d < bestD)) {
        rank = r
        bestD = d
        target = e
      }
    }
    if (!target || u.cooldown > 0 || this.state.shells.length >= LIMITS.projectiles) return
    u.fighting = true
    u.cooldown = def.interval
    const p = enemyPose(target)
    this.state.shells.push({
      id: this.nextId++,
      weapon: def.damageType === 'pierce' ? 'arrow' : 'shell',
      dtype: def.damageType,
      damage: def.damage,
      splash: def.splash,
      targetEnemy: target.id,
      source: `boat:${u.type}`,
      sx: u.x,
      sy: -10.5,
      sz: u.z,
      ex: p.x,
      ez: p.z,
      ey: -11.6,
      t: 0,
      duration: Math.max(0.2, bestD / 40),
    })
    this.events.push({
      type: 'shot',
      weapon: def.damageType === 'pierce' ? 'arrow' : 'shell',
      padId: u.owner,
      x: u.x,
      y: -10.5,
      z: u.z,
    })
  }

  /**
   * 登陆兵近战（1.18.3 R5）：脚下附近有守备队士兵，或者有工事链的工事（陆障）挡在路边，就停下来打它；
   * 打倒 / 打穿才能往前走。每秒结算一次（借 `gunCooldown` 当近战节拍）。返回 true = 这一步被挡住了。
   */
  private stepMelee(enemy: Enemy, at: { x: number; z: number }, dt: number): boolean {
    const melee = ENEMIES[enemy.kind].melee!
    const soldier = this.nearestUnit('soldier', at.x, at.z, MOBILE.blockReach)
    let wall: Tower | null = null
    if (!soldier) {
      let best = MOBILE.worksReach
      for (const tower of this.state.towers.values()) {
        if (tower.state !== 'ok' || TIERS[tower.kind].chain !== 'works') continue
        const pad = this.getPad(tower.padId)!
        const d = Math.hypot(pad.x - at.x, pad.z - at.z)
        if (d < best) {
          best = d
          wall = tower
        }
      }
    }
    if (!soldier && !wall) return false
    enemy.gunCooldown -= dt
    if (enemy.gunCooldown > 0) return true
    enemy.gunCooldown = 1
    if (soldier) this.hurtUnit(soldier, melee.dps, melee.dtype)
    else this.damageTower(wall!.padId, melee.dps * (melee.works ?? 1), true, 'arrow', melee.dtype, enemy.kind)
    return true
  }

  /** 修理所（1.18.3 R5）：半径内的工事每秒回耐久、灭火；三级也修停在码头边的战斗艇。 */
  private stepRepair(dt: number): void {
    const s = this.state
    const shops: { x: number; z: number; r: NonNullable<TierDef['repair']> }[] = []
    for (const tower of s.towers.values()) {
      const r = TIERS[tower.kind].repair
      if (tower.state !== 'ok' || !r) continue
      const pad = this.getPad(tower.padId)!
      shops.push({ x: pad.x, z: pad.z, r })
    }
    if (!shops.length) return
    for (const tower of s.towers.values()) {
      if (tower.state !== 'ok') continue
      const pad = this.getPad(tower.padId)!
      let hps = 0
      for (const shop of shops)
        if (Math.hypot(shop.x - pad.x, shop.z - pad.z) <= shop.r.radius) hps = Math.max(hps, shop.r.hps)
      if (!hps) continue
      tower.burning = 0
      tower.hp = Math.min(tower.maxHp, tower.hp + hps * dt)
    }
    for (const u of s.units) {
      if (u.role !== 'boat' || u.down > 0) continue
      for (const shop of shops)
        if (shop.r.fleet && Math.hypot(shop.x - u.x, shop.z - u.z) <= shop.r.radius) {
          u.hp = Math.min(u.maxHp, u.hp + shop.r.hps * dt)
          break
        }
    }
  }

  /** 打退一次进攻后：二级以上修理所半径内的废墟按重建价打折自动重建（钱不够就不建）。 */
  private repairRebuild(): void {
    const s = this.state
    for (const shop of s.towers.values()) {
      const r = TIERS[shop.kind].repair
      if (shop.state !== 'ok' || !r?.rebuild) continue
      const at = this.getPad(shop.padId)!
      for (const tower of s.towers.values()) {
        if (tower.state !== 'ruin') continue
        const pad = this.getPad(tower.padId)!
        if (Math.hypot(pad.x - at.x, pad.z - at.z) > r.radius) continue
        const cost = Math.round(this.rebuildCost(tower.padId) * r.rebuild)
        if (s.coins < cost) continue
        s.coins -= cost
        tower.state = 'ok'
        tower.hp = tower.maxHp
        tower.cooldown = 0.5
        this.events.push({ type: 'autoRebuild', padId: tower.padId, cost })
      }
    }
  }

  /** 打海盗一下：掉血、记下最后一下是谁打的（击杀算给它）、记进战报。死没死由调用方判。 */
  private hitEnemy(enemy: Enemy, amount: number, by: DamageSource): void {
    // 战报只记打进去的部分（溢出的不算），各链的伤害才加得起来、比得了。
    this.recorder.damage(by, Math.min(amount, Math.max(0, enemy.hp)))
    enemy.hp -= amount
    enemy.lastHit = by
  }

  /** 敌人当前的护甲类型（登陆兵按幕覆盖数据表）。 */
  private armorOf(enemy: Enemy): ArmorClass {
    return enemy.armorClass ?? ENEMIES[enemy.kind].armorClass
  }

  /**
   * 1.18.3 R3：这个位置在哪个海障的作用范围里（还没被砸坏的、最近的一个）。
   * 每条走廊一个海位，所以一艘船同一时刻最多碰到一两个。
   */
  private obstacleAt(at: { x: number; z: number }): SeaObstacle | null {
    let best: SeaObstacle | null = null
    let bestD = Infinity
    for (const obstacle of this.state.obstacles.values()) {
      if (obstacle.broken) continue
      const pad = this.seaPadById.get(obstacle.padId)
      if (!pad) continue
      const d = Math.hypot(pad.x - at.x, pad.z - at.z)
      if (d <= OBSTACLES[obstacle.kind].radius && d < bestD) {
        bestD = d
        best = obstacle
      }
    }
    return best
  }

  /** 海障掉血：砸到 0 就报废（`broken`，渲染换成断桩 / 断索）；玩家可以花钱修。 */
  private damageObstacle(padId: string, damage: number): void {
    const obstacle = this.state.obstacles.get(padId)
    if (!obstacle || obstacle.broken) return
    obstacle.hp -= damage
    if (obstacle.hp > 0) return
    obstacle.hp = 0
    obstacle.broken = true
    const pad = this.seaPadById.get(padId)
    this.events.push({ type: 'obstacleBroken', padId, x: pad?.x ?? 0, z: pad?.z ?? 0 })
  }

  /** 水雷引爆：溅射范围内的海面船吃穿甲伤害，水雷自己报废（一次性）。 */
  private detonateObstacle(obstacle: SeaObstacle, at: { x: number; z: number }): void {
    const blast = OBSTACLES[obstacle.kind].blast!
    const pad = this.seaPadById.get(obstacle.padId)
    const x = pad?.x ?? at.x
    const z = pad?.z ?? at.z
    // 先报废再结算：被炸沉的船不会在同一步再触发一次。
    this.damageObstacle(obstacle.padId, obstacle.hp)
    for (const enemy of this.state.enemies) {
      if (!enemy.alive || ENEMIES[enemy.kind].domain !== 'surface') continue
      const pose = enemyPose(enemy)
      if (Math.hypot(pose.x - x, pose.z - z) > Math.max(blast.splash, OBSTACLES[obstacle.kind].radius))
        continue
      this.hitEnemy(enemy, blast.damage * damageMultiplier('ap', this.armorOf(enemy)), `obstacle:${obstacle.kind}`)
      enemy.flash = 1
      if (enemy.hp <= 0) this.sinkEnemy(enemy, pose)
    }
    this.events.push({ type: 'blast', x, z, padId: obstacle.padId, radius: blast.splash })
  }

  /**
   * 破障单位（撞角船 / 破障艇）：沿自己的航线走，够得着（`OBSTACLE.reach`）自己会拆的那类海障就停下来砸；
   * 撞角船还顺路撞码头。砸开一个缺口就掉头走——它的活干完了，后面的船队从缺口过。
   * 返回 true = 这一步它停着砸（不前进）。
   */
  private stepBreaker(enemy: Enemy, pose: { x: number; z: number }, dt: number): boolean {
    const breaker = ENEMIES[enemy.kind].breaker!
    let target: SeaObstacle | null = null
    let bestD = OBSTACLE.reach
    for (const obstacle of this.state.obstacles.values()) {
      if (obstacle.broken) continue
      if (breaker.kinds && !breaker.kinds.includes(obstacle.kind)) continue
      const pad = this.seaPadById.get(obstacle.padId)
      if (!pad) continue
      const d = Math.hypot(pad.x - pose.x, pad.z - pose.z)
      if (d <= bestD) {
        bestD = d
        target = obstacle
      }
    }
    if (target) {
      this.damageObstacle(target.padId, breaker.damage * dt)
      if (target.broken) enemy.fleeing = true
      return true
    }
    if (!breaker.docks) return false
    for (const tower of this.state.towers.values()) {
      if (tower.state !== 'ok' || TIERS[tower.kind].chain !== 'harbor') continue
      const pad = this.getPad(tower.padId)
      if (!pad || Math.hypot(pad.x - pose.x, pad.z - pose.z) > OBSTACLE.reach) continue
      this.damageTower(tower.padId, breaker.damage * dt, true, 'blast', ENEMIES[enemy.kind].damageType, enemy.kind)
      if ((tower.state as Tower['state']) === 'ruin') enemy.fleeing = true
      return true
    }
    return false
  }

  /** 每个登陆口各条走廊的放烟点（烟幕船停下放烟的位置，`SMOKE_DROP`），指挥官按缺口选战术用。 */
  private smokeDrops(gate: string): readonly { x: number; z: number }[] {
    let list = this.smokeDropCache.get(gate)
    if (!list) {
      list = this.map.corridors
        .filter((k) => k.gate === gate)
        .map((k) => {
          const route = buildRoute(k.id, k.points)
          const p = routePose(route, route.length * SMOKE_DROP)
          return { x: p.x, z: p.z }
        })
      this.smokeDropCache.set(gate, list)
    }
    return list
  }
  private readonly smokeDropCache = new Map<string, { x: number; z: number }[]>()

  /** 烟幕消散：每步走一次，寿命到 0 的烟拿掉。 */
  private stepSmokes(dt: number): void {
    const s = this.state
    if (!s.smokes.length) return
    for (const smoke of s.smokes) smoke.life -= dt
    s.smokes = s.smokes.filter((smoke) => smoke.life > 0)
    for (const smoke of s.smokes) smoke.revealed = this.smokeRevealed(smoke)
  }

  /**
   * 1.18.3 R3：这片烟有没有被侦察链看穿（1.18.3 §3.3 遮蔽：谁解 = 我方侦察链）。
   * 烟幕中心在某座侦察工事的看穿距离（`reveal`，烽火台 55 米 … 雷达站 80 米）内就看穿整片烟——
   * 侦察要建在登陆口这一侧才有用，不是造一座就全岛免疫。
   */
  smokeRevealed(smoke: Smoke): boolean {
    for (const tower of this.state.towers.values()) {
      if (tower.state !== 'ok') continue
      const reveal = TIERS[tower.kind].reveal
      if (!reveal) continue
      const pad = this.getPad(tower.padId)
      if (pad && Math.hypot(pad.x - smoke.x, pad.z - smoke.z) <= reveal) return true
    }
    return false
  }

  /** 这个位置被没看穿的烟盖住了吗（烟里的海面船不能被索敌）。 */
  private concealedAt(x: number, z: number): boolean {
    for (const smoke of this.state.smokes) {
      if (smoke.revealed) continue
      if (Math.hypot(smoke.x - x, smoke.z - z) <= smoke.radius) return true
    }
    return false
  }

  /** 击沉一艘船（结算赏金、掉战利品、发事件）。燃烧与水雷都走这里。 */
  private sinkEnemy(enemy: Enemy, pose: { x: number; z: number }): void {
    if (!enemy.alive) return
    enemy.alive = false
    enemy.sink = 0.001
    const def = ENEMIES[enemy.kind]
    const bounty = enemy.role === 'scout' ? COMMANDER.scoutBounty : def.bounty
    this.income('bounty', bounty, pose.x, pose.z)
    if (enemy.role !== 'scout' && def.domain === 'surface')
      dropLoot(this.state.logistics, enemy.id, enemy.kind, bounty, pose.x, pose.z)
    this.events.push({ type: 'kill', x: pose.x, z: pose.z, kind: enemy.kind, bounty, by: enemy.lastHit })
    if (enemy.role === 'scout') {
      this.state.commander.scout = 'lost'
      this.events.push({ type: 'scout', result: 'lost', gate: this.state.commander.targetGate })
    }
  }

  /** 工事受伤：耐久归零变废墟（`lethal` 为 false 时最多打到 1 点耐久）。只动工事，从不碰防线。 */
  private damageTower(
    padId: string,
    damage: number,
    lethal = true,
    cause: WeaponKind | 'blast' = 'shell',
    dtype?: DamageType,
    by = 'unknown',
  ): void {
    const tower = this.state.towers.get(padId)
    if (!tower || tower.state !== 'ok') return
    // 海盗打工事按材质结算（1.18.3 §3.4）：火克木构、爆破克石构、穿甲克钢混，箭与枪弹对建筑都打折。
    const hit = dtype ? damage * structureMultiplier(dtype, TIERS[tower.kind].material) : damage
    const was = tower.hp
    tower.hp = Math.max(lethal ? 0 : 1, tower.hp - hit)
    this.recorder.towerHit(tower.kind, by, was - tower.hp, tower.hp / tower.maxHp)
    // 1.18.3 §3.3 点燃：海盗的火（火船、风筝、火矢）点着木构工事，烧着的这几秒停火并缓慢掉耐久；石构以上不吃。
    if (dtype === 'fire' && TIERS[tower.kind].material === 'wood' && tower.hp > 0)
      tower.burning = Math.max(tower.burning ?? 0, IGNITE.towerSeconds)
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
        enemy.kind,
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
  private fireBroadside(
    from: readonly [number, number],
    range: number,
    damage: number,
    small = false,
  ): boolean {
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
      source: small ? 'escort' : 'mothership',
    })
    this.events.push({
      type: 'broadside',
      x: from[0],
      z: from[1],
      padId: target.padId,
      ...(small ? { small: true } : {}),
    })
    return true
  }

  /**
   * 决战里母船的导弹（1.18.3 R4.4）：点射程内**最值钱**的开火工事（累计投入最高），穿甲、能打垮。
   * 舷炮打最近的、导弹打最贵的——两样轮流压，玩家不能只靠把重炮藏在后排。
   */
  private fireMissile(from: readonly [number, number], range: number, damage: number): boolean {
    if (this.state.shells.length >= LIMITS.projectiles) return false
    let best: Tower | null = null
    let bestValue = -1
    for (const tower of this.state.towers.values()) {
      if (tower.state !== 'ok' || !TIERS[tower.kind].weapon) continue
      const pad = this.getPad(tower.padId)!
      if (Math.hypot(pad.x - from[0], pad.z - from[1]) > range) continue
      const value = totalInvestment(tower.kind)
      if (value > bestValue) {
        bestValue = value
        best = tower
      }
    }
    if (!best) return false
    const pad = this.getPad(best.padId)!
    const dist = Math.hypot(from[0] - pad.x, from[1] - pad.z)
    this.state.shells.push({
      id: this.nextId++,
      sx: from[0],
      sy: 6,
      sz: from[1],
      ex: pad.x,
      ez: pad.z,
      ey: (pad.lift ?? 0) + 1.8 * (pad.scale ?? 1),
      t: 0,
      duration: Math.max(0.6, dist / 45),
      weapon: 'shell',
      dtype: 'ap',
      damage,
      splash: 0,
      targetPad: best.padId,
      source: 'missile',
    })
    this.events.push({ type: 'broadside', x: from[0], z: from[1], padId: best.padId, missile: true })
    return true
  }

  /**
   * 工事能打的大船（1.18.3 R4）：射程内最近的护卫舰或母船，按 `prefer` 里「巨构」的位置排名；
   * 排名比现有目标好（数字更小）才换。决战之外母船船体到了保底就不算目标。返回目标位置与编号（0 = 母船）。
   */
  private shipTarget(
    def: TierDef,
    pad: PadDef,
    rankToBeat: number,
  ): { x: number; z: number; id: number } | null {
    // 小船优先：护卫舰和决战之外的母船只在射程内没有别的船可打时才打（排在所有小船之后）；
    // 决战里的母船按「巨构」在 `prefer` 里的位置排（重击链仅次于铁甲）。
    // 实测：让重炮在总攻时优先打停在走廊口的护卫舰，炮弹全耗在 1000 血的大船上，登陆船趁机冲上来。
    const decisive = this.state.commander.phase === 'decisive'
    const at = def.prefer.indexOf('colossus')
    const rank = decisive && at >= 0 ? at : def.prefer.length + 1
    if (rank >= rankToBeat) return null
    const m = this.state.mothership
    let best: { x: number; z: number; id: number } | null = null
    let bestD = Infinity
    const floor = this.state.commander.phase !== 'decisive' && m.hp <= m.maxHp * MOTHERSHIP.floor + 1e-6
    if (!floor) {
      const p = mothershipPosition(this.map, m)
      const d = Math.hypot(p.x - pad.x, p.z - pad.z)
      if (d <= def.range + MOTHERSHIP.radius) {
        best = { ...p, id: 0 }
        bestD = d
      }
    }
    for (const e of m.escorts) {
      if (e.sunk || (decisive && best)) continue
      const p = escortPosition(this.map, e)
      const d = Math.hypot(p.x - pad.x, p.z - pad.z)
      if (d <= def.range + ESCORT.radius && d < bestD) {
        best = { ...p, id: e.uid }
        bestD = d
      }
    }
    return best
  }

  /** 反舰导弹骚扰（1.18.0 Q4 / 1.18.3 R4.3）：母船进了超远射程就慢慢装填、打一发，命中削甲板小船。 */
  private stepHarass(
    tower: Tower,
    harass: NonNullable<TierDef['harass']>,
    pad: PadDef,
    dt: number,
  ): void {
    const at = mothershipPosition(this.map, this.state.mothership)
    const d = Math.hypot(at.x - pad.x, at.z - pad.z)
    if (d > harass.range) return
    tower.harassCd = (tower.harassCd ?? harass.interval / 2) - dt
    if (tower.harassCd > 0 || this.state.shells.length >= LIMITS.projectiles) return
    tower.harassCd = harass.interval
    const sy = (pad.lift ?? 0) + 2
    this.state.shells.push({
      id: this.nextId++,
      weapon: 'shell',
      dtype: 'ap',
      damage: harass.damage,
      splash: 0,
      targetShip: 0,
      harass: harass.boats,
      tier: tower.kind,
      sx: pad.x,
      sy,
      sz: pad.z,
      ex: at.x,
      ez: at.z,
      ey: -9,
      t: 0,
      duration: Math.max(0.8, d / 60),
    })
    this.events.push({ type: 'shot', weapon: 'shell', padId: tower.padId, x: pad.x, y: sy, z: pad.z })
  }

  /** 母船挨了一发（1.18.3 R4.1）：三条伤损线结算；决战里船体归零 = 通关。 */
  private hitMothership(damage: number, dtype: DamageType | undefined, harass = 0): void {
    const s = this.state
    const m = s.mothership
    const decisive = s.commander.phase === 'decisive'
    const at = mothershipPosition(this.map, m)
    const result = damageMothership(m, damage, dtype, decisive)
    let boats = result.boats
    if (harass > 0) {
      // 反舰导弹骚扰（1.18.0 Q4）：削掉甲板上待放的小船，母船张满帆躲开这一段（R4.3）。
      const n = Math.min(m.stock, harass)
      m.stock -= n
      boats += n
      m.evade = 12
      this.events.push({ type: 'harass', x: at.x, z: at.z, boats })
    }
    if (result.sunk && s.phase === 'play') {
      s.phase = 'victory'
      this.events.push({ type: 'shipSunk', x: at.x, z: at.z, mother: true })
      this.events.push({ type: 'victory' })
    }
  }

  /** 护卫舰挨了一发（1.18.3 R4.2）：打沉了有赏金，本幕少一路。 */
  private hitEscort(uid: number, damage: number, dtype: DamageType | undefined): void {
    const e = this.state.mothership.escorts.find((x) => x.uid === uid)
    if (!e || !damageEscort(e, damage, dtype)) return
    const at = escortPosition(this.map, e)
    this.income('bounty', ESCORT_BOUNTY, at.x, at.z)
    this.events.push({ type: 'shipSunk', x: at.x, z: at.z, mother: false })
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
    this.updateCommand(dt)
    for (const tower of this.state.towers.values()) {
      tower.recoil = Math.max(0, tower.recoil - dt * 4)
      if (tower.state !== 'ok') continue
      // 1.18.3 R3：被点燃的木构工事停火几秒（火克木构，也逼玩家换石构）。
      if (tower.burning) {
        tower.burning = Math.max(0, tower.burning - dt)
        const was = tower.hp
        tower.hp = Math.max(1, tower.hp - IGNITE.towerDps * dt)
        this.recorder.towerHit(tower.kind, 'fire', was - tower.hp, tower.hp / tower.maxHp)
        continue
      }
      tower.cooldown -= dt
      const def = this.statsOf(tower)
      // 不开火的（木栅、烽火台、瞭望台）与只打空中的（高射炮：空中敌人第三幕才有）不找目标。
      if (!def.weapon || def.targets.length === 0) continue
      const pad = this.getPad(tower.padId)!
      if (def.harass) this.stepHarass(tower, def.harass, pad, dt)
      // 目标：只找够得着的作战域；先挑自己克制的护甲类型（`prefer` 靠前的优先），同档里打沿航线走得最远的。
      let target: Enemy | null = null
      let targetRank = Infinity
      for (const enemy of this.state.enemies) {
        const edef = ENEMIES[enemy.kind]
        if (!enemy.alive || (enemy.wait > 0 && edef.ground)) continue
        if (!this.reaches(def, edef)) continue
        const pose = enemyPose(enemy)
        if (Math.hypot(pose.x - pad.x, pose.z - pad.z) > def.range) continue
        // 1.18.3 R3：烟幕里的船不能被索敌（除非侦察链揭示了烟）。
        if (edef.domain === 'surface' && this.concealedAt(pose.x, pose.z)) continue
        const at = def.prefer.indexOf(enemy.armorClass ?? edef.armorClass)
        const rank = at < 0 ? def.prefer.length : at
        if (!target || rank < targetRank || (rank === targetRank && enemy.s > target.s)) {
          target = enemy
          targetRank = rank
        }
      }
      // 1.18.3 R6 集火标记：罩住它的指挥所标了谁，够得着就改打谁（伤害加成在开火时算）。
      const cmd = this.commandOver(pad)
      let marked = false
      const markId = cmd?.mark ? this.marks.get(cmd.padId) : undefined
      if (markId !== undefined && target?.id !== markId) {
        const m = this.state.enemies.find((e) => e.id === markId && e.alive)
        if (m && this.reaches(def, ENEMIES[m.kind])) {
          const p = enemyPose(m)
          if (Math.hypot(p.x - pad.x, p.z - pad.z) <= def.range) {
            target = m
            targetRank = 0
            marked = true
          }
        }
      } else if (markId !== undefined) marked = true
      // 1.18.3 R4：母船与护卫舰（巨构）也是目标。重击链优先打它们（仅次于铁甲），别的链只在没有船可打时才打。
      // 决战之外母船船体到了保底就不再浪费炮弹。
      const ship =
        def.targets.includes('surface') ? this.shipTarget(def, pad, target ? targetRank : Infinity) : null
      if (!target && !ship) continue
      const now = ship ?? enemyPose(target!)
      tower.angle = Math.atan2(now.z - pad.z, now.x - pad.x)
      if (tower.cooldown > 0) continue
      if (this.state.shells.length >= LIMITS.projectiles) continue
      // 提前量：迭代求炮弹到达时目标会在哪儿（大船慢，打船不算提前量）。
      let t = Math.hypot(now.x - pad.x, now.z - pad.z) / def.shellSpeed
      let aim = now
      if (!ship)
        for (let i = 0; i < 3; i++) {
          aim = target!.landed ? now : enemyPose(target!, target!.s + target!.speed * t)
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
      // 指挥链加成：打集火标记的目标 +mark，齐射这一发 +bonus。
      const salvo = this.salvoReady.delete(tower.padId) ? (cmd?.salvo?.bonus ?? 0) : 0
      const boost = (marked && !ship ? 1 + (cmd?.mark ?? 0) : 1) * (1 + salvo)
      this.state.shells.push({
        weapon: def.weapon,
        dtype: def.damageType ?? undefined,
        ignite: def.ignite,
        damage: def.damage * boost,
        splash: ship ? 0 : def.splash,
        ...(ship ? { targetShip: ship.id } : { targetEnemy: target!.id }),
        tier: tower.kind,
        ey: ship
          ? -9
          : (ENEMIES[target!.kind].altitude ?? (ENEMIES[target!.kind].ground ? 0.9 : -11.6)),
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
        this.damageTower(shell.targetPad, shell.damage, !shell.nonLethal, shell.weapon, shell.dtype, shell.source)
        continue
      }
      if (shell.targetUnit !== undefined) {
        const unit = s.units.find((u) => u.id === shell.targetUnit && u.down <= 0)
        if (unit) this.hurtUnit(unit, shell.damage, shell.dtype)
        this.events.push({
          type: 'splash',
          x: shell.ex,
          z: shell.ez,
          hit: !!unit,
          weapon: shell.weapon,
          target: 'water',
        })
        continue
      }
      if (shell.targetShip !== undefined) {
        // 打母船 / 护卫舰：船大，不会落空。
        if (shell.targetShip === 0) this.hitMothership(shell.damage, shell.dtype, shell.harass ?? 0)
        else this.hitEscort(shell.targetShip, shell.damage, shell.dtype)
        this.events.push({
          type: 'splash',
          x: shell.ex,
          z: shell.ez,
          hit: true,
          weapon: shell.weapon,
          target: 'water',
          tier: shell.tier,
        })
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
        const by = shell.source ?? shell.tier ?? 'unknown'
        this.hitEnemy(enemy, Math.max(1, shell.damage * (shell.dtype ? damageMultiplier(shell.dtype, armor) : 1)), by)
        // 1.18.3 R3：火攻链的点燃——挨着的船开始持续掉血（按火对护甲的倍率）。
        if (shell.ignite) {
          enemy.burning = Math.max(enemy.burning ?? 0, shell.ignite.seconds)
          enemy.burnBy = by
          enemy.burnDps = Math.max(enemy.burnDps ?? 0, shell.ignite.dps)
        }
        if (enemy.hp <= 0) this.sinkEnemy(enemy, pose)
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
