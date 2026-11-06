import { SEA_CENTRE } from '../archipelagoNavigation'
import { BLIND_BOX_TUNING, type BlindBoxTuning } from './blindBoxRules'
import {
  CONTAINER_COLORS,
  DECK_SLOTS,
  HULL_CLEARANCE,
  HULL_HALF_LENGTH,
  HULL_HALF_WIDTH,
  SPOT_OFFSETS,
  WATER_SLOTS,
  hullBlocks,
  shipToWorld,
  worldToShip,
} from './freighterShape'

/**
 * 货轮的状态（规划 1.15.0 F1、§12.1）：纯逻辑，不碰 three.js，测试和 S0 模拟直接用。
 *
 * 两层：
 * - `CargoStock`：甲板库存、水里的浮箱、掉箱计时、卸完货离开、隔一阵装满货回来。
 * - `Freighter`：在环线上的位置、暂停与避让、挡路的矩形、把重叠的小艇轻推出去、跟船钓点的位置。
 */

/** 漂在水里的一只箱子。 */
export interface FloatingBox {
  id: number
  color: string
  /** 漂在哪个浮箱位（`WATER_SLOTS` 的下标）。 */
  slot: number
  /** 从甲板哪个位置掉下来的（掉落动画的起点）；开局就漂着的为 null。 */
  deckSlot: number | null
  /** 落水以后过了几秒（掉落动画、溅水花用）。 */
  age: number
  /** 正在被钩着、拉着：别的地方不能再开它。 */
  hooked: boolean
}

export type CargoPhase = 'hidden' | 'arriving' | 'present' | 'leaving' | 'away'
export type HornEvent = 'arrive' | 'leave'

export class CargoStock {
  phase: CargoPhase = 'hidden'
  /** 甲板上还有几只（`DECK_SLOTS.slice(0, deck)` 还在甲板上）。 */
  deck = 0
  readonly boxes: FloatingBox[] = []
  /** 当前阶段（驶来、驶离、离开中）过了几秒。 */
  phaseSeconds = 0
  /** 下一只还要多久掉（只在水里不满、甲板还有货时走）。 */
  dropTimer = 0
  private nextId = 1
  private readonly horns: HornEvent[] = []

  constructor(
    private readonly random: () => number,
    private readonly tuning: BlindBoxTuning = BLIND_BOX_TUNING,
  ) {}

  /** 装满货驶来：鸣笛，甲板 `deckStock` 只，水里 `initialFloating` 只。 */
  arrive(): void {
    this.phase = 'arriving'
    this.phaseSeconds = 0
    this.deck = Math.min(this.tuning.deckStock, DECK_SLOTS.length)
    this.boxes.length = 0
    const colors = CONTAINER_COLORS.length
    for (let i = 0; i < Math.min(this.tuning.initialFloating, this.tuning.floatCap); i++)
      this.boxes.push({
        id: this.nextId++,
        color: CONTAINER_COLORS[(i * 3 + 1) % colors]!,
        slot: i,
        deckSlot: null,
        age: 99,
        hooked: false,
      })
    this.dropTimer = this.interval()
    this.horns.push('arrive')
  }

  /** 能开箱吗：只在停在环线上漂（不在驶来驶去、不在离开）的时候。 */
  get open(): boolean {
    return this.phase === 'present'
  }

  /** 水里没被钩住、可以开的箱子。 */
  get available(): FloatingBox[] {
    return this.open ? this.boxes.filter((box) => !box.hooked) : []
  }

  /**
   * @param busy 小艇正在附近钓鱼或开箱：卸完货也先不走（等孩子看完卡片）。掉箱计时照走。
   */
  update(dt: number, busy = false): void {
    if (!(dt > 0)) return
    for (const box of this.boxes) box.age += dt
    switch (this.phase) {
      case 'arriving':
        if ((this.phaseSeconds += dt) >= this.tuning.sailSeconds) {
          this.phase = 'present'
          this.phaseSeconds = 0
        }
        return
      case 'present':
        if (this.boxes.length < this.tuning.floatCap && this.deck > 0) {
          this.dropTimer -= dt
          if (this.dropTimer <= 0) {
            this.drop()
            this.dropTimer = this.interval()
          }
        }
        if (this.deck === 0 && this.boxes.length === 0 && !busy) {
          this.phase = 'leaving'
          this.phaseSeconds = 0
          this.horns.push('leave')
        }
        return
      case 'leaving':
        if ((this.phaseSeconds += dt) >= this.tuning.sailSeconds) {
          this.phase = 'away'
          this.phaseSeconds = 0
        }
        return
      case 'away':
        if ((this.phaseSeconds += dt) >= this.tuning.restockMinutes * 60) this.arrive()
        return
      case 'hidden':
        return
    }
  }

  /** 甲板最上面那只滑出去、掉进水里。 */
  private drop(): void {
    this.deck -= 1
    const used = new Set(this.boxes.map((box) => box.slot))
    let slot = 0
    while (used.has(slot)) slot++
    this.boxes.push({
      id: this.nextId++,
      color: CONTAINER_COLORS[DECK_SLOTS[this.deck]!.color]!,
      slot,
      deckSlot: this.deck,
      age: 0,
      hooked: false,
    })
  }

  hook(id: number): boolean {
    const box = this.boxes.find((one) => one.id === id)
    if (!box || box.hooked || !this.open) return false
    box.hooked = true
    return true
  }

  /** 钩箱途中取消：箱子回到水里，不消耗。 */
  release(id: number): void {
    const box = this.boxes.find((one) => one.id === id)
    if (box) box.hooked = false
  }

  /** 箱子拉到船边、开了：水里少一只。 */
  consume(id: number): FloatingBox | null {
    const index = this.boxes.findIndex((one) => one.id === id)
    if (index < 0) return null
    return this.boxes.splice(index, 1)[0]!
  }

  takeHorns(): HornEvent[] {
    return this.horns.splice(0)
  }

  private interval(): number {
    const [min, max] = this.tuning.dropInterval
    return min + (max - min) * this.random()
  }
}

/** 环线：按弧长取位姿（`createLoopRoute` 的 `poseAt(distance, 1)`）。 */
export interface FreighterRoute {
  readonly length: number
  poseAt(distance: number): { x: number; z: number; heading: number }
}

const smoothstep = (t: number) => {
  const k = Math.min(1, Math.max(0, t))
  return k * k * (3 - 2 * k)
}

export class Freighter {
  readonly cargo: CargoStock
  /** 沿环线走了多远。 */
  distance = 0
  /** 此刻的速度（单位/秒）：暂停、避让时慢慢停下，再慢慢起步。 */
  velocity = 0
  readonly pose = { x: 0, z: 0, heading: 0 }
  /** 驶来 / 驶离时离环线往外偏了多远。 */
  offset = 0

  constructor(
    readonly route: FreighterRoute,
    random: () => number,
    private readonly tuning: BlindBoxTuning = BLIND_BOX_TUNING,
  ) {
    this.cargo = new CargoStock(random, tuning)
    this.place()
  }

  /** 在环线上一圈 `loopSeconds` 的航速。 */
  get cruiseSpeed(): number {
    return this.route.length / this.tuning.loopSeconds
  }

  /** 看得见（驶来、在漂、驶离）：挡路、画模型都只在这时候。 */
  get visible(): boolean {
    const phase = this.cargo.phase
    return phase === 'arriving' || phase === 'present' || phase === 'leaving'
  }

  /**
   * 第一次出现（图鉴集齐了 `unlockFish` 种鱼）：从小艇最近的那段环线外面驶进来，鸣笛。
   * 已经出现过就什么都不做。
   */
  appear(near?: { x: number; z: number }): void {
    if (this.cargo.phase !== 'hidden') return
    if (near) {
      let best = 0,
        bestDistance = Infinity
      for (let d = 0; d < this.route.length; d += 4) {
        const p = this.route.poseAt(d)
        const gap = Math.hypot(p.x - near.x, p.z - near.z)
        if (gap < bestDistance) {
          bestDistance = gap
          best = d
        }
      }
      this.distance = best
    }
    this.cargo.arrive()
    this.place()
  }

  /**
   * @param player 小艇的位置；挡在船头前方时货轮停下来等。
   * @param hold 小艇在附近钓鱼或开箱：暂停漂移（掉箱计时照走，卸完货也先不走）。
   */
  update(dt: number, player: { x: number; z: number } | null, hold: boolean): void {
    if (!(dt > 0)) return
    this.cargo.update(dt, hold)
    if (!this.visible) {
      this.velocity = 0
      return
    }
    const phase = this.cargo.phase
    const waiting =
      phase === 'present' && (hold || (player !== null && this.inTheWay(player.x, player.z)))
    const target = waiting ? 0 : this.cruiseSpeed
    this.velocity += (target - this.velocity) * Math.min(1, dt * 0.8)
    if (Math.abs(this.velocity) < 1e-4 && target === 0) this.velocity = 0
    this.distance = (this.distance + this.velocity * dt) % this.route.length
    this.place()
  }

  /** 小艇挡在船头前方（或已经和船体重叠）：货轮停下来等它让开。 */
  inTheWay(x: number, z: number): boolean {
    const local = worldToShip(this.pose, x, z)
    if (hullBlocks(this.pose, x, z)) return true
    return (
      local.z > HULL_HALF_LENGTH - 2 &&
      local.z < HULL_HALF_LENGTH + 12 &&
      Math.abs(local.x) < HULL_HALF_WIDTH + 3
    )
  }

  /** 导航的 `blocked` 回调：这一点被船体挡住（看不见的时候不挡）。 */
  blocks(x: number, z: number): boolean {
    return this.visible && hullBlocks(this.pose, x, z)
  }

  /**
   * 小艇被船体压住时（货轮转弯船尾扫过来、驶回时），往最近的船舷外推一点；每秒最多
   * `pushSpeed`。返回推完的位置；没压住返回 null。
   */
  pushOut(x: number, z: number, dt: number): { x: number; z: number } | null {
    if (!this.blocks(x, z) || !(dt > 0)) return null
    const local = worldToShip(this.pose, x, z)
    const halfWidth = HULL_HALF_WIDTH + HULL_CLEARANCE,
      halfLength = HULL_HALF_LENGTH + HULL_CLEARANCE
    const sideDepth = halfWidth - Math.abs(local.x),
      endDepth = halfLength - Math.abs(local.z)
    const step = this.tuning.pushSpeed * dt
    if (sideDepth <= endDepth) {
      const sign = local.x >= 0 ? 1 : -1
      local.x += sign * Math.min(step, sideDepth + 0.05)
    } else {
      const sign = local.z >= 0 ? 1 : -1
      local.z += sign * Math.min(step, endDepth + 0.05)
    }
    return shipToWorld(this.pose, local.x, local.z)
  }

  /** 哪一舷朝着群岛中心：+1 是局部 +x。跟船钓点放在这一侧（离软边界远）。 */
  get innerSide(): 1 | -1 {
    const right = { x: Math.cos(this.pose.heading), z: -Math.sin(this.pose.heading) }
    const dot = right.x * (SEA_CENTRE.x - this.pose.x) + right.z * (SEA_CENTRE.z - this.pose.z)
    return dot >= 0 ? 1 : -1
  }

  /** 浮箱在世界里的水平位置。 */
  boxPosition(box: Pick<FloatingBox, 'slot'>): { x: number; z: number } {
    const slot = WATER_SLOTS[box.slot % WATER_SLOTS.length]!
    return shipToWorld(this.pose, slot.x, slot.z)
  }

  /** 第 `i` 个跟船钓点在世界里的位置。 */
  spotPosition(i: number): { x: number; z: number } {
    const offset = SPOT_OFFSETS[i % SPOT_OFFSETS.length]!
    return shipToWorld(this.pose, offset.inner ? offset.x * this.innerSide : offset.x, offset.z)
  }

  private place(): void {
    const base = this.route.poseAt(this.distance)
    const phase = this.cargo.phase
    const sail = this.tuning.sailSeconds
    const t = this.cargo.phaseSeconds / sail
    // 驶来：从外面 `sailDistance` 处慢慢靠回环线；驶离：慢慢开出去。
    const offset =
      phase === 'arriving'
        ? this.tuning.sailDistance * (1 - smoothstep(t))
        : phase === 'leaving'
          ? this.tuning.sailDistance * smoothstep(t)
          : 0
    // 往外偏的速度（smoothstep 的导数），船头朝合成速度的方向——驶来时船头朝里，驶离时朝外。
    const k = Math.min(1, Math.max(0, t))
    const rate =
      phase === 'arriving' || phase === 'leaving'
        ? ((phase === 'arriving' ? -1 : 1) * this.tuning.sailDistance * 6 * k * (1 - k)) / sail
        : 0
    let nx = base.x - SEA_CENTRE.x,
      nz = base.z - SEA_CENTRE.z
    const length = Math.hypot(nx, nz) || 1
    nx /= length
    nz /= length
    this.offset = offset
    this.pose.x = base.x + nx * offset
    this.pose.z = base.z + nz * offset
    const tangentSpeed = Math.max(this.velocity, phase === 'present' ? 0 : this.cruiseSpeed)
    const vx = Math.sin(base.heading) * tangentSpeed + nx * rate,
      vz = Math.cos(base.heading) * tangentSpeed + nz * rate
    this.pose.heading = Math.hypot(vx, vz) > 1e-3 ? Math.atan2(vx, vz) : base.heading
  }
}
