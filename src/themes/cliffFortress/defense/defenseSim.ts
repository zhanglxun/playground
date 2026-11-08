import {
  CANNON,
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
  | { type: 'shot'; padId: string; x: number; y: number; z: number }
  | { type: 'splash'; x: number; z: number; hit: boolean }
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
  }

  // ---------- 指令 ----------

  build(padId: string): CommandResult {
    const pad = this.pads.get(padId)
    if (!pad) return { ok: false, reason: '没有这个炮位' }
    if (this.state.phase === 'over') return { ok: false, reason: '本局已经结束' }
    if (this.state.towers.has(padId)) return { ok: false, reason: '这里已经有工事了' }
    if (this.state.coins < CANNON.cost) return { ok: false, reason: '金币不够' }
    this.state.coins -= CANNON.cost
    this.state.towers.set(padId, {
      padId,
      hp: CANNON.hp,
      maxHp: CANNON.hp,
      state: 'ok',
      cooldown: 0.5,
      angle: 0,
      recoil: 0,
    })
    return { ok: true }
  }

  rebuildCost(): number {
    return Math.round(CANNON.cost * CANNON.rebuildRate)
  }

  rebuild(padId: string): CommandResult {
    const tower = this.state.towers.get(padId)
    if (!tower || tower.state !== 'ruin') return { ok: false, reason: '这里没有废墟' }
    if (this.state.phase === 'over') return { ok: false, reason: '本局已经结束' }
    const cost = this.rebuildCost()
    if (this.state.coins < cost) return { ok: false, reason: '金币不够' }
    this.state.coins -= cost
    tower.state = 'ok'
    tower.hp = tower.maxHp
    tower.cooldown = 0.5
    return { ok: true }
  }

  sellRefund(): number {
    return Math.round(CANNON.cost * CANNON.refundRate)
  }

  sell(padId: string): CommandResult {
    const tower = this.state.towers.get(padId)
    if (!tower) return { ok: false, reason: '这里没有工事' }
    if (this.state.phase === 'over') return { ok: false, reason: '本局已经结束' }
    if (tower.state === 'ok') this.state.coins += this.sellRefund()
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
      while (this.spawnQueue.length && this.spawnQueue[0]!.at <= this.waveTime) {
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
    if (s.phase === 'wave' && this.spawnQueue.length === 0 && !s.enemies.some((e) => e.alive)) {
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
            enemy.gunCooldown = def.gun.interval
            target.hp -= def.gun.damage
            this.events.push({ type: 'towerHit', padId: target.padId })
            if (target.hp <= 0) {
              target.hp = 0
              target.state = 'ruin'
              this.events.push({ type: 'towerDown', padId: target.padId })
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
      const pad = this.pads.get(tower.padId)!
      // 目标：射程内沿航线走得最远的那艘（最前）。
      let target: Enemy | null = null
      for (const enemy of this.state.enemies) {
        if (!enemy.alive) continue
        const pose = enemyPose(enemy)
        if (Math.hypot(pose.x - pad.x, pose.z - pad.z) > CANNON.range) continue
        if (!target || enemy.s > target.s) target = enemy
      }
      if (!target) continue
      const now = enemyPose(target)
      tower.angle = Math.atan2(now.z - pad.z, now.x - pad.x)
      if (tower.cooldown > 0) continue
      // 提前量：迭代求炮弹到达时目标会在哪儿。
      let t = Math.hypot(now.x - pad.x, now.z - pad.z) / CANNON.shellSpeed
      let aim = now
      for (let i = 0; i < 3; i++) {
        aim = target.landed ? now : enemyPose(target, target.s + target.speed * t)
        t = Math.hypot(aim.x - pad.x, aim.z - pad.z) / CANNON.shellSpeed
      }
      tower.cooldown = CANNON.interval
      tower.recoil = 1
      tower.angle = Math.atan2(aim.z - pad.z, aim.x - pad.x)
      this.state.shells.push({
        id: this.nextId++,
        sx: pad.x,
        sy: (pad.lift ?? 0) + 2.4 * (pad.scale ?? 1),
        sz: pad.z,
        ex: aim.x,
        ez: aim.z,
        t: 0,
        duration: Math.max(0.2, t),
      })
      this.events.push({
        type: 'shot',
        padId: tower.padId,
        x: pad.x,
        y: (pad.lift ?? 0) + 2.4 * (pad.scale ?? 1),
        z: pad.z,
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
      let hitAny = false
      for (const enemy of s.enemies) {
        if (!enemy.alive) continue
        const pose = enemyPose(enemy)
        const def = ENEMIES[enemy.kind]
        if (Math.hypot(pose.x - shell.ex, pose.z - shell.ez) > CANNON.splash + def.radius) continue
        hitAny = true
        enemy.flash = 1
        enemy.hp -= CANNON.damage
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
      this.events.push({ type: 'splash', x: shell.ex, z: shell.ez, hit: hitAny })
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
