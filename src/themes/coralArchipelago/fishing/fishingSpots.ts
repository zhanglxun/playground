import { archipelagoHeight, shorePoint, type ArchipelagoLayout } from '../archipelagoGeometry'
import { archipelagoBerths, isArchipelagoNavigable } from '../archipelagoNavigation'
import { FISHING_TUNING, fishingZoneAt, type FishingZone, type GroundId } from './fishingRules'

/**
 * 钓点：候选位置从高度场推导（不手写坐标），同时活跃 `activeSpots` 个，
 * 钓空或放太久没人钓就换到别处。涟漪圈的样子在 `fishingVisuals.ts`。
 */

export interface FishingSpotCandidate {
  x: number
  z: number
  zone: FishingZone
  /** 在某个钓场里（规划 1.14.0）：钓场开放以后才会出现，鱼群按钓场抽。 */
  ground?: GroundId
}

export interface FishingSpot extends FishingSpotCandidate {
  id: number
  fishLeft: number
  age: number
  /** 鱼汛钓点（规划 1.13.0 T5）：鱼多、上钩快、`frenzyLifetime` 秒后散去。 */
  kind: 'normal' | 'frenzy'
  /** 跟船钓点（规划 1.15.0）：跟着货轮走，鱼按 `FREIGHTER_FISH` 抽，日志 zone 记 `freighter`。 */
  freighter?: true
}

/** 候选之间至少隔这么远；活跃钓点之间要隔得更开，免得两个圈挤在一起。 */
const CANDIDATE_SPACING = 9
const ACTIVE_SPACING = 24
/** 离泊位太近的不要：停靠的地方不该同时是钓点。 */
const BERTH_CLEARANCE = 9

/**
 * 沿每座岛的岸线往外按几档距离采样，落在浅滩、礁坪、断崖边、外海各处。
 * 整个钓点圈（加上小艇停的位置）都得在可航行水面上。
 */
export function fishingSpotCandidates(layout: ArchipelagoLayout): FishingSpotCandidate[] {
  const berths = archipelagoBerths(layout)
  const candidates: FishingSpotCandidate[] = []
  const radius = FISHING_TUNING.spotRadius
  for (const island of layout.islands)
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2 + island.rotation
      for (const offset of [5, 9, 14, 20, 28]) {
        const [x, z] = shorePoint(island, angle, offset)
        let open = true
        for (let k = 0; k < 8 && open; k++) {
          const a = (k * Math.PI) / 4
          if (!isArchipelagoNavigable(layout, x + Math.cos(a) * radius, z + Math.sin(a) * radius))
            open = false
        }
        if (!open || !isArchipelagoNavigable(layout, x, z)) continue
        if (berths.some((berth) => Math.hypot(berth.x - x, berth.z - z) < BERTH_CLEARANCE)) continue
        if (candidates.some((c) => Math.hypot(c.x - x, c.z - z) < CANDIDATE_SPACING)) continue
        candidates.push({ x, z, zone: fishingZoneAt(archipelagoHeight(layout, x, z)) })
      }
    }
  return candidates
}

export class FishingSpots {
  readonly active: FishingSpot[] = []
  private nextId = 1
  /** 开局以来的秒数：鱼汛开局一段时间内不出。 */
  private elapsed = 0
  /** 此刻能出钓点的钓场：已经开放、并且到了开放的时段（夜里才开放的钓场白天不出）。 */
  private open = new Set<GroundId>()

  constructor(
    private readonly candidates: readonly FishingSpotCandidate[],
    private readonly random: () => number,
  ) {
    for (let i = 0; i < FISHING_TUNING.activeSpots; i++) this.spawn()
  }

  /** `busy` 是正在被钓的那个钓点：它不会因为过期被挪走。 */
  update(seconds: number, busy: FishingSpot | null): void {
    this.elapsed += seconds
    for (let i = this.active.length - 1; i >= 0; i--) {
      const spot = this.active[i]!
      spot.age += seconds
      const lifetime =
        spot.kind === 'frenzy' ? FISHING_TUNING.frenzyLifetime : FISHING_TUNING.spotLifetime
      const expired = spot.age > lifetime && spot !== busy
      if (spot.fishLeft <= 0 || expired) {
        this.active.splice(i, 1)
        this.spawn()
      }
    }
  }

  /**
   * 告诉钓点系统此刻哪些钓场开着。变了就立刻处理：关着的钓场里的钓点收掉；
   * 新开的钓场挤掉一个普通钓点，让孩子一到就有地方钓。
   */
  setGrounds(open: ReadonlySet<GroundId>, busy: FishingSpot | null) {
    if (open.size === this.open.size && [...open].every((id) => this.open.has(id))) return
    this.open = new Set(open)
    for (let i = this.active.length - 1; i >= 0; i--) {
      const spot = this.active[i]!
      if (spot.ground && !this.open.has(spot.ground) && spot !== busy) {
        this.active.splice(i, 1)
        this.spawn()
      }
    }
    for (const ground of this.open) {
      if (this.active.some((spot) => spot.ground === ground)) continue
      const victim = this.active.find(
        (spot) => !spot.ground && spot.kind === 'normal' && spot !== busy,
      )
      if (!victim) continue
      this.active.splice(this.active.indexOf(victim), 1)
      this.spawn(ground)
    }
  }

  /** 离小艇最近、且近到可以抛竿的钓点。 */
  nearest(x: number, z: number): FishingSpot | null {
    let best: FishingSpot | null = null,
      bestDistance: number = FISHING_TUNING.readyDistance
    for (const spot of this.active) {
      const distance = Math.hypot(spot.x - x, spot.z - z)
      if (distance < bestDistance) {
        best = spot
        bestDistance = distance
      }
    }
    return best
  }

  private spawn(preferred?: GroundId): void {
    // 开放着的钓场里还没有钓点，优先补一个：钓场是孩子特意开船去的地方。
    const free = this.candidates.filter(
      (candidate) =>
        (!candidate.ground || this.open.has(candidate.ground)) &&
        this.active.every(
          (spot) => Math.hypot(spot.x - candidate.x, spot.z - candidate.z) >= ACTIVE_SPACING,
        ),
    )
    if (!free.length) return
    const wanted = free.filter(
      (candidate) =>
        candidate.ground && !this.active.some((spot) => spot.ground === candidate.ground),
    )
    // 优先补上当前没有的水域，让四个圈分散在不同深浅处；再按随机挑。
    const zones = new Set(this.active.map((spot) => spot.zone))
    const plain = free.filter((candidate) => !candidate.ground)
    const fresh = plain.filter((candidate) => !zones.has(candidate.zone))
    const preferredCandidates = preferred
      ? free.filter((candidate) => candidate.ground === preferred)
      : []
    const pool = preferredCandidates.length
      ? preferredCandidates
      : wanted.length
        ? wanted
        : fresh.length
          ? fresh
          : plain.length
            ? plain
            : free
    const pick = pool[Math.floor(this.random() * pool.length)]!
    // 鱼汛：开局一段时间后才可能出，同时最多一个。开局前不抽这个随机数，固定种子的钓点不变。
    const frenzy =
      this.elapsed >= FISHING_TUNING.frenzyGraceSeconds &&
      !pick.ground &&
      !this.active.some((spot) => spot.kind === 'frenzy') &&
      this.random() < FISHING_TUNING.frenzyChance
    this.active.push({
      ...pick,
      id: this.nextId++,
      fishLeft: frenzy ? FISHING_TUNING.frenzyFish : FISHING_TUNING.fishPerSpot,
      age: 0,
      kind: frenzy ? 'frenzy' : 'normal',
    })
  }
}

/** 可复现的伪随机（mulberry32）：测试用固定种子，游戏里用时间种子。 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
