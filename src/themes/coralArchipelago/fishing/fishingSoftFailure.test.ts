import { describe, expect, it } from 'vitest'
import {
  CATCH_PRESENTATION,
  type FishingInput,
  type FishingSnapshot,
} from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import { ARCHIPELAGO_LAYOUT } from '../archipelagoGeometry'
import {
  FISHING_LOG_REVISION,
  FISHING_TUNING as T,
  FISH_SPECIES,
  sizeClassOf,
  type FishSpecies,
} from './fishingRules'
import { FishingSession } from './fishingSession'
import { fishingSpotCandidates, seededRandom } from './fishingSpots'

const candidates = fishingSpotCandidates(ARCHIPELAGO_LAYOUT)
const FRAME = 1 / 60
const NONE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }

function atSpot(seed = 7) {
  const session = new FishingSession(candidates, seededRandom(seed), () => true, () => 0)
  const spot = session.spots.active[0]!
  const pose: BoatPose = { x: spot.x + 4, z: spot.z, heading: 0, speed: 0 }
  const step = (input: Partial<FishingInput> = {}, seconds = FRAME) => {
    session.update(seconds, pose, { ...NONE, ...input })
    return session.snapshot()
  }
  const until = (predicate: (snap: FishingSnapshot | null) => boolean, maxSeconds = 30) => {
    for (let t = 0; t < maxSeconds; t += FRAME) if (predicate(step())) return true
    return false
  }
  /** 抛一竿（力度条一开始就按，不是完美抛竿），停在等鱼阶段。 */
  const cast = (device: FishingInput['device'] = 'keyboard') => {
    // 钓到鱼的举鱼展示期间按 F 不算数：等它演完。
    until(
      (snap) =>
        snap?.phase === 'ready' ||
        (snap?.phase === 'result' &&
          (snap.outcome !== 'caught' || (snap.elapsed ?? 0) >= CATCH_PRESENTATION.duration)),
    )
    step({ actionPressed: true, device })
    step()
    return step({ actionPressed: true, device })
  }
  /** 咬钩了马上提竿，然后按住收线、每次鱼冲都顶对方向。 */
  const strikeAndFight = () => {
    expect(until((snap) => snap?.phase === 'waiting' && snap.biting)).toBe(true)
    let snap = step({ actionPressed: true, action: true })
    for (let t = 0; t < 60 && snap?.phase === 'reeling'; t += FRAME) {
      const steer = snap.phase === 'reeling' ? ((-snap.run) as -1 | 0 | 1) : 0
      snap = step({ action: true, steer })
    }
    return snap
  }
  /** 一直等到咬钩窗口过去：这一竿「慢了一步」。 */
  const letItGo = () => {
    expect(until((snap) => snap?.phase === 'result')).toBe(true)
    return session.snapshot()
  }
  /** 量这一竿真咬窗口有几秒（不提竿，看着它过去）。 */
  const measureWindow = () => {
    expect(until((snap) => snap?.phase === 'waiting' && snap.biting)).toBe(true)
    let open = FRAME
    while (step()?.phase === 'waiting') open += FRAME
    return open
  }
  return { session, spot, pose, step, until, cast, strikeAndFight, letItGo, measureWindow }
}

describe('挥杆日志（规划 1.13.0 T0）', () => {
  it('writes one record per cast, with the fight summarised, and hands it over once', () => {
    const h = atSpot()
    h.cast()
    const result = h.strikeAndFight()
    expect(result).toMatchObject({ phase: 'result', outcome: 'caught' })
    const [record, ...rest] = h.session.takeCastRecords()
    expect(rest).toHaveLength(0)
    expect(h.session.takeCastRecords()).toHaveLength(0)
    const fish = (result as Extract<FishingSnapshot, { phase: 'result' }>).catch!
    const species = FISH_SPECIES.find((s) => s.id === fish.speciesId)!
    expect(record).toMatchObject({
      revision: FISHING_LOG_REVISION,
      castAt: new Date(0).toISOString(),
      outcome: 'caught',
      zone: h.spot.zone,
      speciesId: fish.speciesId,
      sizeClass: sizeClassOf(species),
      sizeCm: fish.sizeCm,
      unseen: true,
      strike: 'perfect',
      assist: false,
      behavior: null,
      input: 'keyboard',
      progressEnd: 1,
    })
    expect(record!.castPower).toBeGreaterThan(0)
    expect(record!.waitSec).toBeGreaterThan(0)
    expect(record!.reelSec).toBeGreaterThan(1)
    expect(record!.maxTension).toBeGreaterThan(0)
    expect(record!.maxTension).toBeLessThan(1)
    if (record!.struggles! > 0) expect(record!.counteredRatio).toBeGreaterThan(0.8)
    expect(record!.wrongWaySec).toBe(0)
  })

  it('marks casts made at a frenzy spot, so their odds can be read apart from normal spots', () => {
    const normal = atSpot()
    normal.cast()
    normal.letItGo()
    expect(normal.session.takeCastRecords()[0]!.frenzy).toBe(false)

    const frenzy = atSpot()
    frenzy.spot.kind = 'frenzy'
    frenzy.cast()
    frenzy.letItGo()
    expect(frenzy.session.takeCastRecords()[0]!.frenzy).toBe(true)
  })

  it('remembers caught species, so the next record of the same fish is no longer unseen', () => {
    const h = atSpot()
    const seen = new Set<string>()
    // 一个钓点只有 4 条鱼：钓 3 条，钓点还在原地。
    for (let i = 0; i < 3; i++) {
      h.cast()
      expect(h.strikeAndFight()).toMatchObject({ phase: 'result', outcome: 'caught' })
      const [record] = h.session.takeCastRecords()
      expect(record!.unseen).toBe(!seen.has(record!.speciesId!))
      seen.add(record!.speciesId!)
    }
  })

  it('logs giving up while waiting as cancelled, and nothing for a cast that never left the boat', () => {
    const h = atSpot()
    h.step({ actionPressed: true })
    h.step({ cancelPressed: true })
    expect(h.session.takeCastRecords()).toHaveLength(0)

    h.cast('panel')
    h.step({ cancelPressed: true })
    const [record] = h.session.takeCastRecords()
    // 鱼在抛竿时就定了（T3）：放弃了也知道那一竿是什么鱼。
    expect(record).toMatchObject({ outcome: 'cancelled', reelSec: null, strike: null, input: 'panel' })
    expect(record!.speciesId).not.toBeNull()
    expect(record!.sizeClass).not.toBeNull()
  })

  it('logs a fight cut short by leaving the game as cancelled, keeping the species', () => {
    const h = atSpot()
    h.cast()
    expect(h.until((snap) => snap?.phase === 'waiting' && snap.biting)).toBe(true)
    h.step({ actionPressed: true, action: true })
    h.step({ action: true }, 0.5)
    h.session.cancel()
    const [record] = h.session.takeCastRecords()
    expect(record?.outcome).toBe('cancelled')
    expect(record?.speciesId).not.toBeNull()
    expect(record?.reelSec).toBeGreaterThan(0)
  })
})

describe('软失败（规划 1.13.0 T1）', () => {
  it('widens the next bite window after two real failures, and resets after a catch', () => {
    const h = atSpot(11)
    const records = () => h.session.takeCastRecords()
    h.cast()
    const base = h.measureWindow()
    expect(records()[0]).toMatchObject({ outcome: 'missed', assist: false })
    h.cast()
    h.letItGo()
    expect(records()[0]).toMatchObject({ outcome: 'missed', assist: false })

    h.cast()
    const widened = h.measureWindow()
    expect(records()[0]).toMatchObject({ outcome: 'missed', assist: true })
    // 两竿都不是完美抛竿（力度条一开始就按）：窗口差就是保底多给的那一截。
    expect(widened - base).toBeCloseTo(T.assistBiteWindow, 1)

    // 还在保底档：钓到一条之后恢复。
    h.cast()
    expect(h.strikeAndFight()).toMatchObject({ phase: 'result', outcome: 'caught' })
    expect(records()[0]).toMatchObject({ outcome: 'caught', assist: true })
    h.cast()
    expect(h.measureWindow()).toBeCloseTo(base, 1)
    expect(records()[0]!.assist).toBe(false)
  })

  it('does not count striking too early or giving up as a failure', () => {
    const h = atSpot(11)
    for (let i = 0; i < 3; i++) {
      h.cast()
      h.step({ actionPressed: true }) // 还没咬钩就提竿：太早了
      expect(h.session.snapshot()).toMatchObject({ phase: 'result', outcome: 'too-early' })
      h.cast()
      h.step({ cancelPressed: true }) // 等鱼时放弃
    }
    h.cast()
    h.letItGo()
    expect(h.session.takeCastRecords().every((record) => !record.assist)).toBe(true)
  })

  it('shows the escaped fish on a snap, and says "so close" only past the near-miss mark', () => {
    let near = 0,
      far = 0
    for (let seed = 1; seed <= 40 && (near === 0 || far === 0); seed++) {
      const h = atSpot(seed)
      h.cast()
      expect(h.until((snap) => snap?.phase === 'waiting' && snap.biting)).toBe(true)
      let snap = h.step({ actionPressed: true, action: true })
      // 一直按住、每次都顺着鱼拉：迟早断线，断在哪一截取决于这条鱼。
      for (let t = 0; t < 60 && snap?.phase === 'reeling'; t += FRAME)
        snap = h.step({ action: true, steer: snap.phase === 'reeling' ? snap.run : 0 })
      if (snap?.phase !== 'result' || snap.outcome !== 'snapped') continue
      const [record] = h.session.takeCastRecords()
      const species = FISH_SPECIES.find((s) => s.id === record!.speciesId)!
      expect(snap.catch).toBeNull()
      expect(record!.revision).toBe(FISHING_LOG_REVISION)
      expect(snap.escaped).toMatchObject({ look: species.look, rarity: species.rarity })
      expect(snap.escaped!.nearMiss).toBe(record!.progressEnd! >= T.nearMissProgress)
      if (snap.escaped!.nearMiss) near++
      else far++
    }
    expect(near).toBeGreaterThan(0)
    expect(far).toBeGreaterThan(0)
  })

  it('shows who got away after a missed bite too, never as "so close"', () => {
    const h = atSpot()
    h.cast()
    const result = h.letItGo() as Extract<FishingSnapshot, { phase: 'result' }>
    expect(result).toMatchObject({ phase: 'result', outcome: 'missed' })
    const [record] = h.session.takeCastRecords()
    const species = FISH_SPECIES.find((s) => s.id === record!.speciesId)!
    expect(result.escaped).toEqual({ look: species.look, rarity: species.rarity, nearMiss: false })
  })

  it('shows nothing for striking too early: the fish never really bit', () => {
    const h = atSpot()
    h.cast()
    h.step({ actionPressed: true })
    const result = h.session.snapshot() as Extract<FishingSnapshot, { phase: 'result' }>
    expect(result.outcome).toBe('too-early')
    expect(result.escaped).toBeUndefined()
  })
})

/**
 * R1：**顶对方向就不会断线**（规划 1.13.0 §0.4）。光按住不顶，力度大的鱼会断——那是有意
 * 保留的挑战；但只要按住收线、每次鱼冲都往反方向顶（晚一帧反应），28 种鱼一条都不能断。
 */
describe('R1：顶对方向就不会断线', () => {
  function fight(species: FishSpecies, seed: number) {
    const session = new FishingSession(candidates, seededRandom(seed))
    const spot = session.spots.active[0]!
    const pose: BoatPose = { x: spot.x + 3, z: spot.z, heading: 0, speed: 0 }
    // 直接从提竿那一刻开始：选鱼是另一回事，这里只验收线规则。
    ;(session as unknown as { phase: unknown }).phase = {
      kind: 'reeling',
      spot,
      landing: { x: spot.x, z: spot.z },
      species,
      perfect: false,
      strike: 'normal',
      progress: 0,
      tension: 0,
      run: 0,
      countering: false,
      struggleTimer: 0.5,
      assist: false,
      behavior: species.behavior ?? 'default',
      grace: 0,
      reversals: [],
      holdSeconds: 0,
      releaseSeconds: 0,
      clampSeconds: 0,
    }
    let snap = session.snapshot()
    let peak = 0
    for (let t = 0; t < 120 && snap?.phase === 'reeling'; t += FRAME) {
      const steer = (-snap.run) as -1 | 0 | 1
      session.update(FRAME, pose, { ...NONE, action: true, steer })
      snap = session.snapshot()
      if (snap?.phase === 'reeling') peak = Math.max(peak, snap.tension)
    }
    return { outcome: snap?.phase === 'result' ? snap.outcome : 'unfinished', peak }
  }

  it('lands every species when the player holds and counters each run', () => {
    let worst = 0
    for (const species of FISH_SPECIES) {
      for (let seed = 1; seed <= 200; seed++) {
        const { outcome, peak } = fight(species, seed)
        if (outcome !== 'caught') throw new Error(`${species.id} seed ${seed}: ${outcome}`)
        worst = Math.max(worst, peak)
      }
    }
    // 留出余量：最凶的鱼顶住时也离断线有一截。
    expect(worst).toBeLessThan(0.9)
  })
})
