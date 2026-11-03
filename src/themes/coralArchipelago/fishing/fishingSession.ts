import { CATCH_PRESENTATION } from '../../shared/boatFishing'
import type {
  BoatFishing,
  FishingCastRecord,
  FishingCatch,
  FishingEscape,
  FishingInput,
  FishingInputDevice,
  FishingOutcome,
  FishingSnapshot,
  FishingView,
} from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import {
  FISHING_TUNING as T,
  FISH_CATALOG,
  ZONE_LABELS,
  FISHING_LOG_REVISION,
  LAST_BOTTLE_NOTE,
  ODDITIES,
  TREASURES,
  pickSpecies,
  sizeClassOf,
  type FishBehavior,
  type FishingZone,
  type FishSizeClass,
  type FishSpecies,
  type NibbleKind,
  type FishingConditions,
} from './fishingRules'
import { FishingSpots, type FishingSpot, type FishingSpotCandidate } from './fishingSpots'
import type { TreasureSpot } from './fishingTreasures'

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

/** 按这片水域的相对权重挑一样怪东西（`roll` ∈ [0,1)）。 */
/**
 * 按这片水域的相对权重挑一样怪东西（`roll` ∈ [0,1)）。还有宝物没找到时漂流瓶的权重乘
 * `bottleBoost`：孩子要靠它找宝物。
 */
function pickOddity(zone: FishingZone, roll: number, wantBottles: boolean): FishSpecies {
  const weight = (item: FishSpecies) =>
    item.zones[zone] * (wantBottles && item.id === 'drift-bottle' ? T.bottleBoost : 1)
  const total = ODDITIES.reduce((sum, item) => sum + weight(item), 0)
  let left = roll * total
  for (const item of ODDITIES) if ((left -= weight(item)) < 0) return item
  return ODDITIES[0]!
}

const NO_BEHAVIOR = { lengthScale: 1, gapScale: 1, riseScale: 1, grace: 0 } as const

/** 这条鱼的性格倍数；没写性格的鱼全是 1（走原来的挣扎）。 */
function behaviorOf(species: FishSpecies): {
  lengthScale: number
  gapScale: number
  riseScale: number
  grace: number
} {
  return species.behavior ? T.behaviors[species.behavior] : NO_BEHAVIOR
}

/** 浮标落水之后多久才可能有第一下假咬（甩竿飞行 0.5 秒，见 `fishingVisuals.ts`）。 */
const NIBBLE_EARLIEST = 0.7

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
      /** 每下假咬开始的秒数；每下持续 `nibbleSeconds`。 */
      nibbles: number[]
      nibbleSeconds: number
      nibbleKind: NibbleKind
      /** 抛竿时就定下的鱼（T3）：假咬的样子按它的大小档来，提竿钓到的就是它。 */
      species: FishSpecies
      sizeClass: FishSizeClass
      /** 连续失败后的保底放宽（T1）：这一竿咬钩窗口更宽、挣扎张力涨得慢。 */
      assist: boolean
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
      assist: boolean
      /** 鱼的性格（T2）与它的临时状态。 */
      behavior: FishBehavior
      /** 开冲 / 掉头后的反应宽限还剩几秒：这段时间张力按「顶住」算。 */
      grace: number
      /** 急转：这一冲里还要掉头几次——`struggleTimer` 降到这些值时掉头（从大到小）。 */
      reversals: number[]
      /** 扒底：连续按住了几秒、松手了几秒、扒住还剩几秒（0 = 没扒住）。 */
      holdSeconds: number
      releaseSeconds: number
      clampSeconds: number
    }
  /** 找到宝物（T6a）：卡片停一会儿，开船走或按 F 抛竿就收起。 */
  | { kind: 'found'; treasure: TreasureSpot; elapsed: number }
  | {
      kind: 'result'
      spot: FishingSpot | null
      landing: { x: number; z: number } | null
      outcome: FishingOutcome
      fish: FishingCatch | null
      elapsed: number
      escaped?: FishingEscape
    }

/** 浮标状态，给 `fishingVisuals.ts` 画浮标、鱼线、咬钩水花。 */
export interface BobberState {
  x: number
  z: number
  /** 浮标此刻的表现：漂着、假咬轻点、真咬下沉、收线中被拖回。 */
  motion: 'floating' | 'nibble' | 'bite' | 'reeling'
  /** 假咬的样子（鱼的大小档）与这一下假咬走到哪了（0～1）；不在假咬时为 null / 0。 */
  nibbleKind: NibbleKind | null
  nibbleT: number
  /** 收线时鱼的性格，以及扒底的鱼是不是扒住了（浮标沉着不动）。 */
  behavior: FishBehavior
  clamped: boolean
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
  /** 真咬钩之后连续失败了几竿（断线、慢了一步）；钓到一条清零。只在内存里，刷新即清。 */
  private failStreak = 0
  /** 这一竿正在累积的挥杆日志；饵抛出去时开始，一竿结束时收进 `records`。 */
  private log: CastLog | null = null
  private readonly records: FishingCastRecord[] = []
  /** 布景岛边的宝物点（世界设置）；捞到几个漂流瓶就揭开几个还没找到的。 */
  treasureSpots: readonly TreasureSpot[] = []
  private bottles = 0
  private readonly foundTreasures = new Set<string>()
  private readonly discoveries: string[] = []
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
    private readonly now: () => number = Date.now,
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
    const busy = phase.kind === 'idle' || phase.kind === 'found' ? null : phase.spot
    this.spots.update(dt, this.engaged ? busy : null)
    const settled = Math.abs(pose.speed) < T.readySpeed
    this.readySpot = settled ? this.spots.nearest(pose.x, pose.z) : null
    // 停到漂流瓶指的地方：找到宝物。正在钓、正在看钓获展示时不打断。
    if (settled && (phase.kind === 'idle' || (phase.kind === 'result' && !this.engaged))) {
      const treasure = this.revealedTreasures.find(
        (spot) => Math.hypot(spot.x - pose.x, spot.z - pose.z) < T.treasureRadius,
      )
      if (treasure) {
        this.foundTreasures.add(treasure.treasure.id)
        this.discoveries.push(treasure.treasure.id)
        this.phase = { kind: 'found', treasure, elapsed: 0 }
        return
      }
    }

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
        if (input.actionPressed)
          this.cast(phase.spot, this.power(phase.elapsed), input.device ?? 'keyboard')
        return
      case 'waiting':
        this.updateWaiting(phase, dt, input)
        return
      case 'reeling':
        this.updateReeling(phase, dt, input)
        return
      case 'found':
        phase.elapsed += dt
        if (!settled || phase.elapsed > T.foundSeconds) this.phase = { kind: 'idle' }
        else if (input.actionPressed && this.readySpot)
          this.phase = { kind: 'casting', spot: this.readySpot, elapsed: 0 }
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
          ? {
              phase: 'ready',
              spotLabel: ZONE_LABELS[this.readySpot.zone],
              ...(this.readySpot.kind === 'frenzy' ? { frenzy: true } : {}),
            }
          : null
      case 'found': {
        const { treasure } = phase.treasure
        return {
          phase: 'found',
          treasureId: treasure.id,
          name: treasure.name,
          emoji: treasure.emoji,
          text: treasure.found,
        }
      }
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
        const nibble = this.nibbleProgress(phase) !== null
        const biting = phase.elapsed >= phase.biteAt && phase.elapsed < phase.biteAt + phase.window
        return {
          phase: 'waiting',
          perfect: phase.perfect,
          nibble,
          biting,
          nibbleKind: nibble ? phase.nibbleKind : null,
        }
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
          behavior: phase.behavior,
          clamped: phase.clampSeconds > 0,
        }
      case 'result':
        return {
          phase: 'result',
          outcome: phase.outcome,
          catch: phase.fish,
          elapsed: phase.elapsed,
          ...(phase.escaped ? { escaped: phase.escaped } : {}),
        }
    }
  }

  cancel(): void {
    if (this.phase.kind === 'waiting' || this.phase.kind === 'reeling') this.endCast('cancelled')
    this.phase = { kind: 'idle' }
  }

  takeCastRecords(): FishingCastRecord[] {
    return this.records.splice(0)
  }

  setTreasureProgress(bottles: number, found: Iterable<string>): void {
    this.bottles = Math.max(this.bottles, bottles)
    for (const id of found) this.foundTreasures.add(id)
  }

  takeDiscoveries(): string[] {
    return this.discoveries.splice(0)
  }

  /** 已经揭开、还没找到的宝物点：比找到的多捞了几个漂流瓶，就按顺序揭开几个。 */
  get revealedTreasures(): TreasureSpot[] {
    const unfound = this.treasureSpots.filter((spot) => !this.foundTreasures.has(spot.treasure.id))
    const found = this.treasureSpots.length - unfound.length
    return unfound.slice(0, Math.max(0, this.bottles - found))
  }

  /** 正在钓的钓点（给画面高亮用）。 */
  get activeSpot(): FishingSpot | null {
    return this.phase.kind === 'idle' || this.phase.kind === 'found'
      ? this.readySpot
      : this.phase.spot
  }

  get bobber(): BobberState | null {
    const phase = this.phase
    if (phase.kind === 'waiting') {
      const snap = this.snapshot() as Extract<FishingSnapshot, { phase: 'waiting' }>
      return {
        ...phase.landing,
        motion: snap.biting ? 'bite' : snap.nibble ? 'nibble' : 'floating',
        nibbleKind: snap.nibbleKind ?? null,
        nibbleT: this.nibbleProgress(phase) ?? 0,
        behavior: 'default',
        clamped: false,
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
        nibbleKind: null,
        nibbleT: 0,
        behavior: phase.behavior,
        clamped: phase.clampSeconds > 0,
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

  private cast(spot: FishingSpot, power: number, device: FishingInputDevice): void {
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
    let biteAt =
      (min + (max - min) * this.random()) *
      (perfect ? T.perfectWaitScale : 1) *
      (spot.kind === 'frenzy' ? T.frenzyWaitScale : 1)
    // 鱼在抛竿时就定了（T3）：假咬的样子才能预告它的大小。同一个随机数切一小段给怪东西（T6），
    // 不多抽随机数。
    const roll = this.random()
    const species =
      roll < T.oddityChance
        ? pickOddity(
            spot.zone,
            roll / T.oddityChance,
            TREASURES.some((treasure) => !this.foundTreasures.has(treasure.id)),
          )
        : pickSpecies(
            spot.zone,
            perfect,
            (roll - T.oddityChance) / (1 - T.oddityChance),
            this.conditions,
            this.collected,
          )
    const sizeClass = sizeClassOf(species)
    const nibble = T.nibbles[sizeClass]
    // 假咬排在浮标落水之后、真咬之前，最后一下离真咬留出空隙；等得太短（大鱼慢拖一下要 0.7 秒）
    // 就把真咬往后推一点。
    const span = nibble.count * nibble.seconds + (nibble.count - 1) * nibble.gap
    const earliest = NIBBLE_EARLIEST
    biteAt = Math.max(biteAt, earliest + span + T.nibbleClearance)
    const start = earliest + (biteAt - T.nibbleClearance - span - earliest) * this.random()
    const nibbles = Array.from(
      { length: nibble.count },
      (_, i) => start + i * (nibble.seconds + nibble.gap),
    )
    const assist = this.failStreak >= T.assistAfterFails
    this.phase = {
      kind: 'waiting',
      spot,
      landing,
      perfect,
      elapsed: 0,
      biteAt,
      window: (perfect ? T.perfectBiteWindow : T.biteWindow) + (assist ? T.assistBiteWindow : 0),
      nibbles,
      nibbleSeconds: nibble.seconds,
      nibbleKind: nibble.kind,
      species,
      sizeClass,
      assist,
    }
    this.log = {
      castAt: new Date(this.now()).toISOString(),
      zone: spot.zone,
      castPower: power,
      perfectCast: perfect,
      input: device,
      night: this.conditions.night,
      rain: this.conditions.rain,
      assist,
      frenzy: spot.kind === 'frenzy',
      waitSec: 0,
      species,
      unseen: species.oddity ? null : !this.collected.has(species.id),
      strike: null,
      reel: null,
    }
  }

  private updateWaiting(
    phase: Extract<Phase, { kind: 'waiting' }>,
    dt: number,
    input: FishingInput,
  ) {
    if (input.cancelPressed) {
      this.endCast('cancelled')
      this.phase = { kind: 'idle' }
      return
    }
    phase.elapsed += dt
    if (this.log) this.log.waitSec = phase.elapsed
    const biting = phase.elapsed >= phase.biteAt && phase.elapsed < phase.biteAt + phase.window
    if (input.actionPressed) {
      if (biting) {
        const species = phase.species
        const sharp = phase.elapsed - phase.biteAt < T.strikePerfectSeconds
        if (this.log) {
          this.log.strike = sharp ? 'perfect' : 'normal'
          this.log.reel = {
            seconds: 0,
            progress: sharp ? T.strikeHeadStart : 0,
            maxTension: 0,
            struggles: 0,
            struggleSec: 0,
            counteredSec: 0,
            wrongWaySec: 0,
          }
        }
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
          // 怪东西不挣扎，一路收上来就行。
          struggleTimer: species.oddity
            ? Infinity
            : this.struggleGap() * behaviorOf(species).gapScale +
              (sharp ? T.strikeStruggleDelay : 0),
          assist: phase.assist,
          behavior: species.behavior ?? 'default',
          grace: 0,
          reversals: [],
          holdSeconds: 0,
          releaseSeconds: 0,
          clampSeconds: 0,
        }
      } else this.finish(phase.spot, phase.landing, 'too-early', null)
      return
    }
    if (phase.elapsed >= phase.biteAt + phase.window)
      // 鱼已经定了：结果卡片给它的剪影，让孩子知道跑掉的是条什么样的鱼。
      this.finish(phase.spot, phase.landing, 'missed', null, {
        look: phase.species.look,
        rarity: phase.species.rarity,
        nearMiss: false,
      })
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
    const b = behaviorOf(phase.species)
    phase.struggleTimer -= dt
    phase.grace = Math.max(0, phase.grace - dt)
    if (phase.struggleTimer <= 0) {
      const starting = phase.run === 0
      phase.run = starting ? (this.random() < 0.5 ? -1 : 1) : 0
      if (starting && this.log?.reel) this.log.reel.struggles += 1
      phase.struggleTimer = starting
        ? this.between(T.struggleLength) * strength * b.lengthScale
        : this.struggleGap() * b.gapScale
      phase.grace = starting ? b.grace : 0
      phase.reversals = []
      if (starting && phase.behavior === 'darter') {
        // 一冲里掉头 1～2 次，均匀分在这一冲的中段。
        const [fewest, most] = T.behaviors.darter.reversals
        const count = fewest + Math.floor(this.random() * (most - fewest + 1))
        for (let i = 1; i <= count; i++)
          phase.reversals.push(phase.struggleTimer * (1 - i / (count + 1)))
      }
    } else if (phase.run !== 0 && phase.reversals.length && phase.struggleTimer <= phase.reversals[0]!) {
      phase.reversals.shift()
      phase.run = -phase.run as -1 | 1
      phase.grace = b.grace
    }
    // 扒底：一直按住就扒住礁石（收线停住），松手一会儿就松开。
    if (phase.behavior === 'clinger') {
      const c = T.behaviors.clinger
      if (input.action) {
        phase.releaseSeconds = 0
        if (phase.clampSeconds > 0) {
          phase.clampSeconds = Math.max(0, phase.clampSeconds - dt)
          if (phase.clampSeconds === 0) phase.holdSeconds = 0
        } else if ((phase.holdSeconds += dt) >= c.clampAfter) phase.clampSeconds = c.clampSeconds
      } else {
        phase.holdSeconds = 0
        phase.releaseSeconds += dt
        if (phase.releaseSeconds >= c.releaseSeconds) phase.clampSeconds = 0
      }
    }
    const clamped = phase.clampSeconds > 0
    const struggle = phase.run !== 0 ? 1 : 0
    const steer = input.steer ?? 0
    // 往鱼冲的反方向拉是顶住；顺着拉是帮倒忙；不拉就是原来的手感。
    phase.countering = struggle === 1 && steer === -phase.run
    const wrongWay = struggle === 1 && steer === phase.run
    // 开冲、掉头后的反应宽限里，往哪拉都按顶住算（只有带宽限的性格才有）。
    const pull =
      (phase.countering || phase.grace > 0
        ? T.counterTensionScale
        : wrongWay
          ? T.wrongWayTensionScale
          : 1) *
      (phase.assist ? T.assistTensionScale : 1) *
      b.riseScale
    const penalty = phase.countering ? T.counterReelPenalty : T.struggleReelPenalty
    if (input.action) {
      if (!clamped) phase.progress += T.reelRate * (1 - penalty * struggle) * dt
      if (struggle && !clamped) phase.tension += T.struggleTensionRise * strength * pull * dt
      // 鱼不冲：张力回到「绷着但安全」那一档（从高处也会慢慢落回来）。
      else phase.tension += (T.tensionHold - phase.tension) * (1 - Math.exp(-T.tensionSettle * dt))
    } else {
      phase.tension -= T.tensionFall * dt
      if (!phase.countering) phase.progress -= T.slackLoss * strength * struggle * dt
    }
    phase.progress = Math.max(0, Math.min(1, phase.progress))
    phase.tension = Math.max(0, phase.tension)
    const reel = this.log?.reel
    if (reel) {
      reel.seconds += dt
      reel.progress = phase.progress
      reel.maxTension = Math.max(reel.maxTension, Math.min(1, phase.tension))
      if (struggle) {
        reel.struggleSec += dt
        if (phase.countering) reel.counteredSec += dt
        if (wrongWay) reel.wrongWaySec += dt
      }
    }
    if (phase.tension >= 1) {
      const { look, rarity } = phase.species
      this.finish(phase.spot, phase.landing, 'snapped', null, {
        look,
        rarity,
        nearMiss: phase.progress >= T.nearMissProgress,
      })
      return
    }
    if (phase.progress >= 1) {
      const oddity = phase.species.oddity === true
      // 怪东西不占钓点的鱼，也不算图鉴里的鱼。
      if (!oddity) {
        phase.spot.fishLeft -= 1
        this.collected.add(phase.species.id)
      }
      const note = phase.species.id === 'drift-bottle' ? this.openBottle() : undefined
      const [min, max] = phase.species.sizeCm
      // 大个头少见：尺寸偏向下限。
      const sizeCm = Math.round((min + (max - min) * this.random() ** 1.6) * 2) / 2
      this.finish(phase.spot, phase.landing, 'caught', {
        ...(oddity ? { collection: 'oddities' as const } : {}),
        ...(note ? { note } : {}),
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
    escaped?: FishingEscape,
  ) {
    if (outcome === 'caught') this.failStreak = 0
    else if (outcome === 'snapped' || outcome === 'missed') this.failStreak += 1
    this.endCast(outcome, fish?.sizeCm ?? null)
    this.phase = {
      kind: 'result',
      spot,
      landing,
      outcome,
      fish,
      elapsed: 0,
      ...(escaped ? { escaped } : {}),
    }
  }

  /** 一竿结束：把累积的数字收成一条挥杆日志。没抛出去（力度条阶段取消）就没有日志。 */
  private endCast(outcome: FishingCastRecord['outcome'], sizeCm: number | null = null): void {
    const log = this.log
    if (!log) return
    this.log = null
    const reel = log.reel
    this.records.push({
      revision: FISHING_LOG_REVISION,
      castAt: log.castAt,
      outcome,
      zone: log.zone,
      speciesId: log.species?.id ?? null,
      sizeClass: log.species ? sizeClassOf(log.species) : null,
      sizeCm,
      unseen: log.unseen,
      castPower: log.castPower,
      perfectCast: log.perfectCast,
      strike: log.strike,
      waitSec: log.waitSec,
      reelSec: reel ? reel.seconds : null,
      progressEnd: reel ? reel.progress : null,
      maxTension: reel ? reel.maxTension : null,
      struggles: reel ? reel.struggles : null,
      counteredRatio: reel && reel.struggleSec > 0 ? reel.counteredSec / reel.struggleSec : null,
      wrongWaySec: reel ? reel.wrongWaySec : null,
      assist: log.assist,
      frenzy: log.frenzy,
      behavior: log.species?.behavior ?? null,
      night: log.night,
      rain: log.rain,
      input: log.input,
    })
    // 只留最近的；`Game` 每帧取走，正常不会堆积。
    if (this.records.length > 50) this.records.splice(0, this.records.length - 50)
  }

  /** 捞到一个漂流瓶：多揭开一件宝物，返回瓶里纸条写的那件的线索。 */
  private openBottle(): string {
    this.bottles += 1
    const unfound = TREASURES.filter((treasure) => !this.foundTreasures.has(treasure.id))
    if (!unfound.length) return LAST_BOTTLE_NOTE
    const found = TREASURES.length - unfound.length
    // 找到的比捞到的瓶子还多（两台设备合并过）时，就指向第一件还没找到的。
    return unfound[Math.max(1, Math.min(unfound.length, this.bottles - found)) - 1]!.clue
  }

  /** 此刻在第几下假咬里走到哪了（0～1）；不在假咬中为 null。 */
  private nibbleProgress(phase: Extract<Phase, { kind: 'waiting' }>): number | null {
    for (const at of phase.nibbles) {
      const t = (phase.elapsed - at) / phase.nibbleSeconds
      if (t >= 0 && t < 1) return t
    }
    return null
  }

  private struggleGap(): number {
    return this.between(T.struggleGap)
  }

  private between([min, max]: readonly [number, number]): number {
    return min + (max - min) * this.random()
  }
}

/** 一竿正在累积的挥杆日志（`FishingCastRecord` 的半成品）。 */
interface CastLog {
  castAt: string
  zone: string
  castPower: number
  perfectCast: boolean
  input: FishingInputDevice
  night: boolean
  rain: boolean
  assist: boolean
  frenzy: boolean
  waitSec: number
  species: FishSpecies | null
  unseen: boolean | null
  strike: 'perfect' | 'normal' | null
  reel: {
    seconds: number
    progress: number
    maxTension: number
    struggles: number
    struggleSec: number
    counteredSec: number
    wrongWaySec: number
  } | null
}
