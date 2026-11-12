import type { ActId, EnemyKind, IncomeSource, ObstacleKind, TacticId, TierId } from './defenseData'

/**
 * 海防战报（1.18.3 战报 v1）：每一次进攻一份汇总 + 这段时间里玩家的操作时间线。
 *
 * - **一份战报** 从这次进攻的集结开始（决战从决战开始）到打退 / 失守 / 通关为止。
 * - **一局**（`BattleRun`）是一串战报，从开局（或读档）开始，到通关 / 失守 / 重开为止。
 * - 本地攒在浏览器里（`defenseReportStore.ts`），测试台「导出战报」下载成 JSON；
 *   云端表 `defense_battle_reports` 一份战报一行，字段与这里一一对应（建表说明见
 *   docs/planning/1.18.3-崖岛海防-战报表-建表说明.md）。
 * - 机器人（`playCampaign`）跑出来的也是同一种战报，真人与机器人可以逐项对比。
 *
 * **字段只加不改**：要改含义就升 `REPORT_SCHEMA`，分析脚本按它分开处理。
 */
export const REPORT_SCHEMA = 1

/** 一处伤害 / 击杀的来源：工事的级 id（`arrow`）、`soldier:<营地级>`、`boat:<艇种>`、`obstacle:<海障>`。 */
export type DamageSource = string

export interface PirateLine {
  /** 派出来的（船、空中单位、登陆兵都算；登陆兵按下船算）。 */
  sent: number
  killed: number
  /** 船：靠了岸（开始洗劫 / 放兵）；登陆兵：走到了总部。 */
  landed: number
  /** 打总部的次数与扣的耐久。 */
  hqHits: number
  hqDamage: number
}

export interface DefenseLine {
  /** 这次进攻开始时场上有几座（机动单位：几个）。 */
  count: number
  shots: number
  /** 打在海盗身上的伤害（已按克制倍率结算）。 */
  damage: number
  kills: number
  /** 按海盗种类分的击杀数。 */
  killsBy: Partial<Record<EnemyKind, number>>
}

export type CommandType =
  | 'build'
  | 'upgrade'
  | 'sell'
  | 'repair'
  | 'rebuild'
  | 'startAct'
  | 'hurry'
  | 'collectPack'
  | 'collectCrate'

export interface CommandEntry {
  /** 本局开始后的模拟秒数（不含整备期之外的暂停；测试台加速也按模拟秒算）。 */
  t: number
  type: CommandType
  pad?: string
  /** 建 / 升之后是哪一级（工事 id 或海障种类）。 */
  kind?: TierId | ObstacleKind
  /** 这一下花的钱（拆除为负 = 退款）。 */
  cost: number
}

export type ReportOutcome = 'cleared' | 'lost' | 'victory' | 'abandoned'

export interface BattleReport {
  schema: typeof REPORT_SCHEMA
  /** 数值版本（`DEFENSE_BALANCE_REVISION`）：数值几乎天天在改，不同版本的数据不能混着比。 */
  revision: string
  /** 这份战报的 id（UUID，云端表主键；重传靠它去重）。 */
  id: string
  runId: string
  /** 这一局里的第几份（从 0 数）。 */
  index: number
  /** `human` = 真人；机器人跑的写策略名。 */
  player: string
  act: ActId
  /** 本幕第几次进攻（从 0 数；等于本幕常规次数 = 幕末总攻）。 */
  assault: number
  totalAssaults: number
  climax: boolean
  decisive: boolean
  tactics: TacticId[]
  /** 指挥官按缺口选的主战术（null = 常规轮换）。 */
  reason: TacticId | null
  prongs: number
  gates: string[]
  /** 玩家的情报等级（0 无侦察 … 3 雷达站）。 */
  intel: number
  /** 本局开始后的模拟秒数。 */
  startedAt: number
  duration: number
  outcome: ReportOutcome
  core: { before: number; after: number; max: number }
  coins: {
    before: number
    after: number
    income: Partial<Record<IncomeSource, number>>
    /** 花销：建造、升级、修理、重建、修理所自动重建；拆除退款记负数到 `sell`。 */
    spent: Partial<Record<'build' | 'upgrade' | 'repair' | 'rebuild' | 'autoRebuild' | 'sell', number>>
  }
  pirates: Partial<Record<EnemyKind, PirateLine>>
  /** 键是伤害来源（见 `DamageSource`）。 */
  defense: Record<DamageSource, DefenseLine>
  losses: {
    towersLost: number
    autoRebuilt: number
    obstaclesBroken: number
    soldierDowns: number
    boatDowns: number
    /** 1.18.3 R6：我方飞机被击落几次。 */
    planeDowns: number
  }
  mothership: {
    hullBefore: number
    hullAfter: number
    hullMax: number
    sails: number
    escortsSunk: number
    harassHits: number
    broadsides: number
  }
  /**
   * 工事挨的打（1.18.3 R6.5 追加；更早的战报没有这一项）。
   * `hpBefore` / `hpAfter`：场上工事耐久之和 ÷ 满耐久之和（废墟算 0，0–1）。
   * `byTier`：每一级被打几下、实际掉了多少耐久、这一份里最低剩几成。
   * `byAttacker`：键是海盗种类，或 `mothership`（舷炮）、`escort`（护卫舰）、`missile`（导弹）、`fire`（燃烧）。
   */
  structures: {
    hpBefore: number
    hpAfter: number
    byTier: Partial<Record<TierId, { hits: number; damage: number; lowest: number }>>
    byAttacker: Record<string, { hits: number; damage: number }>
  }
  /**
   * 离失守有多近（1.18.3 R6.5 追加）：每个模拟步采样一次在场的进攻海盗。
   * `closestHq`：任何海盗离总部最近到过几米（null = 一个都没出发）；`deepest`：走得最远的航线进度（0–1）；
   * `peakAlive`：同时在场最多几个；`firstSpawn` / `lastSeen`：第一次、最后一次有海盗在场（从这份开始算的秒）。
   */
  pressure: {
    closestHq: number | null
    deepest: number
    peakAlive: number
    firstSpawn: number | null
    lastSeen: number | null
  }
  /** 这次进攻开始时的布防：每一级几座、每种海障几个。 */
  build: Partial<Record<TierId | ObstacleKind, number>>
  /** 上一份战报结束以来玩家的操作（第一份从开局算）。 */
  commands: CommandEntry[]
}

export interface BattleRun {
  schema: typeof REPORT_SCHEMA
  runId: string
  revision: string
  player: string
  /** 现实时间（ISO），本地分析排序用。 */
  startedAt: string
  /** 读档接着打的（不是从第一幕开头开始）。 */
  resumed: boolean
  reports: BattleReport[]
  /**
   * 这一局用过的测试台功能（跳幕、加金币、无敌…）：用过的局分析时单独看或剔除。
   * 倍速不算（不改变局面）。
   */
  testTools: string[]
  /** 结局：通关 / 失守；还没打完就是 null。 */
  result: { phase: 'victory' | 'over'; act: ActId; assault: number; minutes: number } | null
}

/** 一份战报开头要填的东西（由模拟在集结 / 决战开始时给）。 */
export interface ReportStart {
  act: ActId
  assault: number
  totalAssaults: number
  climax: boolean
  decisive: boolean
  tactics: TacticId[]
  reason: TacticId | null
  prongs: number
  gates: string[]
  intel: number
  core: number
  coreMax: number
  coins: number
  hull: number
  hullMax: number
  /** 场上工事耐久比例（见 `BattleReport.structures.hpBefore`）。 */
  structure: number
  build: Partial<Record<TierId | ObstacleKind, number>>
  /** 每个伤害来源开局时的数量（工事按级、士兵 `soldier:<级>`、战斗艇 `boat:<艇种>`）。 */
  counts: Record<DamageSource, number>
}

/**
 * 战报记录器：模拟在关键处调它（开火、伤害、击杀、派兵、上岸、打总部、收支、操作…），
 * 一次进攻结束时 `end` 出一份 `BattleReport`。不进存档、不影响模拟（纯旁听）。
 */
export class BattleRecorder {
  run: BattleRun
  /** 这个模拟里打完（通关 / 失守 / 重开）的局。 */
  readonly finished: BattleRun[] = []
  private cur: BattleReport | null = null
  private commands: CommandEntry[] = []
  /** 一份战报写完、或这一局有了结局 / 用了测试台时的回调（本地存储用）。 */
  onChange: ((run: BattleRun) => void) | null = null

  constructor(
    readonly revision: string,
    public player = 'human',
    private readonly newId: () => string = () =>
      globalThis.crypto?.randomUUID?.() ?? `run-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  ) {
    this.run = this.freshRun(false)
  }

  private freshRun(resumed: boolean): BattleRun {
    return {
      schema: REPORT_SCHEMA,
      runId: this.newId(),
      revision: this.revision,
      player: this.player,
      startedAt: new Date().toISOString(),
      resumed,
      reports: [],
      testTools: [],
      result: null,
    }
  }

  /** 开新的一局（重开、读档）。没打完的上一局记成 `abandoned` 收尾。 */
  startRun(resumed: boolean, now: number): void {
    if (this.cur) this.end('abandoned', now, null)
    if (this.run.reports.length || this.commands.length) this.finished.push(this.run)
    this.run = this.freshRun(resumed)
    this.commands = []
  }

  get recording(): boolean {
    return this.cur !== null
  }

  command(entry: CommandEntry): void {
    this.commands.push(entry)
  }

  begin(start: ReportStart, now: number): void {
    if (this.cur) this.end('abandoned', now, null)
    this.cur = {
      schema: REPORT_SCHEMA,
      revision: this.revision,
      id: this.newId(),
      runId: this.run.runId,
      index: this.run.reports.length,
      player: this.player,
      act: start.act,
      assault: start.assault,
      totalAssaults: start.totalAssaults,
      climax: start.climax,
      decisive: start.decisive,
      tactics: [...start.tactics],
      reason: start.reason,
      prongs: start.prongs,
      gates: [...start.gates],
      intel: start.intel,
      startedAt: round(now),
      duration: 0,
      outcome: 'abandoned',
      core: { before: start.core, after: start.core, max: start.coreMax },
      coins: { before: start.coins, after: start.coins, income: {}, spent: {} },
      pirates: {},
      defense: Object.fromEntries(
        Object.entries(start.counts).map(([k, n]) => [k, { count: n, shots: 0, damage: 0, kills: 0, killsBy: {} }]),
      ),
      losses: { towersLost: 0, autoRebuilt: 0, obstaclesBroken: 0, soldierDowns: 0, boatDowns: 0, planeDowns: 0 },
      mothership: {
        hullBefore: start.hull,
        hullAfter: start.hull,
        hullMax: start.hullMax,
        sails: 1,
        escortsSunk: 0,
        harassHits: 0,
        broadsides: 0,
      },
      structures: { hpBefore: start.structure, hpAfter: start.structure, byTier: {}, byAttacker: {} },
      pressure: { closestHq: null, deepest: 0, peakAlive: 0, firstSpawn: null, lastSeen: null },
      build: { ...start.build },
      commands: [],
    }
  }

  private line(source: DamageSource): DefenseLine {
    const d = this.cur!.defense
    return (d[source] ??= { count: 0, shots: 0, damage: 0, kills: 0, killsBy: {} })
  }
  private pirate(kind: EnemyKind): PirateLine {
    const p = this.cur!.pirates
    return (p[kind] ??= { sent: 0, killed: 0, landed: 0, hqHits: 0, hqDamage: 0 })
  }

  shot(source: DamageSource): void {
    if (this.cur) this.line(source).shots++
  }
  damage(source: DamageSource, amount: number): void {
    if (this.cur && amount > 0) this.line(source).damage += amount
  }
  kill(source: DamageSource | undefined, kind: EnemyKind): void {
    if (!this.cur) return
    this.pirate(kind).killed++
    const line = this.line(source ?? 'unknown')
    line.kills++
    line.killsBy[kind] = (line.killsBy[kind] ?? 0) + 1
  }
  sent(kind: EnemyKind): void {
    if (this.cur) this.pirate(kind).sent++
  }
  landed(kind: EnemyKind): void {
    if (this.cur) this.pirate(kind).landed++
  }
  hq(kind: EnemyKind, damage: number): void {
    if (!this.cur) return
    const p = this.pirate(kind)
    p.hqHits++
    p.hqDamage += damage
  }
  income(source: IncomeSource, amount: number): void {
    if (!this.cur) return
    const inc = this.cur.coins.income
    inc[source] = (inc[source] ?? 0) + amount
  }
  spend(type: keyof BattleReport['coins']['spent'], amount: number): void {
    if (!this.cur) return
    const sp = this.cur.coins.spent
    sp[type] = (sp[type] ?? 0) + amount
  }
  loss(field: keyof BattleReport['losses']): void {
    if (this.cur) this.cur.losses[field]++
  }
  /** 工事掉了耐久：`damage` 是实际掉的（已按材质结算、不超过剩余），`left` 是挨打后剩几成。 */
  towerHit(tier: TierId, by: string, damage: number, left: number): void {
    if (!this.cur || !(damage > 0)) return
    const st = this.cur.structures
    const t = (st.byTier[tier] ??= { hits: 0, damage: 0, lowest: 1 })
    t.hits++
    t.damage += damage
    t.lowest = Math.min(t.lowest, Math.max(0, left))
    const a = (st.byAttacker[by] ??= { hits: 0, damage: 0 })
    a.hits++
    a.damage += damage
  }
  /** 一步的采样：在场几个、离总部最近几米、最深进度。 */
  pressure(alive: number, closest: number, deepest: number, now: number): void {
    if (!this.cur || alive === 0) return
    const p = this.cur.pressure
    const t = round(now - this.cur.startedAt)
    p.firstSpawn ??= t
    p.lastSeen = t
    p.peakAlive = Math.max(p.peakAlive, alive)
    p.deepest = Math.max(p.deepest, deepest)
    if (Number.isFinite(closest)) p.closestHq = Math.min(p.closestHq ?? Infinity, closest)
  }
  ship(field: 'escortsSunk' | 'harassHits' | 'broadsides'): void {
    if (this.cur) this.cur.mothership[field]++
  }

  /** 结束这一份：补上结尾数字，挂到这一局上。返回写好的战报（没在记录就是 null）。 */
  end(
    outcome: ReportOutcome,
    now: number,
    after: { core: number; coins: number; hull: number; sails: number; structure?: number } | null,
  ): BattleReport | null {
    const r = this.cur
    if (!r) return null
    this.cur = null
    r.outcome = outcome
    r.duration = round(now - r.startedAt)
    if (after) {
      r.core.after = after.core
      r.coins.after = after.coins
      r.mothership.hullAfter = round(after.hull)
      r.mothership.sails = round(after.sails)
      if (after.structure !== undefined) r.structures.hpAfter = after.structure
    }
    for (const line of Object.values(r.defense)) line.damage = round(line.damage)
    for (const t of Object.values(r.structures.byTier)) {
      t.damage = round(t.damage)
      t.lowest = round(t.lowest)
    }
    for (const a of Object.values(r.structures.byAttacker)) a.damage = round(a.damage)
    r.pressure.deepest = round(r.pressure.deepest)
    if (r.pressure.closestHq !== null) r.pressure.closestHq = round(r.pressure.closestHq)
    // 操作时间线：上一份结束到这一份结束之间的。
    r.commands = this.commands
    this.commands = []
    this.run.reports.push(r)
    this.onChange?.(this.run)
    return r
  }

  /** 这一局打完了（通关 / 失守）。 */
  finish(phase: 'victory' | 'over', act: ActId, assault: number, now: number): void {
    this.run.result = { phase, act, assault, minutes: round(now / 60) }
    this.onChange?.(this.run)
  }

  /** 用了测试台功能：记在这一局上。 */
  testTool(name: string): void {
    if (this.run.testTools.includes(name)) return
    this.run.testTools.push(name)
    this.onChange?.(this.run)
  }
}

const round = (n: number) => Math.round(n * 100) / 100
