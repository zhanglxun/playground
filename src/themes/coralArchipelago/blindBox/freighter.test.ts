import { describe, expect, it } from 'vitest'
import { ARCHIPELAGO_LAYOUT as layout } from '../archipelagoGeometry'
import {
  SEA_CENTRE,
  SOFT_BOUNDARY_RADIUS,
  createArchipelagoNavigation,
  isArchipelagoNavigable,
} from '../archipelagoNavigation'
import { groundSites } from '../fishing/fishingGrounds'
import { seededRandom } from '../fishing/fishingSpots'
import { BLIND_BOX_TUNING as T } from './blindBoxRules'
import { CargoStock, Freighter } from './freighter'
import { freighterFits, freighterRoute } from './freighterRoute'
import { HULL_HALF_LENGTH, WATER_SLOTS, shipToWorld } from './freighterShape'

const sites = groundSites(layout)
const route = freighterRoute(layout, sites)

describe('货轮的环线（规划 1.15.0 §3.3）', () => {
  it('goes all the way round the archipelago, about ten minutes a lap', () => {
    expect(route.length).toBeGreaterThan(500)
    expect(route.length).toBeLessThan(900)
    const speed = route.length / T.loopSeconds
    // 比小艇手动航速（7）慢得多，孩子追得上、停得稳。
    expect(speed).toBeGreaterThan(0.8)
    expect(speed).toBeLessThan(1.4)
    // 一圈绕满 360°：方向角单调地转一整圈。
    let turned = 0,
      previous = Math.atan2(route.poseAt(0).z - SEA_CENTRE.z, route.poseAt(0).x - SEA_CENTRE.x)
    for (let d = 4; d <= route.length; d += 4) {
      const p = route.poseAt(d)
      const angle = Math.atan2(p.z - SEA_CENTRE.z, p.x - SEA_CENTRE.x)
      turned += Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous))
      previous = angle
    }
    expect(Math.abs(turned)).toBeCloseTo(Math.PI * 2, 1)
  })

  it('fits the hull and the floating boxes on open water at every point of the lap', () => {
    for (let d = 0; d < route.length; d += 2)
      expect(freighterFits(layout, sites, route.poseAt(d)), `第 ${d} 单位`).toBe(true)
  })

  it('keeps the loop out on the open sea, and at least one side of the boxes within the hook\'s reach of the soft boundary', () => {
    // 货轮走在最外圈（离岛远、靠地图边界），浮箱至少有一舷落在小艇够得着的范围里：
    // 小艇最远开到软边界，抓钩再够 `hookReach`。
    let outer = 0
    for (let d = 0; d < route.length; d += 3) {
      const pose = route.poseAt(d)
      if (Math.hypot(pose.x - SEA_CENTRE.x, pose.z - SEA_CENTRE.z) > 120) outer++
      for (const slot of WATER_SLOTS.slice(0, T.floatCap)) {
        const near = shipToWorld(pose, slot.x, slot.z),
          far = shipToWorld(pose, -slot.x, slot.z)
        const reach = SOFT_BOUNDARY_RADIUS + T.hookReach - 2
        const best = Math.min(
          Math.hypot(near.x - SEA_CENTRE.x, near.z - SEA_CENTRE.z),
          Math.hypot(far.x - SEA_CENTRE.x, far.z - SEA_CENTRE.z),
        )
        expect(best).toBeLessThan(reach)
      }
    }
    // 一圈里绝大部分路程都在外圈（半径 120 以外）。
    expect(outer / Math.ceil(route.length / 3)).toBeGreaterThan(0.85)
  })
})

describe('甲板库存与掉箱限流（2026-11-06 用户决策 §12.1，第二轮：箱子和船分开）', () => {
  const ship = (x = 0, z = 0, water: (x: number, z: number) => boolean = () => true) => ({
    pose: { x, z, heading: 0 },
    speed: 0,
    water,
  })
  const present = (seed: number) => {
    const cargo = new CargoStock(seededRandom(seed))
    cargo.arrive()
    cargo.update(T.sailSeconds + 0.1, false, ship())
    return cargo
  }

  it('sails in with 12 on deck, and only puts the first 3 boxes in the water once it has arrived', () => {
    const cargo = new CargoStock(seededRandom(1))
    cargo.arrive()
    expect(cargo.takeHorns()).toEqual(['arrive'])
    expect(cargo.deck).toBe(T.deckStock)
    expect(cargo.boxes).toHaveLength(0)
    cargo.update(T.sailSeconds + 0.1, false, ship(50, 60))
    expect(cargo.phase).toBe('present')
    expect(cargo.inWater).toBe(T.initialFloating)
    // 放在船边（世界坐标），不在原点。
    for (const box of cargo.boxes) expect(Math.hypot(box.x - 50, box.z - 60)).toBeLessThan(20)
  })

  it('drops one box from the deck every 70–110 s while the water is not full, never more than floatCap', () => {
    const cargo = present(2)
    const drops: number[] = []
    let t = 0,
      deck = cargo.deck
    while (t < 600) {
      cargo.update(0.5, false, ship())
      t += 0.5
      expect(cargo.inWater).toBeLessThanOrEqual(T.floatCap)
      if (cargo.deck !== deck) {
        drops.push(t)
        deck = cargo.deck
        expect(cargo.boxes.at(-1)!.deckSlot).toBe(cargo.deck)
      }
    }
    // 水里 3 只、上限 4：掉一只就满了；满了以后要等有箱子沉下去（寿命）才再掉。
    expect(drops[0]).toBeGreaterThanOrEqual(T.dropInterval[0])
    expect(drops[0]).toBeLessThanOrEqual(T.dropInterval[1] + 0.5)
    for (let i = 1; i < drops.length; i++) expect(drops[i]! - drops[i - 1]!).toBeGreaterThanOrEqual(T.dropInterval[0] - 0.5)
  })

  it('lets an unclaimed box sink after its lifetime, which frees a place in the water', () => {
    const cargo = present(3)
    expect(cargo.inWater).toBe(3)
    cargo.update(T.floatLifetime - 100, false, ship())
    const before = cargo.boxes.length
    // 到寿命：先沉（还在列表里、不算名额），沉完就没了。
    for (let i = 0; i < 300; i++) cargo.update(0.5, false, ship())
    expect(cargo.boxes.filter((box) => box.deckSlot === null)).toHaveLength(0)
    expect(before).toBeGreaterThan(0)
    // 名额空出来以后，甲板上照常往下掉。
    expect(cargo.deck).toBeLessThan(T.deckStock)
  })

  it('cannot be opened continuously: once the deck is empty it sails away (leaving its boxes behind) and comes back full', () => {
    const cargo = present(4)
    cargo.takeHorns()
    let opened = 0,
      t = 0
    while (cargo.phase === 'present' && t < 4 * 3600) {
      const box = cargo.available[0]
      if (box && cargo.hook(box.id)) {
        cargo.consume(box.id)
        opened++
      }
      cargo.update(1, false, ship())
      t += 1
    }
    // 12 只甲板货至少要掉 12 次：最快也要 12 × 70 秒。
    expect(t).toBeGreaterThanOrEqual(T.deckStock * T.dropInterval[0])
    expect(cargo.phase).toBe('leaving')
    expect(cargo.deck).toBe(0)
    expect(cargo.takeHorns()).toEqual(['leave'])
    // 卸完货就走，不等水里那只没人捞的；它留在水里照样能捞。
    expect(opened).toBeGreaterThanOrEqual(T.initialFloating + T.deckStock - 1)
    cargo.update(T.sailSeconds + 0.1, false, ship())
    expect(cargo.phase).toBe('away')
    for (let s = 0; s < T.restockMinutes * 60 - 1; s++) cargo.update(1, false, ship())
    expect(cargo.phase).toBe('away')
    cargo.update(2, false, ship())
    expect(cargo.phase).toBe('arriving')
    expect(cargo.takeHorns()).toEqual(['arrive'])
    expect(cargo.deck).toBe(T.deckStock)
  })

  it('keeps boxes left in the water catchable while the freighter is away', () => {
    const cargo = present(5)
    cargo.deck = 0
    cargo.update(0.1, false, ship())
    expect(cargo.phase).toBe('leaving')
    expect(cargo.available.length).toBe(3)
    cargo.update(T.sailSeconds + 1, false, ship())
    expect(cargo.phase).toBe('away')
    expect(cargo.available.length).toBe(3)
  })

  it('waits for the child fishing beside it before leaving, and returns a released box where it is', () => {
    const cargo = present(6)
    cargo.deck = 0
    const [a] = cargo.boxes
    expect(cargo.hook(a!.id)).toBe(true)
    expect(cargo.hook(a!.id)).toBe(false)
    a!.x += 5
    cargo.release(a!.id)
    expect(cargo.available).toHaveLength(3)
    expect(cargo.boxes[0]!.x).toBe(a!.x)
    cargo.update(1, true, ship())
    expect(cargo.phase).toBe('present')
    cargo.update(1, false, ship())
    expect(cargo.phase).toBe('leaving')
  })

  it('never lets a box drift out of the water, bouncing it back instead', () => {
    const cargo = new CargoStock(seededRandom(7))
    cargo.arrive()
    // 只有 x < 6 是水：箱子放在船边 x ≈ ±9 会被挪到能放的那一边，之后一直待在水里。
    const water = (x: number) => x < 6
    cargo.update(T.sailSeconds + 0.1, false, ship(-10, 0, water))
    for (let i = 0; i < 2000; i++) {
      cargo.update(0.5, false, ship(-10, 0, water))
      for (const box of cargo.boxes) if (box.age > T.dropSeconds) expect(water(box.x)).toBe(true)
    }
  })

  it('saves and restores its stock, phase and floating boxes', () => {
    const cargo = present(8)
    cargo.update(100, false, ship())
    const state = cargo.exportState()
    const copy = new CargoStock(seededRandom(9))
    copy.importState(JSON.parse(JSON.stringify(state)))
    expect(copy.phase).toBe(cargo.phase)
    expect(copy.deck).toBe(cargo.deck)
    expect(copy.inWater).toBe(cargo.inWater)
    expect(copy.boxes.map((box) => [box.x, box.z])).toEqual(cargo.boxes.map((box) => [box.x, box.z]))
  })
})

describe('货轮在海上（移动障碍）', () => {
  const present = () => {
    const freighter = new Freighter(route, seededRandom(9))
    freighter.appear()
    freighter.update(T.sailSeconds + 0.1, null, false)
    return freighter
  }

  it('drifts along the lap, and pauses while the child fishes beside it (the drop timer keeps going)', () => {
    const freighter = present()
    for (let i = 0; i < 100; i++) freighter.update(0.1, null, false)
    const moving = freighter.distance
    expect(freighter.velocity).toBeGreaterThan(0)
    for (let i = 0; i < 200; i++) freighter.update(0.1, null, true)
    expect(freighter.velocity).toBe(0)
    const stopped = freighter.distance
    const timer = freighter.cargo.dropTimer
    for (let i = 0; i < 50; i++) freighter.update(0.1, null, true)
    expect(freighter.distance).toBe(stopped)
    expect(freighter.cargo.dropTimer).toBeLessThan(timer)
    expect(stopped).toBeGreaterThan(moving)
  })

  it('stops instead of ramming a boat that sits right in front of the bow', () => {
    const freighter = present()
    for (let i = 0; i < 50; i++) freighter.update(0.1, null, false)
    const bow = shipToWorld(freighter.pose, 0, HULL_HALF_LENGTH + 5)
    for (let i = 0; i < 200; i++) freighter.update(0.1, bow, false)
    expect(freighter.velocity).toBe(0)
  })

  it('pushes an overlapped boat out gently, onto open water, and never traps it', () => {
    const freighter = present()
    const navigation = createArchipelagoNavigation(
      layout,
      (x, z) => freighter.blocks(x, z),
      (x, z, dt) => freighter.pushOut(x, z, dt),
    )
    navigation.active = true
    // 货轮停在小艇身上（转弯时船尾扫过来那种情形）。
    const pose = navigation.pose as { x: number; z: number; heading: number; speed: number }
    const inside = shipToWorld(freighter.pose, 1, 6)
    pose.x = inside.x
    pose.z = inside.z
    expect(freighter.blocks(pose.x, pose.z)).toBe(true)
    const start = { x: pose.x, z: pose.z }
    let seconds = 0
    while (freighter.blocks(pose.x, pose.z) && seconds < 5) {
      navigation.update(0.05)
      seconds += 0.05
      // 每一帧挪得不多：轻推，不弹。
    }
    expect(freighter.blocks(pose.x, pose.z)).toBe(false)
    expect(seconds).toBeLessThan(2.5)
    expect(isArchipelagoNavigable(layout, pose.x, pose.z)).toBe(true)
    expect(Math.hypot(pose.x - start.x, pose.z - start.z)).toBeLessThan(8)
    // 推出去以后能自己开走。
    navigation.setInput({ forward: true })
    const before = { x: pose.x, z: pose.z }
    for (let i = 0; i < 40; i++) navigation.update(0.05)
    expect(Math.hypot(pose.x - before.x, pose.z - before.z)).toBeGreaterThan(0.5)
  })

  it('blocks nothing while it is away', () => {
    const freighter = new Freighter(route, seededRandom(9))
    const p = route.poseAt(0)
    expect(freighter.visible).toBe(false)
    expect(freighter.blocks(p.x, p.z)).toBe(false)
  })

  it('puts its fishing spots on the side facing the islands', () => {
    const freighter = present()
    for (let i = 0; i < 2; i++) {
      const spot = freighter.spotPosition(i)
      const ship = Math.hypot(freighter.pose.x - SEA_CENTRE.x, freighter.pose.z - SEA_CENTRE.z)
      expect(Math.hypot(spot.x - SEA_CENTRE.x, spot.z - SEA_CENTRE.z)).toBeLessThan(ship)
    }
  })

  it('leaves fallen boxes behind as it sails on: their world position no longer follows the ship', () => {
    const freighter = new Freighter(route, seededRandom(9))
    freighter.appear()
    for (let i = 0; i < (T.sailSeconds + 1) * 10; i++) freighter.update(0.1, null, false)
    // 等一只从甲板掉下来、落完水。
    freighter.cargo.dropTimer = 0.01
    for (let i = 0; i < 40; i++) freighter.update(0.1, null, false)
    const box = freighter.cargo.boxes.find((one) => one.deckSlot !== null)!
    expect(box).toBeDefined()
    const start = { x: box.x, z: box.z }
    const ship = { x: freighter.pose.x, z: freighter.pose.z }
    for (let i = 0; i < 600; i++) freighter.update(0.1, null, false)
    // 船开出去五六十单位，箱子只漂了一点点（海流 0.05～0.15 单位/秒 + 落水初速）。
    expect(Math.hypot(freighter.pose.x - ship.x, freighter.pose.z - ship.z)).toBeGreaterThan(40)
    expect(Math.hypot(box.x - start.x, box.z - start.z)).toBeLessThan(T.driftSpeed[1] * 60 + 3)
    expect(Math.hypot(box.x - freighter.pose.x, box.z - freighter.pose.z)).toBeGreaterThan(30)
  })

  it('sails in from beyond the horizon and leaves the same way', () => {
    const freighter = new Freighter(route, seededRandom(9))
    freighter.appear({ x: 0, z: 60 })
    expect(freighter.visible).toBe(true)
    // 刚出现时在硬边界外面，慢慢开进来。
    expect(Math.hypot(freighter.pose.x - SEA_CENTRE.x, freighter.pose.z - SEA_CENTRE.z)).toBeGreaterThan(150)
    for (let i = 0; i < T.sailSeconds * 10 + 5; i++) freighter.update(0.1, null, false)
    expect(freighter.cargo.phase).toBe('present')
    expect(freighter.offset).toBe(0)
  })

  it('does not come back to the same spot every time it restocks', () => {
    const player = { x: 0, z: 60 }
    const spots = new Set<string>()
    for (let seed = 1; seed <= 6; seed++) {
      const freighter = new Freighter(route, seededRandom(seed))
      freighter.appear(player)
      // 驶进来的地方离小艇不贴脸、也不在天边。
      const base = route.poseAt(freighter.distance)
      const gap = Math.hypot(base.x - player.x, base.z - player.z)
      expect(gap).toBeGreaterThanOrEqual(45)
      expect(gap).toBeLessThanOrEqual(150)
      spots.add(freighter.distance.toFixed(0))
    }
    expect(spots.size).toBeGreaterThan(2)
    // 卸完货走了、隔十分钟装满货回来，也换了个地方进场。
    const freighter = new Freighter(route, seededRandom(4))
    freighter.appear(player)
    const first = freighter.distance
    const cargo = freighter.cargo
    cargo.update(T.sailSeconds + 1, true)
    cargo.deck = 0
    cargo.boxes.length = 0
    for (let i = 0; i < 400 && cargo.phase !== 'leaving'; i++) freighter.update(0.5, player, false)
    expect(cargo.phase).toBe('leaving')
    for (let i = 0; i < 4000 && cargo.phase !== 'arriving'; i++) freighter.update(0.5, player, false)
    expect(cargo.phase).toBe('arriving')
    expect(Math.abs(freighter.distance - first)).toBeGreaterThan(8)
  })

describe('直升机空投的补给箱（规划 1.16.0 H4）', () => {
  const ship = { pose: { x: 0, z: 0, heading: 0 }, speed: 0, water: () => true }
  const drop = (cargo: CargoStock) => cargo.airdrop({ x: 5, y: 15, z: 4 }, { x: 20, z: 12 })!

  it('comes down under a parachute, can only be hooked after it has landed, and is not counted in the float cap', () => {
    const cargo = new CargoStock(seededRandom(3))
    cargo.arrive()
    cargo.update(T.sailSeconds + 1, true, ship)
    const before = cargo.inWater
    const crate = drop(cargo)
    expect(crate.airdrop).toBe(true)
    expect(crate.descent?.seconds).toBe(T.airdropSeconds)
    expect(cargo.available).not.toContain(crate)
    expect(cargo.airdropAfloat).toBe(true)
    // 下降期间不漂、不能捞；落水以后才能捞。
    cargo.update(T.airdropSeconds - 0.5, true, ship)
    expect(cargo.available).not.toContain(crate)
    expect(crate.x).toBe(20)
    cargo.update(1, true, ship)
    expect(cargo.available).toContain(crate)
    // 不占货轮水里的名额。
    expect(cargo.inWater).toBe(before)
  })

  it('allows only one airdrop crate afloat at a time, and does not save it in the cargo state', () => {
    const cargo = new CargoStock(seededRandom(3))
    cargo.arrive()
    cargo.update(T.sailSeconds + 1, true, ship)
    const first = drop(cargo)
    expect(cargo.airdrop({ x: 0, y: 15, z: 0 }, { x: 1, z: 1 })).toBeNull()
    expect(cargo.exportState().boxes.every((box) => box.color !== first.color)).toBe(true)
    // 沉了以后可以再放。
    cargo.update(T.floatLifetime + T.sinkSeconds + 1, true, ship)
    expect(cargo.airdropAfloat).toBe(false)
    expect(cargo.airdrop({ x: 0, y: 15, z: 0 }, { x: 1, z: 1 })).not.toBeNull()
  })
})
})
