import { CATCH_PRESENTATION } from '../../shared/boatFishing'
import type {
  BoatFishing,
  BoxReveal,
  BoxStage,
  FreighterHorn,
  LaunchStatus,
  FishingCastRecord,
  FishingCatch,
  FishingChart,
  FishingGuide,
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
  DISCOVERIES,
  GROUNDS,
  KEEPSAKES,
  LAST_BOTTLE_NOTE,
  ODDITIES,
  groundUnlocked,
  groundVisitId,
  pickFreighterSpecies,
  pickSpecies,
  shinyLook,
  FISH_SPECIES,
  sizeClassOf,
  speciesActive,
  type FishBehavior,
  type GroundId,
  type FishingZone,
  type FishSizeClass,
  type FishSpecies,
  type NibbleKind,
  type FishingConditions,
} from './fishingRules'
import { FishingSpots, type FishingSpot, type FishingSpotCandidate } from './fishingSpots'
import type { TreasureSpot } from './fishingTreasures'
import type { GroundSite } from './fishingGrounds'
import { BLIND_BOX_TUNING as B, drawBox, drawCapsule, type BoxLuck } from '../blindBox/blindBoxRules'
import type { FloatingBox, Freighter } from '../blindBox/freighter'
import { TOY_BOOK, boxReveal } from '../blindBox/toyBook'
import { AIRDROP_LABEL, CAPSULE_LABEL, LAUNCH_LABEL, BOX_LABEL, FREIGHTER_NAME, FREIGHTER_SPOT_LABEL } from '../blindBox/toyNames'
import type { CargoState } from '../blindBox/freighter'
import type { RigHelicopter } from '../rigHeli/heliFlight'
import { LAUNCH_UNLOCK_TOYS } from '../launchPad/launchSite'
import { LAUNCH_TUNING, type LaunchPad } from '../launchPad/launchSequence'
import { BOX_TOYS } from '../blindBox/toyCatalog'

/** 本机存档里的盲盒状态（不进游戏存档、不上云）。 */
export interface BlindBoxSave {
  version: 1
  freighter: CargoState & { distance: number }
  emptyStreak: number
  cooldown: number
}

const FISH_IDS = new Set(FISH_SPECIES.map((species) => species.id))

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

/**
 * 挑一件小收藏（内容扩充 3，`roll` ∈ [0,1)）：这片水域的权重，加上钓场独有的那几件（只在那个
 * 钓场才有）；只在夜里才有的，白天不出。每片水域都至少有一件（海玻璃哪里都有）。
 */
export function pickKeepsake(
  zone: FishingZone,
  roll: number,
  conditions: FishingConditions,
  ground?: GroundId,
): FishSpecies {
  const weight = (item: FishSpecies) =>
    speciesActive(item, conditions)
      ? item.zones[zone] + (ground ? (item.grounds?.[ground] ?? 0) : 0)
      : 0
  const total = KEEPSAKES.reduce((sum, item) => sum + weight(item), 0)
  let left = roll * total
  for (const item of KEEPSAKES) if (weight(item) > 0 && (left -= weight(item)) < 0) return item
  return KEEPSAKES.find((item) => weight(item) > 0) ?? KEEPSAKES[0]!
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
  /**
   * 开箱（规划 1.15.0 B2、§12.4）：先收线（只有正在等鱼时）→ 甩杆钩箱 → 收杆拉到船边 → 抖、
   * 弹盖、光柱、玩具飘出 → 卡片。拉到船边那一刻（`pull` 结束）箱子才算开了：水里少一只、
   * 结果定下、记进图鉴、冷却开始；之前取消，箱子回到水里。
   */
  | {
      kind: 'box'
      stage: BoxStage
      elapsed: number
      box: FloatingBox
      /** 靠泊点（小艇右舷外，拖箱时每帧跟着小艇走）。 */
      side: { x: number; z: number }
      /** 正在等鱼时进来的：浮标落点（先把鱼线从这里收回来）。 */
      landing: { x: number; z: number } | null
      reveal: BoxReveal | null
      /** 开始收绳时箱子离靠泊点多远（收绳按它定速度，保证至少 `pullMinSeconds`）。 */
      pullFrom: number
    }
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
  setCollectedToys(ids: Iterable<string>): void {
    for (const id of ids) this.ownedToys.add(id)
  }
  /** 真咬钩之后连续失败了几竿（断线、慢了一步）；钓到一条清零。只在内存里，刷新即清。 */
  private failStreak = 0
  /** 这一竿正在累积的挥杆日志；饵抛出去时开始，一竿结束时收进 `records`。 */
  private log: CastLog | null = null
  private readonly records: FishingCastRecord[] = []
  /** 布景岛边的宝物点（世界设置）；捞到几个漂流瓶就揭开几个还没找到的。 */
  treasureSpots: readonly TreasureSpot[] = []
  /** 钓场的位置（世界设置，规划 1.14.0）。 */
  groundSites: readonly GroundSite[] = []
  /** 各座岛的位置和大小（世界设置）：漂流瓶里的小地图用。 */
  mapIslands: readonly { x: number; z: number; r: number }[] = []
  private bottles = 0
  private readonly foundTreasures = new Set<string>()
  private readonly discoveries: string[] = []
  readonly catalog = { ...FISH_CATALOG, toys: TOY_BOOK }
  /**
   * 漂流的货轮（规划 1.15.0 F1，世界设置）：图鉴集齐 `unlockFish` 种鱼后出现。没有就不开箱。
   * `freighterWater` 判断跟船钓点那一圈是不是开阔水面（放不下的那一刻钓点不出）。
   */
  freighter: Freighter | null = null
  freighterWater: (x: number, z: number) => boolean = () => true
  /** 钻井平台上的直升机（规划 1.16.0）：平台开放后定期起降，每隔一趟空投一只补给箱。 */
  rigHeli: RigHelicopter | null = null
  /** 海上发射台（规划 1.16.0 R2）：货轮盲盒玩具收集够了才开放，定期发射，放下回收舱。 */
  launchPad: LaunchPad | null = null
  /** 跟船钓点：跟着货轮走；钓空了 `freighterSpotRespawn` 秒后补上。 */
  private readonly freighterSpots: { spot: FishingSpot; respawn: number; shown: boolean }[] = []
  /** 已有的玩具和彩蛋（图鉴 + 这一局开到的）：没拿过的更容易开到。 */
  private readonly ownedToys = new Set<string>()
  private readonly luck: BoxLuck = { emptyStreak: 0 }
  private readonly openings: BoxReveal[] = []
  private readonly horns: FreighterHorn[] = []
  /** 开完一只之后的全局冷却还剩几秒。 */
  private boxCooldown = 0
  /** 汽笛之后目标条指向货轮到这个时刻（`elapsedSeconds`）。 */
  private freighterGuideUntil = 0
  /** 抓钩够得着、能捞的箱子（不管冷却）；没有为 null。 */
  private nearBox: FloatingBox | null = null
  /** 圈里有箱子，但开得太快。 */
  private tooFast = false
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
      this.phase.kind === 'box' ||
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
    const busy =
      phase.kind === 'idle' || phase.kind === 'found' || phase.kind === 'box' ? null : phase.spot
    this.spots.update(dt, this.engaged ? busy : null)
    this.spots.setGrounds(
      new Set(this.openGrounds.map((ground) => ground.id)),
      this.engaged ? busy : null,
    )
    this.updateFreighter(dt, pose, busy)
    this.updateHeli(dt, pose)
    this.updateLaunch(dt)
    const settled = Math.abs(pose.speed) < T.readySpeed
    this.readySpot = settled ? this.nearestSpot(pose.x, pose.z) : null
    // 捞箱子（第二轮）：抓钩够得着的大圈里最近的一只；不要求停稳，只要别开太快。
    const ringBox = this.boxNear(pose.x, pose.z)
    const slowEnough = Math.abs(pose.speed) <= B.hookMaxSpeed
    this.nearBox = slowEnough ? ringBox : null
    this.tooFast = !slowEnough && ringBox !== null
    const openNow = this.nearBox !== null && this.boxCooldown <= 0
    // 空格 / 手柄 Y 只捞箱子；F / 手柄 A 停在钓点里是抛竿，不在钓点里才捞箱子。
    const wantsBox =
      openNow && Boolean(input.openPressed || (input.actionPressed && !this.readySpot))
    // 停到漂流瓶指的地方：找到宝物。正在钓、正在看钓获展示时不打断。
    if (settled && (phase.kind === 'idle' || (phase.kind === 'result' && !this.engaged))) {
      const treasure = this.revealedTreasures.find(
        (spot) => Math.hypot(spot.x - pose.x, spot.z - pose.z) < T.treasureRadius,
      )
      const arrived = treasure ?? this.arrivedGround(pose)
      if (arrived) {
        this.foundTreasures.add(arrived.treasure.id)
        this.discoveries.push(arrived.treasure.id)
        this.phase = { kind: 'found', treasure: arrived, elapsed: 0 }
        return
      }
    }

    switch (phase.kind) {
      case 'idle':
        if (wantsBox) this.startBox(pose, null)
        else if (input.actionPressed && this.readySpot)
          this.phase = { kind: 'casting', spot: this.readySpot, elapsed: 0 }
        return
      case 'casting':
        if (input.cancelPressed) {
          this.phase = { kind: 'idle' }
          return
        }
        // 力度条阶段鱼线还没抛出去：直接改去开箱。
        if (openNow && input.openPressed) {
          this.startBox(pose, null)
          return
        }
        phase.elapsed += dt
        if (input.actionPressed)
          this.cast(phase.spot, this.power(phase.elapsed), input.device ?? 'keyboard')
        return
      case 'waiting':
        // 等鱼时 F 是提竿；按「开箱」先把鱼线收回来（这一竿记作取消），再开箱。
        if (openNow && input.openPressed) {
          this.endCast('cancelled')
          this.startBox(pose, phase.landing)
          return
        }
        this.updateWaiting(phase, dt, input)
        return
      case 'box':
        this.updateBox(phase, dt, pose, input)
        return
      case 'reeling':
        this.updateReeling(phase, dt, input)
        return
      case 'found':
        phase.elapsed += dt
        if (!settled || phase.elapsed > T.foundSeconds) this.phase = { kind: 'idle' }
        else if (wantsBox) this.startBox(pose, null)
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
        else if (wantsBox) this.startBox(pose, null)
        else if (input.actionPressed && this.readySpot)
          this.phase = { kind: 'casting', spot: this.readySpot, elapsed: 0 }
        return
    }
  }

  /** 货轮盲盒里开到的玩具件数（航天系列不算）。 */
  get boxToysOwned(): number {
    let owned = 0
    for (const toy of BOX_TOYS) if (this.ownedToys.has(toy.id)) owned += 1
    return owned
  }

  /** 发射台是钻井平台的一块甲板：平台没开放（没拿全海图）时火箭也不能发射。世界里设成 true。 */
  launchNeedsOpenRig = false

  /** 发射台：收集够了才开放；汽笛响、点火时各鸣一声；起飞后放下回收舱（带伞，落在下游海面）。 */
  private updateLaunch(dt: number): void {
    const pad = this.launchPad
    const freighter = this.freighter
    if (!pad || !freighter) return
    const events = pad.update(dt, {
      unlocked:
        this.boxToysOwned >= LAUNCH_UNLOCK_TOYS &&
        (!this.launchNeedsOpenRig || this.openGrounds.some((ground) => ground.id === 'rig')),
      water: freighter.water,
    })
    for (const event of events) {
      if (event.type === 'warn') this.horns.push('launch-warn')
      else if (event.type === 'tick')
        // 整十秒（T-10）报时、T-9…T-4 普通的嘀、最后三秒更高更急。
        this.horns.push(event.left % 10 === 0 ? 'launch-mark' : event.left <= 3 ? 'launch-tick-final' : 'launch-tick')
      else if (event.type === 'rumble') this.horns.push('launch-rumble')
      else if (event.type === 'ignite') this.horns.push('launch-ignite')
      else if (event.type === 'liftoff') this.horns.push('launch-liftoff')
      else if (event.type === 'capsule')
        freighter.cargo.airdrop(event.from, event.land, { capsule: true, seconds: LAUNCH_TUNING.capsuleSeconds })
    }
  }

  /** 直升机：平台开放才飞；放下的包裹交给货轮那套浮箱（带伞下降、落水后可捞）。 */
  private updateHeli(dt: number, pose: BoatPose): void {
    const heli = this.rigHeli
    const freighter = this.freighter
    if (!heli || !freighter) return
    const events = heli.update(dt, {
      open: this.openGrounds.some((ground) => ground.id === 'rig'),
      boat: pose,
      crateAfloat: freighter.cargo.airdropAfloat,
      water: freighter.water,
    })
    for (const event of events) freighter.cargo.airdrop(event.from, event.land)
  }

  /**
   * 货轮：图鉴集齐 `unlockFish` 种鱼后第一次出现；小艇在附近钓鱼或开箱时暂停漂移；
   * 跟船钓点跟着它走。`busy` 是正在钓的钓点。
   */
  private updateFreighter(dt: number, pose: BoatPose, busy: FishingSpot | null): void {
    this.boxCooldown = Math.max(0, this.boxCooldown - dt)
    const freighter = this.freighter
    if (!freighter) return
    if (freighter.cargo.phase === 'hidden') {
      let fish = 0
      for (const id of this.collected) if (FISH_IDS.has(id)) fish++
      if (fish >= B.unlockFish) freighter.appear(pose)
    }
    const kind = this.phase.kind
    const near = Math.hypot(freighter.pose.x - pose.x, freighter.pose.z - pose.z) < B.pauseRadius
    // 只有在船边钓鱼才让货轮停（第二轮：箱子和船分开了，捞箱子不让船停）。
    const hold = near && (kind === 'casting' || kind === 'waiting' || kind === 'reeling')
    freighter.update(dt, pose, hold)
    for (const horn of freighter.cargo.takeHorns()) {
      this.horns.push(horn)
      if (horn === 'arrive') this.freighterGuideUntil = this.elapsedSeconds + B.guideSeconds
    }
    if (
      Math.hypot(freighter.pose.x - pose.x, freighter.pose.z - pose.z) < B.guideReachedDistance
    )
      this.freighterGuideUntil = 0
    // 跟船钓点。
    while (this.freighterSpots.length < B.freighterSpots)
      this.freighterSpots.push({
        spot: {
          id: -1 - this.freighterSpots.length,
          x: 0,
          z: 0,
          zone: 'open',
          fishLeft: B.freighterSpotFish,
          age: 0,
          kind: 'normal',
          freighter: true,
        },
        respawn: 0,
        shown: false,
      })
    const present = freighter.cargo.phase === 'present'
    this.freighterSpots.forEach((entry, i) => {
      const { spot } = entry
      spot.age += dt
      if (spot.fishLeft <= 0 && spot !== busy) {
        entry.respawn = B.freighterSpotRespawn
        spot.fishLeft = B.freighterSpotFish
        spot.age = 0
      }
      entry.respawn = Math.max(0, entry.respawn - dt)
      // 正在钓的那个钓点不挪（货轮这时也停着）。
      if (spot !== busy) {
        const at = freighter.spotPosition(i)
        spot.x = at.x
        spot.z = at.z
      }
      const radius = T.spotRadius
      entry.shown =
        present &&
        entry.respawn <= 0 &&
        [
          [0, 0],
          [radius, 0],
          [-radius, 0],
          [0, radius],
          [0, -radius],
        ].every(([dx, dz]) => this.freighterWater(spot.x + dx!, spot.z + dz!))
    })
  }

  /** 此刻看得见的跟船钓点。 */
  get freighterSpotsShown(): FishingSpot[] {
    return this.freighterSpots.filter((entry) => entry.shown).map((entry) => entry.spot)
  }

  /** 画面上要画的钓点：普通的、钓场的，加上跟船的。 */
  get visibleSpots(): FishingSpot[] {
    return [...this.spots.active, ...this.freighterSpotsShown]
  }

  /** 离小艇最近、近到可以抛竿的钓点（含跟船钓点）。 */
  private nearestSpot(x: number, z: number): FishingSpot | null {
    let best = this.spots.nearest(x, z)
    let bestDistance = best ? Math.hypot(best.x - x, best.z - z) : T.readyDistance
    for (const spot of this.freighterSpotsShown) {
      const distance = Math.hypot(spot.x - x, spot.z - z)
      if (distance < bestDistance) {
        best = spot
        bestDistance = distance
      }
    }
    return best
  }

  /** 抓钩够得着（`hookReach`）、没被钩住的最近一只箱子。 */
  private boxNear(x: number, z: number): FloatingBox | null {
    const freighter = this.freighter
    if (!freighter) return null
    let best: FloatingBox | null = null,
      bestDistance: number = B.hookReach
    for (const box of freighter.cargo.available) {
      const distance = Math.hypot(box.x - x, box.z - z)
      if (distance < bestDistance) {
        best = box
        bestDistance = distance
      }
    }
    return best
  }

  /** 圈里能捞的那只（画面上高亮：水面一圈光、头顶一个小箭头）；没有为 null。 */
  get highlightedBox(): FloatingBox | null {
    return this.phase.kind === 'box' ? null : this.nearBox
  }

  /** 小艇右舷外的靠泊点：箱子拖到这里吸住（跟着小艇走）。 */
  private dockPoint(pose: BoatPose): { x: number; z: number } {
    return {
      x: pose.x + Math.cos(pose.heading) * B.dockOffset,
      z: pose.z - Math.sin(pose.heading) * B.dockOffset,
    }
  }

  /** 开始捞箱：钩住这只箱子（别处不能再捞它）。正在钓鱼的先收线。 */
  private startBox(pose: BoatPose, landing: { x: number; z: number } | null): void {
    const box = this.nearBox
    const freighter = this.freighter
    if (!box || !freighter || !freighter.cargo.hook(box.id)) return
    this.phase = {
      kind: 'box',
      stage: landing ? 'retract' : 'stow',
      elapsed: 0,
      box,
      side: this.dockPoint(pose),
      landing,
      reveal: null,
      pullFrom: 0,
    }
  }

  private updateBox(
    phase: Extract<Phase, { kind: 'box' }>,
    dt: number,
    pose: BoatPose,
    input: FishingInput,
  ): void {
    const stages = B.stages
    phase.elapsed += dt
    const next = (stage: BoxStage) => {
      phase.stage = stage
      phase.elapsed = 0
    }
    if (!phase.reveal) {
      // 捞箱途中：按 Q、箱子被拉得太远（绳子断了）、箱子没了，就取消，箱子回到水里。
      const far = Math.hypot(phase.box.x - pose.x, phase.box.z - pose.z) > B.hookBreakDistance
      const gone = !this.freighter?.cargo.boxes.includes(phase.box)
      if (input.cancelPressed || far || gone) {
        this.freighter?.cargo.release(phase.box.id)
        this.phase = { kind: 'idle' }
        return
      }
    }
    // 中央仪式：按一下就快进到卡片；卡片上再按一下「收下」。
    const pressed = input.actionPressed || Boolean(input.openPressed) || input.cancelPressed
    switch (phase.stage) {
      case 'retract':
        if (phase.elapsed >= stages.retract) next('stow')
        return
      case 'stow':
        if (phase.elapsed >= stages.stow) next('hook')
        return
      case 'hook':
        if (phase.elapsed >= stages.hook) {
          phase.pullFrom = Math.hypot(phase.side.x - phase.box.x, phase.side.z - phase.box.z)
          next('pull')
        }
        return
      case 'pull': {
        // 收绳：箱子沿水面朝靠泊点拖过来，靠泊点每帧跟着小艇走。
        phase.side = this.dockPoint(pose)
        const dx = phase.side.x - phase.box.x,
          dz = phase.side.z - phase.box.z
        const distance = Math.hypot(dx, dz)
        const step = this.pullSpeed(phase) * dt
        if (distance <= step + 0.05) {
          phase.box.x = phase.side.x
          phase.box.z = phase.side.z
          this.openBox(phase)
          next('spin')
        } else {
          phase.box.x += (dx / distance) * step
          phase.box.z += (dz / distance) * step
        }
        return
      }
      case 'spin':
        if (pressed) next('card')
        else if (phase.elapsed >= stages.spin) next('burst')
        return
      case 'burst':
        if (pressed) next('card')
        else if (phase.elapsed >= stages.burst) next('reveal')
        return
      case 'reveal':
        if (pressed) next('card')
        else if (phase.elapsed >= stages.reveal) next('card')
        return
      case 'card':
        // 「收下」：回到航行（钓手早已换回鱼竿）。等太久也自己收起，免得卡住。
        if (pressed || phase.elapsed > stages.card) this.phase = { kind: 'idle' }
        return
    }
  }

  /** 收绳的速度：最快 `pullSpeed`，离得近就放慢，至少拉 `pullMinSeconds` 秒。 */
  private pullSpeed(phase: Extract<Phase, { kind: 'box' }>): number {
    return Math.min(B.pullSpeed, Math.max(2, phase.pullFrom / B.pullMinSeconds))
  }

  /** 箱子靠泊了：水里少一只，抽结果、记进图鉴、开始冷却。 */
  private openBox(phase: Extract<Phase, { kind: 'box' }>): void {
    this.freighter?.cargo.consume(phase.box.id)
    const draw = phase.box.capsule
      ? drawCapsule(this.random, this.ownedToys, B)
      : drawBox(this.random, this.luck, this.ownedToys, B, phase.box.airdrop === true)
    const reveal = boxReveal(draw)
    this.ownedToys.add(reveal.id)
    phase.reveal = reveal
    this.openings.push(reveal)
    this.boxCooldown = B.openCooldown
  }

  /** 本机存档：货轮状态、保底、冷却（规划 1.15.0 第二轮）。 */
  saveBlindBox(): BlindBoxSave | null {
    if (!this.freighter || this.freighter.cargo.phase === 'hidden') return null
    return {
      version: 1,
      freighter: this.freighter.exportState(),
      emptyStreak: this.luck.emptyStreak,
      cooldown: this.boxCooldown,
    }
  }

  restoreBlindBox(state: unknown): void {
    const save = state as Partial<BlindBoxSave> | null
    if (!save || save.version !== 1 || !save.freighter || !this.freighter) return
    if (this.freighter.cargo.phase !== 'hidden') return
    try {
      this.freighter.importState(save.freighter)
      this.luck.emptyStreak = Math.max(0, Math.round(save.emptyStreak ?? 0))
      this.boxCooldown = Math.max(0, save.cooldown ?? 0)
    } catch {
      // 读到坏数据就当全新的。
    }
  }

  takeBoxOpenings(): BoxReveal[] {
    return this.openings.splice(0)
  }

  takeHorns(): FreighterHorn[] {
    return this.horns.splice(0)
  }

  /**
   * 海上发射台的只读状态（目标卡片的火箭倒计时用）：没有发射台或还没开放为 null。
   * 待命 / 装填都算「等发射」（`waiting`），`seconds` 是距离离座（T-0）的秒数（含小数）；
   * 点火（T-3 → T-0）和升空没有秒数。更细的状态（T-几、装填）见 `launchPad.status`。
   */
  launchStatus(): LaunchStatus | null {
    const status = this.launchPad?.status
    if (!status || !status.unlocked) return null
    const phase = status.phase === 'idle' || status.phase === 'reload' ? 'waiting' : status.phase
    return { phase, seconds: phase === 'waiting' || phase === 'countdown' ? status.secondsToLaunch : null }
  }

  /** 开箱的画面要的东西（`freighterVisuals.ts` / `fishingVisuals.ts`）；不在开箱时为 null。 */
  get boxScene(): {
    stage: BoxStage
    elapsed: number
    box: FloatingBox
    side: { x: number; z: number }
    landing: { x: number; z: number } | null
    reveal: BoxReveal | null
  } | null {
    const phase = this.phase
    return phase.kind === 'box' ? phase : null
  }

  snapshot(): FishingSnapshot | null {
    const phase = this.phase
    switch (phase.kind) {
      case 'idle':
        if ((this.nearBox || this.tooFast) && this.freighter)
          return {
            phase: 'box-ready',
            cooldown: Math.ceil(this.boxCooldown),
            ...(this.tooFast ? { tooFast: true } : {}),
            boxes: this.freighter.cargo.available.length,
            deck: this.freighter.cargo.deck,
            ...(this.readySpot ? { spotLabel: this.spotLabel(this.readySpot) } : {}),
            ...(this.readySpot?.kind === 'frenzy' ? { frenzy: true } : {}),
          }
        return this.readySpot
          ? {
              phase: 'ready',
              spotLabel: this.spotLabel(this.readySpot),
              ...(this.readySpot.kind === 'frenzy' ? { frenzy: true } : {}),
            }
          : null
      case 'box': {
        const stages = B.stages
        const duration =
          phase.stage === 'pull'
            ? Math.hypot(phase.side.x - phase.box.x, phase.side.z - phase.box.z) / this.pullSpeed(phase) +
              phase.elapsed
            : phase.stage === 'card'
              ? null
              : stages[phase.stage]
        return {
          phase: 'box',
          stage: phase.stage,
          elapsed: phase.elapsed,
          duration,
          reveal: phase.reveal,
        }
      }
      case 'found': {
        const { treasure } = phase.treasure
        return {
          phase: 'found',
          treasureId: treasure.id,
          name: treasure.name,
          emoji: treasure.emoji,
          text: treasure.found,
          kind: treasure.id.startsWith('ground-')
            ? ('ground' as const)
            : treasure.ground
              ? ('chart' as const)
              : ('treasure' as const),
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
          ...(this.boxReady ? { boxReady: true } : {}),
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
          ...(this.boxReady ? { boxReady: true } : {}),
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
          // 结果卡片上的大按钮是 F：在钓点里 F 是「再钓一次」，不在钓点里才是「捞箱子」。
          ...(this.boxReady && !this.engaged && !this.readySpot ? { boxReady: true } : {}),
        }
    }
  }

  /** 旁边有箱子、而且不在冷却：现在就能开。 */
  private get boxReady(): boolean {
    return this.nearBox !== null && this.boxCooldown <= 0
  }

  private spotLabel(spot: FishingSpot): string {
    return spot.freighter ? FREIGHTER_SPOT_LABEL : ZONE_LABELS[spot.zone]
  }

  cancel(): void {
    if (this.phase.kind === 'waiting' || this.phase.kind === 'reeling') this.endCast('cancelled')
    // 钩着还没拉到船边的箱子放回水里；已经开了的（结果记过了）就只是收起画面。
    if (this.phase.kind === 'box' && !this.phase.reveal) this.freighter?.cargo.release(this.phase.box.id)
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

  /** 找齐了碎片的钓场（不管此刻开不开）。 */
  get unlockedGrounds() {
    return GROUNDS.filter((ground) => groundUnlocked(ground.id, this.foundTreasures))
  }

  /** 此刻开着的钓场：找齐了碎片，并且到了开放的时段（发光湾要天黑）。 */
  get openGrounds() {
    return this.unlockedGrounds.filter((ground) => !ground.night || this.conditions.night)
  }

  /** 开着、还没去过的钓场的位置：第一次开船到那里，弹出到达的卡片。 */
  get pendingGrounds(): GroundSite[] {
    const open = new Set(this.openGrounds.map((ground) => ground.id))
    return this.groundSites.filter(
      (site) => open.has(site.ground.id) && !this.foundTreasures.has(groundVisitId(site.ground.id)),
    )
  }

  private arrivedGround(pose: BoatPose): TreasureSpot | null {
    const site = this.pendingGrounds.find(
      (candidate) =>
        Math.hypot(candidate.x - pose.x, candidate.z - pose.z) < candidate.ground.radius * 0.7,
    )
    if (!site) return null
    const { ground } = site
    return {
      treasure: {
        id: groundVisitId(ground.id),
        name: ground.name,
        emoji: ground.emoji,
        island: 'palm-crown',
        bearing: 0,
        clue: '',
        found: ground.arrival,
      },
      x: site.x,
      z: site.z,
    }
  }

  /** 现在该去哪儿：先是开着、还没去过的钓场，然后是下一件揭开的东西。一次只给一个。 */
  guideTarget(): FishingGuide | null {
    const site = this.pendingGrounds[0]
    if (site)
      return {
        id: groundVisitId(site.ground.id),
        kind: 'ground',
        label: site.ground.name,
        emoji: site.ground.emoji,
        x: site.x,
        z: site.z,
      }
    // 空投箱落了水还没捞走：目标条指向它（离得远才指，开到跟前就不再指）。
    const crate = this.freighter?.cargo.available.find((box) => box.airdrop)
    if (crate && Math.hypot(crate.x - this.pose.x, crate.z - this.pose.z) > B.guideReachedDistance)
      return { id: `airdrop-${crate.id}`, kind: 'freighter', label: crate.capsule ? CAPSULE_LABEL : AIRDROP_LABEL, emoji: '🪂', x: crate.x, z: crate.z }
    // 发射倒计时 / 升空 / 回收舱落水：目标条指向发射台或回收舱。
    const launch = this.launchPad
    if (launch?.visible && launch.phase !== 'idle' && launch.phase !== 'reload')
      return { id: 'launch', kind: 'ground', label: LAUNCH_LABEL, emoji: '🚀', x: launch.site.x, z: launch.site.z }
    const freighter = this.freighter
    if (freighter?.visible && this.elapsedSeconds < this.freighterGuideUntil)
      return {
        id: 'freighter',
        kind: 'freighter',
        label: FREIGHTER_NAME,
        emoji: '🚢',
        x: freighter.pose.x,
        z: freighter.pose.z,
      }
    // 货轮不在场、水里还剩箱子：指向最近的一只（追回被留下的箱子）。
    if (freighter && !freighter.visible && freighter.cargo.available.length) {
      const box = [...freighter.cargo.available].sort(
        (a, b) =>
          Math.hypot(a.x - this.pose.x, a.z - this.pose.z) -
          Math.hypot(b.x - this.pose.x, b.z - this.pose.z),
      )[0]!
      return { id: `box-${box.id}`, kind: 'freighter', label: BOX_LABEL, emoji: '📦', x: box.x, z: box.z }
    }
    const next = this.revealedTreasures[0]
    if (!next) return null
    return {
      id: next.treasure.id,
      kind: next.treasure.ground ? 'chart' : 'treasure',
      label: next.treasure.name,
      emoji: next.treasure.emoji,
      x: next.x,
      z: next.z,
    }
  }

  /** 漂流瓶里的小地图：岛按此刻的画面方向摆。 */
  private chartTo(target: { x: number; z: number }, emoji: string): FishingChart | undefined {
    if (!this.mapIslands.length) return undefined
    const { rightX, rightZ } = this.view
    // 画面右是 (rightX, rightZ)，画面上是 (-rightZ, rightX)；SVG 的 y 朝下。
    const project = (x: number, z: number) => ({ x: x * rightX + z * rightZ, y: x * rightZ - z * rightX })
    return {
      islands: this.mapIslands.map((island) => ({ ...project(island.x, island.z), r: island.r })),
      target: project(target.x, target.z),
      boat: project(this.pose.x, this.pose.z),
      emoji,
    }
  }

  /** 正在钓的钓点（给画面高亮用）。 */
  get activeSpot(): FishingSpot | null {
    if (this.phase.kind === 'box') return null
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
    // 紧接着一小段给小收藏（内容扩充 3），不多抽随机数。怪东西那一段不变，漂流瓶的节奏不变。
    const roll = this.random()
    const nonFish = T.oddityChance + T.keepsakeChance
    const species =
      roll < T.oddityChance
        ? pickOddity(
            spot.zone,
            roll / T.oddityChance,
            DISCOVERIES.some((item) => !this.foundTreasures.has(item.id)),
          )
        : roll < nonFish
          ? pickKeepsake(
              spot.zone,
              (roll - T.oddityChance) / T.keepsakeChance,
              this.conditions,
              spot.ground,
            )
          : spot.freighter
            ? pickFreighterSpecies(
                perfect,
                (roll - nonFish) / (1 - nonFish),
                this.conditions,
                this.collected,
              )
            : pickSpecies(
                spot.zone,
                perfect,
                (roll - nonFish) / (1 - nonFish),
                this.conditions,
                this.collected,
                spot.ground,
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
      zone: spot.freighter ? 'freighter' : (spot.ground ?? spot.zone),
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
      const bottle = phase.species.id === 'drift-bottle' ? this.openBottle() : undefined
      const [min, max] = phase.species.sizeCm
      // 大个头少见：尺寸偏向下限。
      const sizeCm = Math.round((min + (max - min) * this.random() ** 1.6) * 2) / 2
      // 异色版（内容扩充 1）：只有鱼有；怪东西、小收藏不抽，也就不多用随机数。
      const shiny = !oddity && this.random() < T.shinyChance
      const look = shiny ? shinyLook(phase.species.look) : phase.species.look
      this.finish(phase.spot, phase.landing, 'caught', {
        ...(oddity
          ? { collection: phase.species.keepsake ? ('keepsakes' as const) : ('oddities' as const) }
          : {}),
        ...(shiny ? { shiny: true } : {}),
        ...(bottle ? { note: bottle.note } : {}),
        ...(bottle?.chart ? { chart: bottle.chart } : {}),
        speciesId: phase.species.id,
        name: phase.species.name,
        rarity: phase.species.rarity,
        sizeCm,
        color: look.color,
        look,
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

  /** 捞到一个漂流瓶：多揭开一件东西，返回纸条和指向它的小地图。 */
  private openBottle(): { note: string; chart?: FishingChart } {
    this.bottles += 1
    const unfound = DISCOVERIES.filter((item) => !this.foundTreasures.has(item.id))
    if (!unfound.length) return { note: LAST_BOTTLE_NOTE }
    const found = DISCOVERIES.length - unfound.length
    // 找到的比捞到的瓶子还多（两台设备合并过）时，就指向第一件还没找到的。
    const item = unfound[Math.max(1, Math.min(unfound.length, this.bottles - found)) - 1]!
    const spot = this.treasureSpots.find((candidate) => candidate.treasure.id === item.id)
    const chart = spot ? this.chartTo(spot, item.emoji) : undefined
    return { note: item.clue, ...(chart ? { chart } : {}) }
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
