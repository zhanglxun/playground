import { SEA_CENTRE, SOFT_BOUNDARY_RADIUS } from '../archipelagoNavigation'
import { BLIND_BOX_TUNING, type BlindBoxTuning } from './blindBoxRules'
import {
  CONTAINER_COLORS,
  DECK_SLOTS,
  HULL_CLEARANCE,
  HULL_HALF_LENGTH,
  HULL_HALF_WIDTH,
  SPOT_OFFSETS,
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

/** 空投补给箱的颜色（红橙，和货轮上的集装箱区分开）。 */
export const AIRDROP_COLOR = '#e8452c'
/** 发射回收舱的颜色（白里透蓝，和红橙的补给箱区分开）。 */
export const CAPSULE_COLOR = '#dfe8f0'

/**
 * 漂在水里的一只箱子（第二轮：**世界坐标里的独立漂浮物**，和船分开）。落水时带一点往船外侧
 * 的初速度和一小部分船速，水阻很快把它刹住，之后只剩很慢的海流漂移和上下起伏；船开走了，
 * 箱子留在原地。没人捞，`floatLifetime` 秒后沉下去，让出水里的名额。
 */
export interface FloatingBox {
  id: number
  color: string
  x: number
  z: number
  vx: number
  vz: number
  /** 海流：很慢的匀速漂移。 */
  driftX: number
  driftZ: number
  /** 落水以后过了几秒（掉落动画、溅水花、寿命用）。 */
  age: number
  /** 从甲板哪个位置掉下来的（掉落动画用）、那一刻甲板在世界里的位置；开局就漂着的为 null。 */
  deckSlot: number | null
  dropFrom: { x: number; y: number; z: number } | null
  /** 正在被抓钩钩着、拖着：不漂、不老、别处不能再捞它。 */
  hooked: boolean
  /** 开始沉了几秒（0 = 还浮着）。 */
  sinking: number
  /** 直升机空投的补给箱（规划 1.16.0）：带伞下降、保底不空、不占货轮的水里名额。 */
  airdrop?: boolean
  /** 发射回收舱（规划 1.16.0 R3）：也是带伞下降的空投箱，但开出来是航天玩具，不挡直升机的空投。 */
  capsule?: boolean
  /** 空投箱正在带伞下降：从哪个高度、哪个位置放下，下降多少秒（`age` < `seconds` 期间不能捞）。 */
  descent?: { from: { x: number; y: number; z: number }; seconds: number }
}

/** 掉箱时要知道船在哪、往哪开、哪里是水（纯逻辑的模拟里没有船，就全在原点）。 */
export interface ShipContext {
  pose: { x: number; z: number; heading: number }
  /** 船速（沿船头方向，单位/秒）。 */
  speed: number
  water(x: number, z: number): boolean
}

export type CargoPhase = 'hidden' | 'arriving' | 'present' | 'leaving' | 'away'
export type HornEvent = 'arrive' | 'leave'

/** 本机存档里的货轮状态（`blindBoxStore.ts`）：刷新页面接着走。 */
export interface CargoState {
  phase: CargoPhase
  deck: number
  phaseSeconds: number
  dropTimer: number
  pendingInitial: number
  boxes: { x: number; z: number; color: string; age: number }[]
}

export class CargoStock {
  phase: CargoPhase = 'hidden'
  /** 甲板上还有几只（`DECK_SLOTS.slice(0, deck)` 还在甲板上）。 */
  deck = 0
  /** 水里的箱子（含正在沉的、正被钩着的）。 */
  readonly boxes: FloatingBox[] = []
  /** 当前阶段（驶来、驶离、离开中）过了几秒。 */
  phaseSeconds = 0
  /** 下一只还要多久掉（只在水里不满、甲板还有货时走）。 */
  dropTimer = 0
  /** 到场以后要先放进水里的箱子（驶来时还在海平线外，到了才放）。 */
  pendingInitial = 0
  private nextId = 1
  private readonly horns: HornEvent[] = []

  constructor(
    private readonly random: () => number,
    private readonly tuning: BlindBoxTuning = BLIND_BOX_TUNING,
  ) {}

  /** 装满货驶来：鸣笛，甲板 `deckStock` 只；到场时水里放 `initialFloating` 只。 */
  arrive(): void {
    this.phase = 'arriving'
    this.phaseSeconds = 0
    this.deck = Math.min(this.tuning.deckStock, DECK_SLOTS.length)
    this.pendingInitial = Math.min(this.tuning.initialFloating, this.tuning.floatCap)
    this.dropTimer = this.interval()
    this.horns.push('arrive')
  }

  /** 水里浮着的货轮箱子（不算正在沉的、不算空投箱）：`floatCap` 按它算。 */
  get inWater(): number {
    return this.boxes.filter((box) => box.sinking === 0 && !box.airdrop).length
  }

  /** 有没有一只空投箱还在水里 / 天上（直升机这一趟就只飞观光圈）。 */
  get airdropAfloat(): boolean {
    return this.boxes.some((box) => box.airdrop && !box.capsule && box.sinking === 0)
  }

  /** 能捞的：浮着、落了水、没被钩住。货轮在不在场都行（箱子已经和船分开了）。 */
  get available(): FloatingBox[] {
    return this.boxes.filter(
      (box) =>
        !box.hooked &&
        box.sinking === 0 &&
        (box.deckSlot === null || box.age >= this.tuning.dropSeconds) &&
        (!box.descent || box.age >= box.descent.seconds),
    )
  }

  /**
   * @param busy 小艇正在附近钓鱼：卸完货也先不走。掉箱计时照走。
   * @param ship 船此刻的位姿（掉箱、到场放箱用）；没有就当在原点（纯数值模拟）。
   */
  update(dt: number, busy = false, ship?: ShipContext): void {
    if (!(dt > 0)) return
    this.float(dt, ship)
    switch (this.phase) {
      case 'arriving':
        if ((this.phaseSeconds += dt) >= this.tuning.sailSeconds) {
          this.phase = 'present'
          this.phaseSeconds = 0
          // 到场：水里先放几只（不超过上限，旧的还漂着就少放）。
          while (this.pendingInitial > 0 && this.inWater < this.tuning.floatCap) {
            this.spawn(ship, null, this.boxes.length)
            this.pendingInitial--
          }
          this.pendingInitial = 0
        }
        return
      case 'present':
        if (this.inWater < this.tuning.floatCap && this.deck > 0) {
          this.dropTimer -= dt
          if (this.dropTimer <= 0) {
            this.deck -= 1
            this.spawn(ship, this.deck, this.deck)
            this.dropTimer = this.interval()
          }
        }
        // 卸完货就走：水里剩下的箱子留在原地，到寿命才沉（不会因为没人捞就卡住）。
        if (this.deck === 0 && !busy) {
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

  /** 箱子在水里漂：初速度被水阻刹住，之后只剩海流；碰到岛、边界就停住、海流掉头。到寿命就沉。 */
  private float(dt: number, ship?: ShipContext): void {
    const t = this.tuning
    const drag = Math.exp(-t.waterDrag * dt)
    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const box = this.boxes[i]!
      if (box.hooked) continue
      box.age += dt
      if (box.sinking > 0 || box.age >= t.floatLifetime) {
        box.sinking += dt
        if (box.sinking >= t.sinkSeconds) this.boxes.splice(i, 1)
        continue
      }
      if (box.deckSlot !== null && box.age < t.dropSeconds) continue
      if (box.descent && box.age < box.descent.seconds) continue
      box.vx *= drag
      box.vz *= drag
      const nx = box.x + (box.vx + box.driftX) * dt,
        nz = box.z + (box.vz + box.driftZ) * dt
      if (!ship || ship.water(nx, nz)) {
        box.x = nx
        box.z = nz
      } else {
        // 碰到浅滩、岛或者外圈边界：停住，海流掉头（轻轻弹回去）。
        box.vx = box.vz = 0
        box.driftX = -box.driftX
        box.driftZ = -box.driftZ
      }
    }
  }

  /** 放一只箱子进水：从甲板掉下来（`deckSlot`）或到场时直接漂在船边。 */
  private spawn(ship: ShipContext | undefined, deckSlot: number | null, index: number): void {
    const t = this.tuning
    const side = this.random() < 0.5 ? -1 : 1
    const along = -8 + this.random() * 16
    const pose = ship?.pose ?? { x: 0, z: 0, heading: 0 }
    const landing = shipToWorld(pose, side * (HULL_HALF_WIDTH + 5), along)
    const out = { x: Math.cos(pose.heading) * side, z: -Math.sin(pose.heading) * side }
    const forward = { x: Math.sin(pose.heading), z: Math.cos(pose.heading) }
    const kick = deckSlot === null ? 0 : t.dropKick
    const carry = (ship?.speed ?? 0) * t.dropCarry
    const [slow, fast] = t.driftSpeed
    const drift = slow + (fast - slow) * this.random()
    const direction = this.random() * Math.PI * 2
    const deck = deckSlot === null ? null : DECK_SLOTS[deckSlot]!
    const from = deck ? shipToWorld(pose, deck.x, deck.z) : null
    let x = landing.x,
      z = landing.z
    if (ship && !ship.water(x, z)) ({ x, z } = shipToWorld(pose, -side * (HULL_HALF_WIDTH + 5), along))
    this.boxes.push({
      id: this.nextId++,
      color: deck
        ? CONTAINER_COLORS[deck.color]!
        : CONTAINER_COLORS[(index * 3 + 1) % CONTAINER_COLORS.length]!,
      x,
      z,
      vx: out.x * kick + forward.x * carry,
      vz: out.z * kick + forward.z * carry,
      driftX: Math.cos(direction) * drift,
      driftZ: Math.sin(direction) * drift,
      age: deckSlot === null ? 99 : 0,
      deckSlot,
      dropFrom: from && deck ? { x: from.x, y: deck.y, z: from.z } : null,
      hooked: false,
      sinking: 0,
    })
  }

  /**
   * 直升机空投一只补给箱：从 `from`（直升机的位置）带伞下降 `airdropSeconds` 秒，落在 `land`。
   * 同一时间最多一只；已经有就不放。
   */
  airdrop(
    from: { x: number; y: number; z: number },
    land: { x: number; z: number },
    options: { capsule?: boolean; seconds?: number; color?: string } = {},
  ): FloatingBox | null {
    if (!options.capsule && this.airdropAfloat) return null
    const [slow, fast] = this.tuning.driftSpeed
    const direction = this.random() * Math.PI * 2
    const drift = slow + (fast - slow) * this.random()
    const box: FloatingBox = {
      id: this.nextId++,
      color: options.color ?? (options.capsule ? CAPSULE_COLOR : AIRDROP_COLOR),
      x: land.x,
      z: land.z,
      vx: 0,
      vz: 0,
      driftX: Math.cos(direction) * drift,
      driftZ: Math.sin(direction) * drift,
      age: 0,
      deckSlot: null,
      dropFrom: null,
      hooked: false,
      sinking: 0,
      airdrop: true,
      ...(options.capsule ? { capsule: true } : {}),
      descent: { from: { ...from }, seconds: options.seconds ?? this.tuning.airdropSeconds },
    }
    this.boxes.push(box)
    return box
  }

  hook(id: number): boolean {
    const box = this.available.find((one) => one.id === id)
    if (!box) return false
    box.hooked = true
    return true
  }

  /** 捞箱途中取消：箱子留在它此刻的位置，回到水里，不消耗。 */
  release(id: number): void {
    const box = this.boxes.find((one) => one.id === id)
    if (!box) return
    box.hooked = false
    box.vx = box.vz = 0
  }

  /** 箱子拖到船边、开了：水里少一只。 */
  consume(id: number): FloatingBox | null {
    const box = this.boxes.find((one) => one.id === id)
    if (!box || box.sinking > 0) return null
    // 开完的箱子不是凭空消失：和没人捞的一样慢慢沉下去、冒泡，沉完了才从列表里去掉。
    box.hooked = false
    box.sinking = 1e-6
    return box
  }

  takeHorns(): HornEvent[] {
    return this.horns.splice(0)
  }

  exportState(): CargoState {
    return {
      phase: this.phase,
      deck: this.deck,
      phaseSeconds: this.phaseSeconds,
      dropTimer: this.dropTimer,
      pendingInitial: this.pendingInitial,
      boxes: this.boxes
        .filter((box) => box.sinking === 0 && !box.airdrop)
        .map((box) => ({ x: box.x, z: box.z, color: box.color, age: Math.max(box.age, t0(this.tuning)) })),
    }
  }

  importState(state: CargoState): void {
    this.phase = state.phase
    this.deck = Math.max(0, Math.min(DECK_SLOTS.length, Math.round(state.deck)))
    this.phaseSeconds = Math.max(0, state.phaseSeconds)
    this.dropTimer = state.dropTimer
    this.pendingInitial = Math.max(0, Math.round(state.pendingInitial))
    this.boxes.length = 0
    for (const box of state.boxes.slice(0, this.tuning.floatCap)) {
      const direction = this.random() * Math.PI * 2
      const drift = this.tuning.driftSpeed[0]
      this.boxes.push({
        id: this.nextId++,
        color: box.color,
        x: box.x,
        z: box.z,
        vx: 0,
        vz: 0,
        driftX: Math.cos(direction) * drift,
        driftZ: Math.sin(direction) * drift,
        age: box.age,
        deckSlot: null,
        dropFrom: null,
        hooked: false,
        sinking: 0,
      })
    }
  }

  private interval(): number {
    const [min, max] = this.tuning.dropInterval
    return min + (max - min) * this.random()
  }
}

/** 存档里箱子的年龄至少算到「落完水」（读回来不再播掉落动画）。 */
const t0 = (tuning: BlindBoxTuning) => tuning.dropSeconds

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
    private readonly random: () => number,
    private readonly tuning: BlindBoxTuning = BLIND_BOX_TUNING,
    /** 箱子能漂到的地方（世界设置：可航行水面且在软边界内）；默认只守软边界。 */
    readonly water: (x: number, z: number) => boolean = (x, z) =>
      Math.hypot(x - SEA_CENTRE.x, z - SEA_CENTRE.z) < SOFT_BOUNDARY_RADIUS - 3,
  ) {
    this.cargo = new CargoStock(random, tuning)
    this.place()
  }

  /** 本机存档（刷新接着走）：库存、阶段、水里的箱子、在环线上走到哪。 */
  exportState() {
    return { ...this.cargo.exportState(), distance: this.distance }
  }

  importState(state: CargoState & { distance: number }): void {
    this.cargo.importState(state)
    this.distance = ((state.distance % this.route.length) + this.route.length) % this.route.length
    this.velocity = 0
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
    this.distance = this.pickEntry(near ?? null)
    this.cargo.arrive()
    this.place()
  }

  /**
   * @param player 小艇的位置；挡在船头前方时货轮停下来等。
   * @param hold 小艇在附近钓鱼：暂停漂移（掉箱计时照走，卸完货也先不走）。
   */
  update(dt: number, player: { x: number; z: number } | null, hold: boolean): void {
    if (!(dt > 0)) return
    const before = this.cargo.phase
    this.cargo.update(dt, hold, { pose: this.pose, speed: this.velocity, water: this.water })
    // 卸完货再回来：每次从环线上另一个地方驶进来，不是每次都停在同一处。
    if (before !== 'arriving' && this.cargo.phase === 'arriving')
      this.distance = this.pickEntry(player)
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

  /**
   * 驶进来的地方：环线上随机一处，离小艇 45～150（不贴脸、也不在天边）；挑不出来就随便一处。
   */
  private pickEntry(near: { x: number; z: number } | null): number {
    const candidates: number[] = []
    if (near)
      for (let d = 0; d < this.route.length; d += 4) {
        const p = this.route.poseAt(d)
        const gap = Math.hypot(p.x - near.x, p.z - near.z)
        if (gap >= 45 && gap <= 150) candidates.push(d)
      }
    if (candidates.length) return candidates[Math.floor(this.random() * candidates.length) % candidates.length]!
    return this.random() * this.route.length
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

  /** 箱子在世界里的水平位置（第二轮：箱子自己有世界坐标，和船无关）。 */
  boxPosition(box: Pick<FloatingBox, 'x' | 'z'>): { x: number; z: number } {
    return { x: box.x, z: box.z }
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
