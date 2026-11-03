import { CATCH_PRESENTATION } from '../../shared/boatFishing'
import type {
  BoatFishing,
  FishingCatch,
  FishingInput,
  FishingOutcome,
  FishingSnapshot,
  FishingView,
} from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import {
  FISHING_TUNING as T,
  FISH_CATALOG,
  ZONE_LABELS,
  pickSpecies,
  type FishSpecies,
  type FishingConditions,
} from './fishingRules'
import { FishingSpots, type FishingSpot, type FishingSpotCandidate } from './fishingSpots'

/**
 * 一竿鱼的状态机（对标参考视频 探索4/9）：
 *
 *   就绪 ─F→ 抛竿（力度条往返）─F→ 等鱼（假咬…真咬）─窗口内 F→ 收线 ─→ 结果
 *                                    │早按→「太早了」  │错过→「鱼跑了」  │张力满→「断线」
 *
 * 收线时鱼一挣扎就往画面左或右冲，玩家往反方向拉竿（A/D、←/→）顶住；咬钩后立刻提竿
 * 是「完美提竿」，收线先拿一截进度。
 *
 * 只用真实秒数推进，不依赖帧率；随机数注入，测试可复现。所有手感数字在
 * `FISHING_TUNING`（`fishingRules.ts`）。
 */

type Phase =
  | { kind: 'idle' }
  | { kind: 'casting'; spot: FishingSpot; elapsed: number }
  | {
      kind: 'waiting'
      spot: FishingSpot
      landing: { x: number; z: number }
      perfect: boolean
      elapsed: number
      biteAt: number
      window: number
      nibbles: number[]
    }
  | {
      kind: 'reeling'
      spot: FishingSpot
      landing: { x: number; z: number }
      species: FishSpecies
      perfect: boolean
      strike: 'perfect' | 'normal'
      progress: number
      tension: number
      /** 挣扎时鱼往画面哪边冲；0 = 没在挣扎。 */
      run: -1 | 0 | 1
      countering: boolean
      struggleTimer: number
    }
  | {
      kind: 'result'
      spot: FishingSpot | null
      landing: { x: number; z: number } | null
      outcome: FishingOutcome
      fish: FishingCatch | null
      elapsed: number
    }

/** 浮标状态，给 `fishingVisuals.ts` 画浮标、鱼线、咬钩水花。 */
export interface BobberState {
  x: number
  z: number
  /** 浮标此刻的表现：漂着、假咬轻点、真咬下沉、收线中被拖回。 */
  motion: 'floating' | 'nibble' | 'bite' | 'reeling'
  /** 收线进度（0～1），浮标从落点往船边拖。 */
  progress: number
  struggling: boolean
  /** 鱼冲的方向换算成的水平偏移方向（世界坐标单位向量 × ±1），没在冲时为 0。 */
  runX: number
  runZ: number
}

export class FishingSession implements BoatFishing {
  readonly spots: FishingSpots
  private phase: Phase = { kind: 'idle' }
  private readySpot: FishingSpot | null = null
  private pose: BoatPose = { x: 0, z: 0, heading: 0, speed: 0 }
  /** 此刻的昼夜和天气：决定夜间鱼、雨天鱼咬不咬钩。世界每帧更新。 */
  conditions: FishingConditions = { night: false, rain: false }
  /** 图鉴里已有的鱼：没钓到过的鱼更容易咬钩（`FISHING_TUNING.unseenBoost`）。 */
  private readonly collected = new Set<string>()
  setCollected(ids: Iterable<string>): void {
    for (const id of ids) this.collected.add(id)
  }
  readonly catalog = FISH_CATALOG
  elapsedSeconds = 0
  get presentationFacing(): number {
    return Math.atan2(-this.view.rightZ, this.view.rightX)
  }
  /** 画面右方；没给时按默认镜头（从 +x、-z 方向看）估一个。 */
  private view: FishingView = { rightX: Math.SQRT1_2, rightZ: Math.SQRT1_2 }

  constructor(
    candidates: readonly FishingSpotCandidate[],
    private readonly random: () => number,
    private readonly isWater: (x: number, z: number) => boolean = () => true,
  ) {
    this.spots = new FishingSpots(candidates, random)
  }

  get engaged(): boolean {
    const kind = this.phase.kind
    return (
      kind === 'casting' ||
      kind === 'waiting' ||
      kind === 'reeling' ||
      (this.phase.kind === 'result' &&
        this.phase.outcome === 'caught' &&
        this.phase.elapsed < CATCH_PRESENTATION.duration)
    )
  }

  update(seconds: number, pose: BoatPose, input: FishingInput, view?: FishingView): void {
    if (!Number.isFinite(seconds) || seconds < 0) return
    const dt = Math.min(seconds, 0.1)
    this.elapsedSeconds += dt
    this.pose = pose
    if (view) this.view = view
    const phase = this.phase
    const busy = phase.kind === 'idle' ? null : phase.spot
    this.spots.update(dt, this.engaged ? busy : null)
    const settled = Math.abs(pose.speed) < T.readySpeed
    this.readySpot = settled ? this.spots.nearest(pose.x, pose.z) : null

    switch (phase.kind) {
      case 'idle':
        if (input.actionPressed && this.readySpot)
          this.phase = { kind: 'casting', spot: this.readySpot, elapsed: 0 }
        return
      case 'casting':
        if (input.cancelPressed) {
          this.phase = { kind: 'idle' }
          return
        }
        phase.elapsed += dt
        if (input.actionPressed) this.cast(phase.spot, this.power(phase.elapsed))
        return
      case 'waiting':
        this.updateWaiting(phase, dt, input)
        return
      case 'reeling':
        this.updateReeling(phase, dt, input)
        return
      case 'result':
        phase.elapsed += dt
        if (phase.outcome === 'caught' && phase.elapsed < CATCH_PRESENTATION.duration) {
          if (input.cancelPressed && phase.elapsed >= CATCH_PRESENTATION.protected)
            phase.elapsed = CATCH_PRESENTATION.duration
          return
        }
        // 开船离开或停留够久，卡片自己收起。
        if (!settled || phase.elapsed > T.resultSeconds) this.phase = { kind: 'idle' }
        else if (input.actionPressed && this.readySpot)
          this.phase = { kind: 'casting', spot: this.readySpot, elapsed: 0 }
        return
    }
  }

  snapshot(): FishingSnapshot | null {
    const phase = this.phase
    switch (phase.kind) {
      case 'idle':
        return this.readySpot
          ? { phase: 'ready', spotLabel: ZONE_LABELS[this.readySpot.zone] }
          : null
      case 'casting': {
        const ideal = this.idealPower(phase.spot)
        const band = T.perfectRadius / T.castReach
        return {
          phase: 'casting',
          power: this.power(phase.elapsed),
          idealMin: Math.max(0, ideal - band),
          idealMax: Math.min(1, ideal + band),
        }
      }
      case 'waiting': {
        const nibble = phase.nibbles.some(
          (at) => phase.elapsed >= at && phase.elapsed < at + T.nibbleSeconds,
        )
        const biting = phase.elapsed >= phase.biteAt && phase.elapsed < phase.biteAt + phase.window
        return { phase: 'waiting', perfect: phase.perfect, nibble, biting }
      }
      case 'reeling':
        return {
          phase: 'reeling',
          progress: phase.progress,
          tension: phase.tension,
          struggling: phase.run !== 0,
          run: phase.run,
          countering: phase.countering,
          strike: phase.strike,
        }
      case 'result':
        return {
          phase: 'result',
          outcome: phase.outcome,
          catch: phase.fish,
          elapsed: phase.elapsed,
        }
    }
  }

  cancel(): void {
    this.phase = { kind: 'idle' }
  }

  /** 正在钓的钓点（给画面高亮用）。 */
  get activeSpot(): FishingSpot | null {
    return this.phase.kind === 'idle' ? this.readySpot : this.phase.spot
  }

  get bobber(): BobberState | null {
    const phase = this.phase
    if (phase.kind === 'waiting') {
      const snap = this.snapshot() as Extract<FishingSnapshot, { phase: 'waiting' }>
      return {
        ...phase.landing,
        motion: snap.biting ? 'bite' : snap.nibble ? 'nibble' : 'floating',
        progress: 0,
        struggling: false,
        runX: 0,
        runZ: 0,
      }
    }
    if (phase.kind === 'reeling')
      return {
        ...phase.landing,
        motion: 'reeling',
        progress: phase.progress,
        struggling: phase.run !== 0,
        runX: phase.run * this.view.rightX,
        runZ: phase.run * this.view.rightZ,
      }
    return null
  }

  /** 力度条：在 [minPower, 1] 之间做三角波往返。 */
  private power(elapsed: number): number {
    const t = (elapsed / T.powerPeriod) % 1
    const wave = t < 0.5 ? t * 2 : 2 - t * 2
    return T.minPower + (1 - T.minPower) * wave
  }

  /** 落进圈心需要的力度：小艇到圈心的距离 / 最远抛距。 */
  private idealPower(spot: FishingSpot): number {
    const distance = Math.hypot(spot.x - this.pose.x, spot.z - this.pose.z)
    return Math.max(T.minPower, Math.min(1, distance / T.castReach))
  }

  private cast(spot: FishingSpot, power: number): void {
    const dx = spot.x - this.pose.x,
      dz = spot.z - this.pose.z
    const distance = Math.hypot(dx, dz)
    // 船就停在圈心上时，顺着船头抛出去。
    const ux = distance > 0.01 ? dx / distance : Math.sin(this.pose.heading),
      uz = distance > 0.01 ? dz / distance : Math.cos(this.pose.heading)
    const reach = power * T.castReach
    const aimed = { x: this.pose.x + ux * reach, z: this.pose.z + uz * reach }
    const perfect = Math.hypot(aimed.x - spot.x, aimed.z - spot.z) < T.perfectRadius
    // Avoid placing the float on shore after a long overshoot; this does not grant a perfect cast.
    const landing = this.isWater(aimed.x, aimed.z) ? aimed : { x: spot.x, z: spot.z }
    const [min, max] = T.waitSeconds
    const biteAt = (min + (max - min) * this.random()) * (perfect ? T.perfectWaitScale : 1)
    const nibbles: number[] = []
    const count = Math.floor(this.random() * (T.maxNibbles + 1))
    for (let i = 0; i < count; i++) nibbles.push(biteAt * (0.25 + 0.55 * this.random()))
    nibbles.sort((a, b) => a - b)
    this.phase = {
      kind: 'waiting',
      spot,
      landing,
      perfect,
      elapsed: 0,
      biteAt,
      window: perfect ? T.perfectBiteWindow : T.biteWindow,
      nibbles,
    }
  }

  private updateWaiting(
    phase: Extract<Phase, { kind: 'waiting' }>,
    dt: number,
    input: FishingInput,
  ) {
    if (input.cancelPressed) {
      this.phase = { kind: 'idle' }
      return
    }
    phase.elapsed += dt
    const biting = phase.elapsed >= phase.biteAt && phase.elapsed < phase.biteAt + phase.window
    if (input.actionPressed) {
      if (biting) {
        const species = pickSpecies(
          phase.spot.zone,
          phase.perfect,
          this.random(),
          this.conditions,
          this.collected,
        )
        const sharp = phase.elapsed - phase.biteAt < T.strikePerfectSeconds
        this.phase = {
          kind: 'reeling',
          spot: phase.spot,
          landing: phase.landing,
          species,
          perfect: phase.perfect,
          strike: sharp ? 'perfect' : 'normal',
          progress: sharp ? T.strikeHeadStart : 0,
          tension: 0,
          run: 0,
          countering: false,
          struggleTimer: this.struggleGap() + (sharp ? T.strikeStruggleDelay : 0),
        }
      } else this.finish(phase.spot, phase.landing, 'too-early', null)
      return
    }
    if (phase.elapsed >= phase.biteAt + phase.window)
      this.finish(phase.spot, phase.landing, 'missed', null)
  }

  private updateReeling(
    phase: Extract<Phase, { kind: 'reeling' }>,
    dt: number,
    input: FishingInput,
  ) {
    if (input.cancelPressed) {
      this.finish(phase.spot, phase.landing, 'gave-up', null)
      return
    }
    const strength = phase.species.strength
    phase.struggleTimer -= dt
    if (phase.struggleTimer <= 0) {
      const starting = phase.run === 0
      phase.run = starting ? (this.random() < 0.5 ? -1 : 1) : 0
      phase.struggleTimer = starting
        ? this.between(T.struggleLength) * strength
        : this.struggleGap()
    }
    const struggle = phase.run !== 0 ? 1 : 0
    const steer = input.steer ?? 0
    // 往鱼冲的反方向拉是顶住；顺着拉是帮倒忙；不拉就是原来的手感。
    phase.countering = struggle === 1 && steer === -phase.run
    const wrongWay = struggle === 1 && steer === phase.run
    const pull = phase.countering ? T.counterTensionScale : wrongWay ? T.wrongWayTensionScale : 1
    const penalty = phase.countering ? T.counterReelPenalty : T.struggleReelPenalty
    if (input.action) {
      phase.progress += T.reelRate * (1 - penalty * struggle) * dt
      if (struggle) phase.tension += T.struggleTensionRise * strength * pull * dt
      // 鱼不冲：张力回到「绷着但安全」那一档（从高处也会慢慢落回来）。
      else phase.tension += (T.tensionHold - phase.tension) * (1 - Math.exp(-T.tensionSettle * dt))
    } else {
      phase.tension -= T.tensionFall * dt
      if (!phase.countering) phase.progress -= T.slackLoss * strength * struggle * dt
    }
    phase.progress = Math.max(0, Math.min(1, phase.progress))
    phase.tension = Math.max(0, phase.tension)
    if (phase.tension >= 1) {
      this.finish(phase.spot, phase.landing, 'snapped', null)
      return
    }
    if (phase.progress >= 1) {
      phase.spot.fishLeft -= 1
      this.collected.add(phase.species.id)
      const [min, max] = phase.species.sizeCm
      // 大个头少见：尺寸偏向下限。
      const sizeCm = Math.round((min + (max - min) * this.random() ** 1.6) * 2) / 2
      this.finish(phase.spot, phase.landing, 'caught', {
        speciesId: phase.species.id,
        name: phase.species.name,
        rarity: phase.species.rarity,
        sizeCm,
        color: phase.species.look.color,
        look: phase.species.look,
      })
    }
  }

  private finish(
    spot: FishingSpot | null,
    landing: { x: number; z: number } | null,
    outcome: FishingOutcome,
    fish: FishingCatch | null,
  ) {
    this.phase = { kind: 'result', spot, landing, outcome, fish, elapsed: 0 }
  }

  private struggleGap(): number {
    return this.between(T.struggleGap)
  }

  private between([min, max]: readonly [number, number]): number {
    return min + (max - min) * this.random()
  }
}
