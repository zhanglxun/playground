import {
  ARROW,
  TOWERS,
  LIMITS,
  isTowerKind,
  towerStats,
  upgradePrice,
  totalInvestment,
  type TowerKind,
  type WeaponKind,
  CORE,
  ENEMIES,
  LANDING,
  LANES,
  START_COINS,
  WAVE,
  hpMultiplier,
  waveGroups,
  type EnemyKind,
  type LaneId,
  type PadDef,
} from './defenseData'

import { TOWER_ANCHORS } from './models/anchors'
import { parseCheckpoint, type DefenseCheckpoint } from './defenseSave'

/**
 * 海防塔防模拟（纯逻辑，不碰 three.js）。
 *
 * - 固定 1/20 秒子步；`step(dt)` 接受任意 dt，内部切成子步，所以倍速与暂停都安全。
 * - **没有任何随机数**：同样的指令序列必得同样的结果，测试可以直接跑几十波。
 * - 渲染只读 `state`，用 `drainEvents()` 取一次性事件（开火、命中、击沉……）做特效。
 */

export type Phase = 'prep' | 'wave' | 'over'
export type TowerState = 'ok' | 'ruin'

export interface Enemy {
  id: number
  kind: EnemyKind
  lane: LaneId
  /** 沿航线已走的距离。 */
  s: number
  hp: number
  maxHp: number
  speed: number
  /** 横向偏移（垂直航向，米）：每艘船在航道里走自己的线，不排成一条队。 */
  lat: number
  /** 摇摆相位。 */
  phase: number
  /** 已经靠岸登陆：停在终点洗劫，直到被击沉。 */
  landed: boolean
  landTimer: number
  /** 刚被命中的闪光 1→0，渲染用。 */
  flash: number
  alive: boolean
  /** 被击沉后的下沉进度 0→1；活着时为 0。 */
  sink: number
  gunCooldown: number
}

export interface Tower {
  kind: TowerKind
  level: number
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
  damage: number
  splash: number
  targetEnemy?: number
  targetPad?: string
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
  | { type: 'splash'; x: number; z: number; hit: boolean; weapon: WeaponKind }
  | { type: 'enemyShot'; x: number; z: number; weapon: WeaponKind }
  | { type: 'kill'; x: number; z: number; kind: EnemyKind; bounty: number }
  | { type: 'landed'; kind: EnemyKind; x: number; z: number }
  | { type: 'raid'; kind: EnemyKind; x: number; z: number; damage: number; stolen: number }
  | { type: 'towerHit'; padId: string }
  | { type: 'towerDown'; padId: string }
  | { type: 'waveStart'; wave: number }
  | { type: 'waveClear'; wave: number; reward: number }
  | { type: 'over'; wave: number }

export interface DefenseState {
  phase: Phase
  /** 进行中的波数；备战时是下一波。 */
  wave: number
  /** 备战倒计时（秒）。 */
  countdown: number
  coins: number
  coreHp: number
  coreMax: number
  /** 本局打通的最高波数（通关一波记一次）。 */
  wavesCleared: number
  enemies: Enemy[]
  towers: Map<string, Tower>
  shells: Shell[]
}

export type CommandResult = { ok: true } | { ok: false; reason: string }

const SUBSTEP = 1 / 20
const SINK_SECONDS = 1.2

interface LaneGeometry {
  points: readonly (readonly [number, number])[]
  cumulative: number[]
  length: number
}

function buildLaneGeometry(points: readonly (readonly [number, number])[]): LaneGeometry {
  const cumulative = [0]
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!
    cumulative.push(cumulative[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]))
  }
  return { points, cumulative, length: cumulative[cumulative.length - 1]! }
}

const LANE_GEOMETRY: Record<LaneId, LaneGeometry> = Object.fromEntries(
  LANES.map((lane) => [lane.id, buildLaneGeometry(lane.points)]),
) as Record<LaneId, LaneGeometry>

export function laneLength(lane: LaneId): number {
  return LANE_GEOMETRY[lane].length
}

/** 航线上走了 s 的位置与朝向（单位向量）。s 超出范围时夹到两端。 */
export function lanePose(
  lane: LaneId,
  s: number,
): { x: number; z: number; dx: number; dz: number } {
  const g = LANE_GEOMETRY[lane]
  const d = Math.max(0, Math.min(g.length, s))
  let i = 1
  while (i < g.cumulative.length - 1 && g.cumulative[i]! < d) i++
  const a = g.points[i - 1]!,
    b = g.points[i]!
  const segment = g.cumulative[i]! - g.cumulative[i - 1]!
  const t = segment > 0 ? (d - g.cumulative[i - 1]!) / segment : 0
  const dx = (b[0] - a[0]) / segment,
    dz = (b[1] - a[1]) / segment
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx, dz }
}

/** 无随机数的确定性散列（0–1）：同一艘船永远得到同样的偏移与速度。 */
const unit = (id: number, salt: number): number => {
  const v = Math.sin(id * 12.9898 + salt * 78.233) * 43758.5453
  return v - Math.floor(v)
}

const FADE_DISTANCE = 14

/** 一艘船在航道上走了 s 时的真实位置：航线中心线 + 横向偏移（临近终点逐渐收拢）+ 轻微摇摆。 */
export function enemyPose(
  enemy: Pick<Enemy, 'lane' | 'lat' | 'phase' | 's'>,
  s: number = enemy.s,
): { x: number; z: number; dx: number; dz: number } {
  const pose = lanePose(enemy.lane, s)
  const remain = Math.max(0, laneLength(enemy.lane) - s)
  const fade = Math.min(1, remain / FADE_DISTANCE)
  const off = (enemy.lat + Math.sin(s * 0.11 + enemy.phase) * 0.9) * fade
  return { x: pose.x - pose.dz * off, z: pose.z + pose.dx * off, dx: pose.dx, dz: pose.dz }
}

interface SpawnEntry {
  at: number
  kind: EnemyKind
  lane: LaneId
}

export class DefenseSim {
  readonly state: DefenseState
  private readonly pads: ReadonlyMap<string, PadDef>
  private events: DefenseEvent[] = []
  private nextId = 1
  private spawnQueue: SpawnEntry[] = []
  private waveTime = 0
  private accumulator = 0
  private checkpoint: DefenseCheckpoint | null = null

  constructor(pads: readonly PadDef[]) {
    this.pads = new Map(pads.map((pad) => [pad.id, pad]))
    this.state = this.freshState(0)
  }

  private freshState(wavesCleared: number): DefenseState {
    return {
      phase: 'prep',
      wave: 1,
      countdown: WAVE.firstPrep,
      coins: START_COINS,
      coreHp: CORE.maxHp,
      coreMax: CORE.maxHp,
      wavesCleared,
      enemies: [],
      towers: new Map(),
      shells: [],
    }
  }

  getPad(id: string): PadDef | undefined {
    return this.pads.get(id)
  }

  /** 渲染取走自上次以来的一次性事件。 */
  drainEvents(): DefenseEvent[] {
    const out = this.events
    this.events = []
    return out
  }

  /** 重新开一局（保留最高波数记录）。 */
  restart(): void {
    const best = this.state.wavesCleared
    Object.assign(this.state, this.freshState(best))
    this.spawnQueue = []
    this.waveTime = 0
    this.accumulator = 0
    this.nextId = 1
    this.checkpoint = null
    this.events = []
  }

  // ---------- 指令 ----------

  build(padId: string, kind: TowerKind = 'arrow'): CommandResult {
    if (!isTowerKind(kind)) return { ok: false, reason: '未知工事' }
    const def = TOWERS[kind]
    if (this.state.wave < def.unlockWave)
      return { ok: false, reason: `第 ${def.unlockWave} 波解锁${def.name}` }
    const pad = this.pads.get(padId)
    if (!pad) return { ok: false, reason: '没有这个炮位' }
    if (this.state.phase === 'over') return { ok: false, reason: '本局已经结束' }
    if (this.state.towers.has(padId)) return { ok: false, reason: '这里已经有工事了' }
    if (this.state.coins < def.cost) return { ok: false, reason: '金币不够' }
    this.state.coins -= def.cost
    this.state.towers.set(padId, {
      padId,
      kind,
      level: 1,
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
        ? totalInvestment(tower.kind, tower.level) * TOWERS[tower.kind].rebuildRate
        : ARROW.cost * ARROW.rebuildRate,
    )
  }

  upgrade(padId: string): CommandResult {
    const tower = this.state.towers.get(padId)
    if (!tower || tower.state !== 'ok' || tower.level >= 3 || this.state.phase === 'over')
      return { ok: false, reason: '当前无法升级' }
    const price = upgradePrice(tower.kind, tower.level)
    if (this.state.coins < price) return { ok: false, reason: '金币不够' }
    this.state.coins -= price
    const missing = tower.maxHp - tower.hp
    tower.level++
    tower.maxHp = towerStats(tower.kind, tower.level).hp
    tower.hp = tower.maxHp - missing
    return { ok: true }
  }

  repairCost(padId: string): number {
    const t = this.state.towers.get(padId)
    return t && t.state === 'ok'
      ? Math.ceil((1 - t.hp / t.maxHp) * totalInvestment(t.kind, t.level) * 0.3)
      : 0
  }

  repair(padId: string): CommandResult {
    const t = this.state.towers.get(padId)
    if (!t || t.state !== 'ok' || t.hp >= t.maxHp || this.state.phase === 'over')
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
    if (this.state.phase === 'over') return { ok: false, reason: '本局已经结束' }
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
        ? totalInvestment(t.kind, t.level) * TOWERS[t.kind].refundRate
        : ARROW.cost * ARROW.refundRate,
    )
  }

  sell(padId: string): CommandResult {
    const tower = this.state.towers.get(padId)
    if (!tower) return { ok: false, reason: '这里没有工事' }
    if (this.state.phase === 'over') return { ok: false, reason: '本局已经结束' }
    if (tower.state === 'ok') this.state.coins += this.sellRefund(padId)
    this.state.towers.delete(padId)
    return { ok: true }
  }

  /** 备战期提前出击：剩余秒数 × 0.5 金币。 */
  startWave(): CommandResult {
    if (this.state.phase !== 'prep') return { ok: false, reason: '现在不是备战期' }
    this.state.coins += Math.floor(this.state.countdown * 0.5)
    this.beginWave()
    return { ok: true }
  }

  /** Only prep checkpoints are persisted. Exiting during combat restores its starting layout. */
  save(): DefenseCheckpoint {
    if (this.state.phase !== 'prep' && this.checkpoint)
      return structuredClone({ ...this.checkpoint, wavesCleared: this.state.wavesCleared })
    const s = this.state
    return {
      version: 1,
      wave: s.wave,
      countdown: Math.max(0, s.countdown),
      coins: s.coins,
      coreHp: s.coreHp,
      wavesCleared: s.wavesCleared,
      towers: [...s.towers.values()].map((t) => ({ ...t })),
    }
  }

  restore(value: unknown): boolean {
    const save = parseCheckpoint(value, this.pads)
    if (!save) return false
    this.restart()
    Object.assign(this.state, save, {
      phase: 'prep',
      coreMax: CORE.maxHp,
      towers: new Map(save.towers.map((t) => [t.padId, { ...t, cooldown: 0.5, recoil: 0 }])),
    })
    this.checkpoint = structuredClone(save)
    return true
  }

  retry(): CommandResult {
    if (this.state.phase !== 'over' || !this.checkpoint)
      return { ok: false, reason: '没有可重试的波次' }
    const best = this.state.wavesCleared
    this.restore(this.checkpoint)
    this.state.wavesCleared = best
    return { ok: true }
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

  private beginWave(): void {
    this.checkpoint = this.save()
    this.checkpoint.countdown = 0
    const { wave } = this.state
    const entries: SpawnEntry[] = []
    let n = 0
    for (const group of waveGroups(wave))
      for (let i = 0; i < group.count; i++) {
        // 出场时刻抖动 ±0.8 秒，船不会整整齐齐地一艘接一艘。
        const jitter = (unit(wave * 101 + n++, 5) - 0.5) * 1.6
        entries.push({
          at: Math.max(0, group.delay + i * group.gap + jitter),
          kind: group.kind,
          lane: group.lane,
        })
      }
    entries.sort((a, b) => a.at - b.at)
    this.spawnQueue = entries
    this.waveTime = 0
    this.state.phase = 'wave'
    this.state.countdown = 0
    this.events.push({ type: 'waveStart', wave })
  }

  private tick(dt: number): void {
    const s = this.state
    if (s.phase === 'over') {
      this.settleSinking(dt)
      return
    }
    if (s.phase === 'prep') {
      s.countdown -= dt
      if (s.countdown <= 0) this.beginWave()
    }
    if (s.phase === 'wave') {
      this.waveTime += dt
      while (
        this.state.enemies.length < LIMITS.enemies &&
        this.spawnQueue.length &&
        this.spawnQueue[0]!.at <= this.waveTime
      ) {
        const entry = this.spawnQueue.shift()!
        this.spawn(entry.kind, entry.lane)
      }
    }
    this.moveEnemies(dt)
    this.updateTowers(dt)
    this.updateShells(dt)
    this.settleSinking(dt)
    if (s.coreHp <= 0) {
      s.coreHp = 0
      s.phase = 'over'
      this.events.push({ type: 'over', wave: s.wave })
      return
    }
    if (
      s.phase === 'wave' &&
      this.spawnQueue.length === 0 &&
      !s.enemies.some((e) => e.alive) &&
      s.shells.length === 0
    ) {
      const reward = WAVE.clearBase + WAVE.clearPerWave * s.wave
      s.coins += reward
      s.wavesCleared = Math.max(s.wavesCleared, s.wave)
      s.coreHp = Math.min(s.coreMax, s.coreHp + 2)
      this.events.push({ type: 'waveClear', wave: s.wave, reward })
      // 受损但没被摧毁的工事，波间回复 25% 耐久。
      for (const tower of s.towers.values())
        if (tower.state === 'ok') tower.hp = Math.min(tower.maxHp, tower.hp + tower.maxHp * 0.25)
      s.wave += 1
      s.phase = 'prep'
      s.countdown = WAVE.prep
    }
  }

  private spawn(kind: EnemyKind, lane: LaneId): void {
    const def = ENEMIES[kind]
    const hp = Math.round(def.hp * hpMultiplier(this.state.wave))
    const id = this.nextId++
    this.state.enemies.push({
      id,
      kind,
      lane,
      s: 0,
      hp,
      maxHp: hp,
      speed: def.speed * (0.82 + unit(id, 2) * 0.36),
      lat: (unit(id, 1) - 0.5) * 5,
      phase: unit(id, 3) * Math.PI * 2,
      landed: false,
      landTimer: 0,
      flash: 0,
      alive: true,
      sink: 0,
      gunCooldown: 1,
    })
  }

  private moveEnemies(dt: number): void {
    const s = this.state
    for (const enemy of s.enemies) {
      if (!enemy.alive) continue
      const def = ENEMIES[enemy.kind]
      enemy.flash = Math.max(0, enemy.flash - dt * 5)
      if (!enemy.landed) {
        enemy.s = Math.min(laneLength(enemy.lane), enemy.s + enemy.speed * dt)
      }
      const pose = enemyPose(enemy)
      if (def.gun) {
        enemy.gunCooldown -= dt
        if (enemy.gunCooldown <= 0) {
          const target = this.nearestTower(pose.x, pose.z, def.gun.range)
          if (target) {
            if (s.shells.length < LIMITS.projectiles) {
              enemy.gunCooldown = def.gun.interval
              const pad = this.pads.get(target.padId)!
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
                damage: def.gun.damage,
                splash: 0,
                targetPad: target.padId,
              })
              this.events.push({ type: 'enemyShot', x: pose.x, z: pose.z, weapon: def.weapon })
            }
          }
        }
      }
      if (!enemy.landed && enemy.s >= laneLength(enemy.lane)) {
        enemy.landed = true
        enemy.landTimer = LANDING.firstDelay
        this.events.push({ type: 'landed', kind: enemy.kind, x: pose.x, z: pose.z })
      }
      if (enemy.landed) {
        enemy.landTimer -= dt
        if (enemy.landTimer <= 0) {
          enemy.landTimer = LANDING.interval
          const stolen = Math.min(s.coins, def.steal)
          s.coins -= stolen
          s.coreHp -= def.landDamage
          this.events.push({
            type: 'raid',
            kind: enemy.kind,
            x: pose.x,
            z: pose.z,
            damage: def.landDamage,
            stolen,
          })
        }
      }
    }
  }

  private nearestTower(x: number, z: number, range: number): Tower | null {
    let best: Tower | null = null,
      bestDist = range
    for (const tower of this.state.towers.values()) {
      if (tower.state !== 'ok') continue
      const pad = this.pads.get(tower.padId)!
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
      const def = towerStats(tower.kind, tower.level)
      const pad = this.pads.get(tower.padId)!
      // 目标：射程内沿航线走得最远的那艘（最前）。
      let target: Enemy | null = null
      for (const enemy of this.state.enemies) {
        if (!enemy.alive) continue
        const pose = enemyPose(enemy)
        if (Math.hypot(pose.x - pad.x, pose.z - pad.z) > def.range) continue
        if (!target || enemy.s > target.s) target = enemy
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
      const anchor = TOWER_ANCHORS[tower.kind]
      const scale = pad.scale ?? 1
      const muzzle = anchor.muzzle
      const sx =
        pad.x + (Math.cos(tower.angle) * muzzle[0] - Math.sin(tower.angle) * muzzle[2]) * scale
      const sz =
        pad.z + (Math.sin(tower.angle) * muzzle[0] + Math.cos(tower.angle) * muzzle[2]) * scale
      const sy = (pad.lift ?? 0) + (anchor.headY + muzzle[1]) * scale
      this.state.shells.push({
        weapon: def.weapon,
        damage: def.damage,
        splash: def.splash,
        targetEnemy: target.id,
        ey: -11.6,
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
        const target = s.towers.get(shell.targetPad)
        if (target?.state === 'ok') {
          target.hp = Math.max(0, target.hp - shell.damage)
          this.events.push({ type: 'towerHit', padId: target.padId })
          if (target.hp === 0) {
            target.state = 'ruin'
            this.events.push({ type: 'towerDown', padId: target.padId })
          }
        }
        continue
      }
      let hitAny = false
      for (const enemy of s.enemies) {
        if (!enemy.alive || (shell.splash === 0 && enemy.id !== shell.targetEnemy)) continue
        const pose = enemyPose(enemy)
        const def = ENEMIES[enemy.kind]
        if (Math.hypot(pose.x - shell.ex, pose.z - shell.ez) > shell.splash + def.radius) continue
        hitAny = true
        enemy.flash = 1
        enemy.hp -= Math.max(1, shell.damage - def.armor)
        if (enemy.hp <= 0) {
          enemy.alive = false
          enemy.sink = 0.001
          s.coins += def.bounty
          this.events.push({
            type: 'kill',
            x: pose.x,
            z: pose.z,
            kind: enemy.kind,
            bounty: def.bounty,
          })
        }
      }
      this.events.push({
        type: 'splash',
        x: shell.ex,
        z: shell.ez,
        hit: hitAny,
        weapon: shell.weapon,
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
