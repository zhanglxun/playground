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
    expect(route.length).toBeLessThan(800)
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

  it('keeps every floating box inside the soft boundary, so the boat can reach it', () => {
    for (let d = 0; d < route.length; d += 3) {
      const pose = route.poseAt(d)
      for (const slot of WATER_SLOTS.slice(0, T.floatCap)) {
        const p = shipToWorld(pose, slot.x, slot.z)
        expect(Math.hypot(p.x - SEA_CENTRE.x, p.z - SEA_CENTRE.z)).toBeLessThan(SOFT_BOUNDARY_RADIUS)
      }
    }
  })
})

describe('甲板库存与掉箱限流（2026-11-06 用户决策 §12.1）', () => {
  it('arrives with 3 boxes in the water and 12 on deck, and blows the horn', () => {
    const cargo = new CargoStock(seededRandom(1))
    cargo.arrive()
    expect(cargo.boxes).toHaveLength(T.initialFloating)
    expect(cargo.deck).toBe(T.deckStock)
    expect(cargo.takeHorns()).toEqual(['arrive'])
    expect(cargo.open).toBe(false)
    cargo.update(T.sailSeconds + 0.1)
    expect(cargo.open).toBe(true)
  })

  it('drops one box from the deck every 70–110 s while the water is not full, never more than floatCap', () => {
    const cargo = new CargoStock(seededRandom(2))
    cargo.arrive()
    cargo.update(T.sailSeconds + 0.1)
    const drops: number[] = []
    let t = 0,
      deck = cargo.deck
    while (t < 600) {
      cargo.update(0.5)
      t += 0.5
      expect(cargo.boxes.length).toBeLessThanOrEqual(T.floatCap)
      if (cargo.deck !== deck) {
        drops.push(t)
        deck = cargo.deck
        // 掉下来的那只记着它是从甲板哪个位置掉的（动画起点）。
        expect(cargo.boxes.at(-1)!.deckSlot).toBe(cargo.deck)
      }
    }
    // 水里 3 只、上限 4：只掉一只就满了，之后不再掉。
    expect(drops).toHaveLength(1)
    expect(drops[0]).toBeGreaterThanOrEqual(T.dropInterval[0])
    expect(drops[0]).toBeLessThanOrEqual(T.dropInterval[1] + 0.5)
    // 开掉一只，计时重新走起来，又掉一只。
    cargo.consume(cargo.boxes[0]!.id)
    let waited = 0
    while (cargo.deck === deck && waited < 200) {
      cargo.update(0.5)
      waited += 0.5
    }
    expect(waited).toBeGreaterThanOrEqual(T.dropInterval[0] - 0.5)
    expect(waited).toBeLessThanOrEqual(T.dropInterval[1] + 0.5)
  })

  it('cannot be opened continuously: after the water and the deck are empty it sails away, then comes back full', () => {
    const cargo = new CargoStock(seededRandom(3))
    cargo.arrive()
    cargo.update(T.sailSeconds + 0.1)
    cargo.takeHorns()
    let opened = 0,
      t = 0
    while (cargo.phase === 'present' && t < 3 * 3600) {
      const box = cargo.available[0]
      if (box && cargo.hook(box.id)) {
        cargo.consume(box.id)
        opened++
      }
      cargo.update(1)
      t += 1
    }
    expect(opened).toBe(T.initialFloating + T.deckStock)
    // 12 只甲板货至少要掉 12 次：最快也要 12 × 70 秒。
    expect(t).toBeGreaterThanOrEqual(T.deckStock * T.dropInterval[0])
    expect(cargo.phase).toBe('leaving')
    expect(cargo.takeHorns()).toEqual(['leave'])
    expect(cargo.available).toHaveLength(0)
    cargo.update(T.sailSeconds + 0.1)
    expect(cargo.phase).toBe('away')
    for (let s = 0; s < T.restockMinutes * 60 - 1; s++) cargo.update(1)
    expect(cargo.phase).toBe('away')
    cargo.update(2)
    expect(cargo.phase).toBe('arriving')
    expect(cargo.takeHorns()).toEqual(['arrive'])
    expect(cargo.deck).toBe(T.deckStock)
    expect(cargo.boxes).toHaveLength(T.initialFloating)
  })

  it('waits for the child to finish before leaving, and returns a cancelled box to the water', () => {
    const cargo = new CargoStock(seededRandom(4))
    cargo.arrive()
    cargo.update(T.sailSeconds + 0.1)
    cargo.deck = 0
    const [a, b, c] = cargo.boxes
    expect(cargo.hook(a!.id)).toBe(true)
    // 已经被钩住的不能再钩。
    expect(cargo.hook(a!.id)).toBe(false)
    cargo.release(a!.id)
    expect(cargo.available).toHaveLength(3)
    for (const box of [a, b, c]) cargo.consume(box!.id)
    cargo.update(1, true)
    expect(cargo.phase).toBe('present')
    cargo.update(1, false)
    expect(cargo.phase).toBe('leaving')
  })
})

describe('货轮在海上（移动障碍）', () => {
  const present = () => {
    const freighter = new Freighter(route, seededRandom(9))
    freighter.appear()
    freighter.update(T.sailSeconds + 0.1, null, false)
    return freighter
  }

  it('drifts along the lap, and pauses while the child fishes or opens a box nearby (the drop timer keeps going)', () => {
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
})
