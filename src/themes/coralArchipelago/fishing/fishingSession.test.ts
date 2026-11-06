import { describe, expect, it } from 'vitest'
import {
  CATCH_PRESENTATION,
  type FishingInput,
  type FishingSnapshot,
} from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import { ARCHIPELAGO_LAYOUT } from '../archipelagoGeometry'
import { archipelagoBerths, isArchipelagoNavigable } from '../archipelagoNavigation'
import { FISHING_TUNING as T, FISH_SPECIES, fishingZoneAt, pickSpecies } from './fishingRules'
import { FishingSession } from './fishingSession'
import { fishingSpotCandidates, seededRandom } from './fishingSpots'

const candidates = fishingSpotCandidates(ARCHIPELAGO_LAYOUT)
const FRAME = 1 / 60
const NONE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }

/** 小艇停在第一个活跃钓点旁边。 */
function atSpot(seed = 7) {
  const session = new FishingSession(candidates, seededRandom(seed))
  const spot = session.spots.active[0]!
  const pose: BoatPose = { x: spot.x + 3, z: spot.z, heading: 0, speed: 0 }
  const step = (input: Partial<FishingInput> = {}, seconds = FRAME) => {
    session.update(seconds, pose, { ...NONE, ...input })
    return session.snapshot()
  }
  const until = (predicate: (snap: FishingSnapshot | null) => boolean, maxSeconds = 30) => {
    for (let t = 0; t < maxSeconds; t += FRAME) if (predicate(step())) return true
    return false
  }
  return { session, spot, pose, step, until }
}

/** 抛一竿完美的：等力度条走到圈心那一段再按。 */
function perfectCast(h: ReturnType<typeof atSpot>) {
  h.step({ actionPressed: true })
  const reached = h.until((snap) => {
    if (snap?.phase !== 'casting') return false
    const middle = (snap.idealMin + snap.idealMax) / 2
    return Math.abs(snap.power - middle) < 0.01
  })
  expect(reached).toBe(true)
  return h.step({ actionPressed: true })
}

describe('珊瑚群岛钓鱼（阶段 D）', () => {
  it('derives spots across several water zones, all on open water away from berths', () => {
    expect(candidates.length).toBeGreaterThan(30)
    expect(new Set(candidates.map((c) => c.zone)).size).toBeGreaterThanOrEqual(3)
    const berths = archipelagoBerths(ARCHIPELAGO_LAYOUT)
    for (const c of candidates) {
      expect(isArchipelagoNavigable(ARCHIPELAGO_LAYOUT, c.x, c.z)).toBe(true)
      for (const berth of berths)
        expect(Math.hypot(berth.x - c.x, berth.z - c.z)).toBeGreaterThan(8)
    }
    const session = new FishingSession(candidates, seededRandom(1))
    expect(session.spots.active).toHaveLength(T.activeSpots)
    // 四个圈分散在不同水域。
    expect(new Set(session.spots.active.map((s) => s.zone)).size).toBeGreaterThanOrEqual(3)
  })

  it('only offers a cast when the boat is stopped near a spot', () => {
    const h = atSpot()
    expect(h.step()?.phase).toBe('ready')
    h.pose.speed = 2
    expect(h.step()).toBeNull()
    h.pose.speed = 0
    h.pose.x += 30
    expect(h.step()).toBeNull()
  })

  it('lands a perfect cast in the circle and takes the whole line: cast → bite → reel → catch', () => {
    const h = atSpot()
    const waiting = perfectCast(h)
    expect(waiting).toMatchObject({ phase: 'waiting', perfect: true })
    expect(h.session.engaged).toBe(true)
    expect(h.until((snap) => snap?.phase === 'waiting' && snap.biting)).toBe(true)
    expect(h.step({ actionPressed: true })?.phase).toBe('reeling')
    // 稳着收：张力过 0.7 就松手，回落到 0.3 再按住。
    let holding = true
    let snap: FishingSnapshot | null = null
    for (let t = 0; t < 60 && snap?.phase !== 'result'; t += FRAME) {
      snap = h.step({ action: holding })
      if (snap?.phase === 'reeling') {
        if (snap.tension > 0.7) holding = false
        if (snap.tension < 0.3) holding = true
      }
    }
    expect(snap).toMatchObject({ phase: 'result', outcome: 'caught' })
    const fish = (snap as Extract<FishingSnapshot, { phase: 'result' }>).catch!
    const species = FISH_SPECIES.find((s) => s.id === fish.speciesId)!
    expect(fish.sizeCm).toBeGreaterThanOrEqual(species.sizeCm[0])
    expect(fish.sizeCm).toBeLessThanOrEqual(species.sizeCm[1])
    expect(h.spot.fishLeft).toBe(T.fishPerSpot - 1)
    expect(h.session.engaged).toBe(true)
    // Repeated input cannot cut the protected opening short.
    for (let i = 0; i < 60; i++) h.step({ actionPressed: true, cancelPressed: true })
    expect(h.session.snapshot()).toMatchObject({ phase: 'result', outcome: 'caught' })
    expect(h.session.engaged).toBe(true)
    h.until((s) => s?.phase === 'result' && (s.elapsed ?? 0) >= 1.2)
    h.step({ cancelPressed: true })
    expect(h.session.engaged).toBe(false)
    expect(h.session.snapshot()).toMatchObject({
      phase: 'result',
      elapsed: CATCH_PRESENTATION.duration,
    })
    expect(h.step({ actionPressed: true })?.phase).toBe('casting')
  })

  it('never snaps while the fish is calm, only when a strong run goes unanswered', () => {
    const outcomes = new Set<string>()
    for (let seed = 1; seed <= 30; seed++) {
      const h = atSpot(seed)
      perfectCast(h)
      h.until((snap) => snap?.phase === 'waiting' && snap.biting)
      h.step({ actionPressed: true })
      let snap: FishingSnapshot | null = null
      let calmFor = 0
      // 一直按住 F、从不左右拉：鱼不冲的时候张力最终停在「绷着但安全」那一档。
      for (let t = 0; t < 60; t += FRAME) {
        snap = h.step({ action: true })
        if (snap?.phase !== 'reeling') break
        calmFor = snap.run === 0 ? calmFor + FRAME : 0
        if (calmFor > 2) expect(snap.tension).toBeLessThan(T.tensionHold + 0.05)
      }
      outcomes.add((snap as Extract<FishingSnapshot, { phase: 'result' }>).outcome)
    }
    // 小鱼光按住就能收上来；大鱼冲起来不顶也不松手，会断线。
    expect(outcomes).toEqual(new Set(['caught', 'snapped']))
  })

  it('punishes striking on a nibble and loses the fish when the bite window passes', () => {
    const early = atSpot(11)
    perfectCast(early)
    expect(early.step({ actionPressed: true })).toMatchObject({
      phase: 'result',
      outcome: 'too-early',
    })

    const late = atSpot(11)
    perfectCast(late)
    expect(late.until((snap) => snap?.phase === 'result')).toBe(true)
    expect(late.session.snapshot()).toMatchObject({ phase: 'result', outcome: 'missed' })
  })

  it('lets the player give up with Q and dismisses the result card by sailing away', () => {
    const h = atSpot(5)
    perfectCast(h)
    h.until((snap) => snap?.phase === 'waiting' && snap.biting)
    h.step({ actionPressed: true })
    expect(h.step({ cancelPressed: true })).toMatchObject({ phase: 'result', outcome: 'gave-up' })
    h.pose.speed = 2
    expect(h.step()).toBeNull()
  })

  it('casts short or long with the power bar and only calls the middle band perfect', () => {
    const h = atSpot(9)
    h.pose.x = h.spot.x + 6
    h.step({ actionPressed: true })
    // 力度条刚起步就按：落在船边，远不到圈心。
    expect(h.step({ actionPressed: true })).toMatchObject({ phase: 'waiting', perfect: false })
  })

  it('extends cast range and never puts an overshoot on dry land', () => {
    const session = new FishingSession(candidates, seededRandom(3), () => false)
    const spot = session.spots.active[0]!
    const pose: BoatPose = { x: spot.x + 6, z: spot.z, heading: 0, speed: 0 }
    session.update(FRAME, pose, { ...NONE, actionPressed: true })
    for (let i = 0; i < 100; i++) session.update(FRAME, pose, NONE)
    session.update(FRAME, pose, { ...NONE, actionPressed: true })
    expect(session.snapshot()?.phase).toBe('waiting')
    expect(session.bobber).toMatchObject({ x: spot.x, z: spot.z })
    expect(T.castReach).toBeGreaterThan(9)
    expect(T.activeSpots).toBe(5)
  })

  it('takes a typical catch in well under half a minute of real time', () => {
    const durations: number[] = []
    for (const seed of [2, 4, 6, 8, 10, 12]) {
      const h = atSpot(seed)
      let elapsed = 0
      const tick = (input: Partial<FishingInput> = {}) => {
        elapsed += FRAME
        return h.step(input)
      }
      tick({ actionPressed: true })
      // 力度条走到中段再按，模拟一个普通玩家（不刻意追求完美）。
      for (let i = 0; i < 40; i++) tick()
      tick({ actionPressed: true })
      while (true) {
        const snap = tick()
        if (snap?.phase === 'waiting' && snap.biting) break
        if (elapsed > 30) break
      }
      tick({ actionPressed: true })
      let holding = true
      let snap: FishingSnapshot | null = null
      while (snap?.phase !== 'result' && elapsed < 90) {
        snap = tick({ action: holding })
        if (snap?.phase === 'reeling') {
          if (snap.tension > 0.7) holding = false
          if (snap.tension < 0.3) holding = true
        }
      }
      expect(snap).toMatchObject({ outcome: 'caught' })
      durations.push(elapsed)
    }
    const average = durations.reduce((a, b) => a + b, 0) / durations.length
    // 2026-10-27 第二轮试玩后收线放简单、变快：这个「会玩的」脚本平均约 10 秒一条；
    // 真人找钓点、瞄力度、等咬钩会慢一些，仍落在计划的 15～30 秒附近。
    expect(average).toBeGreaterThan(8)
    expect(average).toBeLessThan(32)
  })

  it('stocks each zone with the planned species and boosts rares on a perfect cast', () => {
    expect(fishingZoneAt(-0.5)).toBe('shallow')
    expect(fishingZoneAt(-2.5)).toBe('shallow')
    expect(fishingZoneAt(-3)).toBe('reef')
    expect(fishingZoneAt(-5)).toBe('drop')
    expect(fishingZoneAt(-7)).toBe('open')
    // 浅滩钓不到蝠鲼。
    for (let r = 0; r < 1; r += 0.01)
      expect(pickSpecies('shallow', true, r).id).not.toBe('manta-ray')
    const count = (perfect: boolean) => {
      let rares = 0
      for (let r = 0; r < 1; r += 0.001)
        if (pickSpecies('open', perfect, r).rarity === 'rare') rares++
      return rares
    }
    expect(count(true)).toBeGreaterThan(count(false))
  })

  it('lists 33 unique species with balanced rarity and multiple choices in every zone', () => {
    // 四片水域里的 33 种（含内容扩充 5 的 5 种清晨 / 黄昏鱼）；钓场独有的鱼（规划 1.14.0）另算。
    const ordinary = FISH_SPECIES.filter((s) => Object.values(s.zones).some((weight) => weight > 0))
    expect(ordinary).toHaveLength(36)
    const by = (rarity: string) => ordinary.filter((s) => s.rarity === rarity).length
    expect([by('common'), by('uncommon'), by('rare')]).toEqual([6, 14, 16])
    for (const zone of ['shallow', 'reef', 'drop', 'open'] as const)
      expect(ordinary.filter((s) => s.zones[zone] > 0).length).toBeGreaterThanOrEqual(3)
    expect(new Set(FISH_SPECIES.map((s) => s.id)).size).toBe(FISH_SPECIES.length)
  })

  it('only hooks the lionfish at night and the sunfish in the rain', () => {
    const caught = (zone: 'reef' | 'open', conditions: { night: boolean; rain: boolean }) => {
      const ids = new Set<string>()
      for (let r = 0; r < 1; r += 0.002) ids.add(pickSpecies(zone, false, r, conditions).id)
      return ids
    }
    expect(caught('reef', { night: false, rain: false }).has('lionfish')).toBe(false)
    expect(caught('reef', { night: true, rain: false }).has('lionfish')).toBe(true)
    expect(caught('open', { night: false, rain: false }).has('ocean-sunfish')).toBe(false)
    expect(caught('open', { night: false, rain: true }).has('ocean-sunfish')).toBe(true)
  })

  it('slows the power bar enough that the green band stays lit for almost half a second', () => {
    const h = atSpot()
    h.pose.x = h.spot.x + 6
    h.step({ actionPressed: true })
    let inside = 0
    for (let t = 0; t < T.powerPeriod; t += FRAME) {
      const snap = h.step()
      if (snap?.phase === 'casting' && snap.power >= snap.idealMin && snap.power <= snap.idealMax)
        inside += FRAME
    }
    // 一趟往返穿过绿段两次。
    expect(inside / 2).toBeGreaterThan(0.4)
  })

  it('gives a head start for striking the moment the float goes under', () => {
    const strike = (delay: number) => {
      const h = atSpot(7)
      perfectCast(h)
      h.until((snap) => snap?.phase === 'waiting' && snap.biting)
      for (let t = 0; t < delay; t += FRAME) h.step()
      return h.step({ actionPressed: true })
    }
    expect(strike(0)).toMatchObject({ phase: 'reeling', strike: 'perfect' })
    expect((strike(0) as { progress: number }).progress).toBeGreaterThan(0.1)
    expect(strike(0.8)).toMatchObject({ phase: 'reeling', strike: 'normal', progress: 0 })
  })

  it('lets the player fight a run by pulling the other way, and punishes pulling along', () => {
    /** 稳着收；`steer` 决定鱼冲时往哪边拉：-1 = 反着拉，1 = 顺着拉，0 = 不拉。 */
    const fight = (seed: number, steer: -1 | 0 | 1) => {
      const h = atSpot(seed)
      perfectCast(h)
      h.until((snap) => snap?.phase === 'waiting' && snap.biting)
      let snap = h.step({ actionPressed: true })
      let holding = true,
        elapsed = 0,
        runs = 0,
        countered = 0
      while (snap?.phase === 'reeling' && elapsed < 90) {
        const run = snap.run
        snap = h.step({ action: holding, steer: (run * steer) as -1 | 0 | 1 })
        elapsed += FRAME
        if (snap?.phase === 'reeling') {
          if (snap.run !== 0) runs++
          if (snap.countering) countered++
          if (snap.tension > 0.7) holding = false
          if (snap.tension < 0.3) holding = true
        }
      }
      return { outcome: (snap as { outcome?: string }).outcome, elapsed, runs, countered }
    }
    // 这几个种子钓到的都是普通性格的鱼（种子 6 曾是蝠鲼：长冲型冲得少；种子 4 现在捞上来的是
    // 漂流瓶，怪东西不挣扎）。
    let exercised = 0
    for (const seed of [2, 5, 8, 9, 10, 11, 12, 13, 14, 15]) {
      const idle = fight(seed, 0),
        countered = fight(seed, -1)
      if (idle.runs === 0 || countered.runs === 0) continue
      exercised++
      expect(idle.countered).toBe(0)
      expect(countered.countered).toBeGreaterThan(0)
      expect(countered.outcome).toBe('caught')
      // 顶住鱼冲的那几下，整条鱼收得更快。
      expect(countered.elapsed).toBeLessThan(idle.elapsed)
      if (exercised === 3) break
    }
    expect(exercised).toBe(3)
  })

  it('drags the float toward the side the fish runs, in screen terms', () => {
    // 种子 5 钓到的是一条会冲的鱼（种子 4 现在捞上来的是漂流瓶）。
    const h = atSpot(5)
    perfectCast(h)
    h.until((snap) => snap?.phase === 'waiting' && snap.biting)
    h.step({ actionPressed: true })
    const view = { rightX: 1, rightZ: 0 }
    let snap: FishingSnapshot | null = null
    for (let t = 0; t < 20; t += FRAME) {
      h.session.update(FRAME, h.pose, { ...NONE, action: false }, view)
      snap = h.session.snapshot()
      if (snap?.phase === 'reeling' && snap.run !== 0) break
    }
    const run = (snap as Extract<FishingSnapshot, { phase: 'reeling' }>).run
    expect(run).not.toBe(0)
    expect(h.session.bobber!.runX).toBe(run)
    // 往左冲时是 -1 × 0 = -0，用近似比较。
    expect(h.session.bobber!.runZ).toBeCloseTo(0)
  })
})
