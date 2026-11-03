import { describe, expect, it } from 'vitest'
import {
  CATCH_PRESENTATION,
  type FishingInput,
  type FishingSnapshot,
} from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import { ARCHIPELAGO_LAYOUT, findIsland, shoreDistance } from '../archipelagoGeometry'
import { archipelagoBerths, isArchipelagoNavigable } from '../archipelagoNavigation'
import {
  FISHING_TUNING as T,
  FISH_CATALOG,
  FISH_SPECIES,
  LAST_BOTTLE_NOTE,
  ODDITIES,
  TREASURES,
  type FishSpecies,
} from './fishingRules'
import { FishingSession } from './fishingSession'
import { FishingSpots, fishingSpotCandidates, seededRandom } from './fishingSpots'
import { treasureSpots } from './fishingTreasures'

const candidates = fishingSpotCandidates(ARCHIPELAGO_LAYOUT)
const spots = treasureSpots(ARCHIPELAGO_LAYOUT)
const FRAME = 1 / 60
const NONE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }
const bottle = ODDITIES.find((item) => item.id === 'drift-bottle')!

function harness(seed = 5) {
  const session = new FishingSession(candidates, seededRandom(seed))
  session.treasureSpots = spots
  const spot = session.spots.active[0]!
  const pose: BoatPose = { x: spot.x + 3, z: spot.z, heading: 0, speed: 0 }
  const step = (input: Partial<FishingInput> = {}) => {
    session.update(FRAME, pose, { ...NONE, ...input })
    return session.snapshot()
  }
  /** 直接从提竿开始收一样东西，按住到底。 */
  const land = (what: FishSpecies) => {
    ;(session as unknown as { phase: unknown }).phase = {
      kind: 'reeling',
      spot,
      landing: { x: spot.x, z: spot.z },
      species: what,
      perfect: false,
      strike: 'normal',
      progress: 0,
      tension: 0,
      run: 0,
      countering: false,
      struggleTimer: what.oddity ? Infinity : 0.6,
      assist: false,
      behavior: what.behavior ?? 'default',
      grace: 0,
      reversals: [],
      holdSeconds: 0,
      releaseSeconds: 0,
      clampSeconds: 0,
    }
    let snap: FishingSnapshot | null = session.snapshot()
    let struggled = false
    for (let t = 0; t < 30 && snap?.phase === 'reeling'; t += FRAME) {
      snap = step({ action: true })
      if (snap?.phase === 'reeling' && snap.run !== 0) struggled = true
    }
    return { snap: snap as Extract<FishingSnapshot, { phase: 'result' }>, struggled }
  }
  /** 开到某处停下，等几帧。 */
  const sailTo = (x: number, z: number) => {
    pose.x = x
    pose.z = z
    let snap: FishingSnapshot | null = null
    for (let i = 0; i < 5; i++) snap = step()
    return snap
  }
  return { session, spot, pose, step, land, sailTo }
}

describe('宝物点（规划 1.13.0 T6a）', () => {
  it('places one treasure by each scenery island, on open water away from the berths', () => {
    expect(spots.map((spot) => spot.treasure.id)).toEqual(TREASURES.map((t) => t.id))
    const berths = archipelagoBerths(ARCHIPELAGO_LAYOUT)
    for (const { treasure, x, z } of spots) {
      expect(isArchipelagoNavigable(ARCHIPELAGO_LAYOUT, x, z)).toBe(true)
      const distance = shoreDistance(findIsland(ARCHIPELAGO_LAYOUT, treasure.island), x, z)
      expect(distance).toBeGreaterThan(0)
      expect(distance).toBeLessThan(20)
      for (const berth of berths) expect(Math.hypot(berth.x - x, berth.z - z)).toBeGreaterThan(8)
    }
    for (const a of spots)
      for (const b of spots) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(20)
  })
})

describe('漂流瓶与怪东西（规划 1.13.0 T6）', () => {
  it('fishes up an oddity on roughly one cast in twenty-five, never touching the fish odds', () => {
    let oddities = 0
    const casts = 4000
    const h = harness(9)
    for (let i = 0; i < casts; i++) {
      ;(h.session as unknown as { phase: unknown }).phase = { kind: 'idle' }
      h.step({ actionPressed: true })
      h.step({ actionPressed: true })
      const phase = (h.session as unknown as { phase: { kind: string; species?: FishSpecies } })
        .phase
      expect(phase.kind).toBe('waiting')
      if (phase.species!.oddity) oddities++
      h.step({ cancelPressed: true })
      h.session.takeCastRecords()
    }
    expect(oddities / casts).toBeGreaterThan(T.oddityChance * 0.7)
    expect(oddities / casts).toBeLessThan(T.oddityChance * 1.3)
  })

  it('reels an oddity in without a struggle, files it apart from the fish and leaves the spot full', () => {
    const h = harness()
    const before = h.spot.fishLeft
    const { snap, struggled } = h.land(ODDITIES.find((item) => item.id === 'old-boot')!)
    expect(struggled).toBe(false)
    expect(snap).toMatchObject({ phase: 'result', outcome: 'caught' })
    expect(snap.catch).toMatchObject({ speciesId: 'old-boot', collection: 'oddities' })
    expect(snap.catch!.note).toBeUndefined()
    expect(h.spot.fishLeft).toBe(before)
    const [record] = h.session.takeCastRecords()
    expect(record).toBeUndefined() // 直接塞进收线阶段的，没有抛竿日志
  })

  it('a drift bottle reveals the next treasure; stopping there finds it', () => {
    const h = harness()
    expect(h.session.revealedTreasures).toHaveLength(0)
    const first = h.land(bottle).snap
    expect(first.catch!.note).toBe(TREASURES[0]!.clue)
    expect(h.session.revealedTreasures.map((s) => s.treasure.id)).toEqual([TREASURES[0]!.id])

    // 举鱼展示期间不打断；演完再开船过去。
    for (let t = 0; t < CATCH_PRESENTATION.duration + 0.2; t += FRAME) h.step()
    // 开船从宝物点旁边经过不算，停下来才算。
    const target = spots[0]!
    h.pose.speed = 3
    expect(h.sailTo(target.x, target.z)?.phase).not.toBe('found')
    h.pose.speed = 0
    const found = h.sailTo(target.x + 1, target.z)
    expect(found).toMatchObject({ phase: 'found', treasureId: TREASURES[0]!.id })
    expect(h.session.takeDiscoveries()).toEqual([TREASURES[0]!.id])
    expect(h.session.takeDiscoveries()).toEqual([])
    expect(h.session.revealedTreasures).toHaveLength(0)

    // 开走：卡片收起。
    h.pose.speed = 2
    expect(h.step()?.phase).not.toBe('found')
  })

  it('lines up clues in order, picks up where the saved progress left off, and ends with a thank-you', () => {
    const h = harness()
    h.session.setTreasureProgress(2, [TREASURES[0]!.id])
    expect(h.session.revealedTreasures.map((s) => s.treasure.id)).toEqual([TREASURES[1]!.id])
    expect(h.land(bottle).snap.catch!.note).toBe(TREASURES[2]!.clue)
    expect(h.session.revealedTreasures.map((s) => s.treasure.id)).toEqual([
      TREASURES[1]!.id,
      TREASURES[2]!.id,
    ])
    h.session.setTreasureProgress(9, TREASURES.map((t) => t.id))
    h.step({ cancelPressed: true })
    expect(h.land(bottle).snap.catch!.note).toBe(LAST_BOTTLE_NOTE)
    expect(h.session.revealedTreasures).toHaveLength(0)
  })

  it('does not interrupt a fight when the boat drifts over a revealed treasure', () => {
    const h = harness()
    h.session.setTreasureProgress(1, [])
    const target = spots[0]!
    h.pose.x = target.x
    h.pose.z = target.z
    // 正在收线：不弹宝物卡片。
    const { snap } = h.land(FISH_SPECIES.find((s) => s.id === 'clownfish')!)
    expect(snap.phase).toBe('result')
    expect(h.session.takeDiscoveries()).toEqual([])
  })

  it('keeps oddities and treasures out of the 28-fish progress, on their own book page', () => {
    const fish = FISH_CATALOG.pages.flatMap((page) => page.entries)
    expect(fish).toHaveLength(28)
    expect(fish.some((entry) => entry.kind)).toBe(false)
    const extras = FISH_CATALOG.extras!.entries
    expect(extras.filter((e) => e.kind === 'oddity').map((e) => e.collection)).toEqual(
      ODDITIES.map(() => 'oddities'),
    )
    expect(extras.filter((e) => e.kind === 'treasure').every((e) => e.emoji)).toBe(true)
    // 收集表的 id 约束：小写字母开头、字母数字和连字符。
    for (const entry of extras) expect(entry.id).toMatch(/^[a-z][a-z0-9-]{0,63}$/)
  })
})

describe('鱼汛（规划 1.13.0 T5）', () => {
  it('never appears in the first minutes, then shows up now and then, one at a time', () => {
    const spotsManager = new FishingSpots(candidates, seededRandom(3))
    let firstAt = Infinity
    let seen = 0
    let lastId = -1
    for (let t = 0; t < 6 * 3600; t += 1) {
      spotsManager.update(1, null)
      const frenzies = spotsManager.active.filter((spot) => spot.kind === 'frenzy')
      expect(frenzies.length).toBeLessThanOrEqual(1)
      const frenzy = frenzies[0]
      if (frenzy) {
        firstAt = Math.min(firstAt, t)
        expect(frenzy.age).toBeLessThanOrEqual(T.frenzyLifetime + 1)
        if (frenzy.id !== lastId) {
          seen++
          lastId = frenzy.id
          expect(frenzy.fishLeft).toBe(T.frenzyFish)
        }
      }
    }
    expect(firstAt).toBeGreaterThanOrEqual(T.frenzyGraceSeconds)
    expect(seen).toBeGreaterThan(2)
  })

  it('bites sooner on a frenzy spot and says so when the boat is ready', () => {
    const wait = (frenzy: boolean) => {
      let total = 0
      for (let seed = 1; seed <= 40; seed++) {
        const h = harness(seed)
        if (frenzy) h.spot.kind = 'frenzy'
        if (seed === 1)
          expect(h.step()).toMatchObject({ phase: 'ready', ...(frenzy ? { frenzy: true } : {}) })
        h.step({ actionPressed: true })
        h.step({ actionPressed: true })
        total += (h.session as unknown as { phase: { biteAt: number } }).phase.biteAt
      }
      return total
    }
    expect(wait(true)).toBeLessThan(wait(false) * 0.75)
  })
})
