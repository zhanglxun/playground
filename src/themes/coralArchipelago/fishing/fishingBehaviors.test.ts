import { describe, expect, it } from 'vitest'
import type { FishingInput, FishingSnapshot } from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import { ARCHIPELAGO_LAYOUT } from '../archipelagoGeometry'
import { FISHING_TUNING as T, FISH_CATALOG, FISH_SPECIES, type FishSpecies } from './fishingRules'
import { FishingSession } from './fishingSession'
import { fishingSpotCandidates, seededRandom } from './fishingSpots'

const candidates = fishingSpotCandidates(ARCHIPELAGO_LAYOUT)
const FRAME = 1 / 60
const NONE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }
type Reeling = Extract<FishingSnapshot, { phase: 'reeling' }>
const species = (id: string) => FISH_SPECIES.find((s) => s.id === id)!

/** 直接从提竿那一刻开始收线（选鱼另有测试），按 `policy` 每帧给输入，记下全过程。 */
function reel(
  fish: FishSpecies,
  seed: number,
  policy: (snap: Reeling, t: number) => Partial<FishingInput>,
  maxSeconds = 60,
) {
  const session = new FishingSession(candidates, seededRandom(seed))
  const spot = session.spots.active[0]!
  const pose: BoatPose = { x: spot.x + 3, z: spot.z, heading: 0, speed: 0 }
  ;(session as unknown as { phase: unknown }).phase = {
    kind: 'reeling',
    spot,
    landing: { x: spot.x, z: spot.z },
    species: fish,
    perfect: false,
    strike: 'normal',
    progress: 0,
    tension: 0,
    run: 0,
    countering: false,
    struggleTimer: 0.6,
    assist: false,
    behavior: fish.behavior ?? 'default',
    grace: 0,
    reversals: [],
    holdSeconds: 0,
    releaseSeconds: 0,
    clampSeconds: 0,
  }
  const trace: Reeling[] = []
  let snap = session.snapshot()
  let t = 0
  while (snap?.phase === 'reeling' && t < maxSeconds) {
    session.update(FRAME, pose, { ...NONE, ...policy(snap, t) })
    t += FRAME
    snap = session.snapshot()
    if (snap?.phase === 'reeling') trace.push(snap)
  }
  return { outcome: snap?.phase === 'result' ? snap.outcome : 'unfinished', trace, seconds: t }
}

/** 一次次的冲：每次冲多久、冲的过程中掉了几次头。 */
function runs(trace: Reeling[]) {
  const out: { seconds: number; reversals: number }[] = []
  let previous = 0
  for (const snap of trace) {
    if (snap.run !== 0 && previous === 0) out.push({ seconds: 0, reversals: 0 })
    if (snap.run !== 0) {
      out.at(-1)!.seconds += FRAME
      if (previous !== 0 && snap.run !== previous) out.at(-1)!.reversals++
    }
    previous = snap.run
  }
  return out
}

/** 像孩子一样顶：看到鱼冲 / 掉头之后要过 `delay` 秒才换到反方向。 */
function lateCounter(delay: number) {
  let seen = 0
  let since = 0
  let steer: -1 | 0 | 1 = 0
  return (snap: Reeling): Partial<FishingInput> => {
    if (snap.run !== seen) {
      seen = snap.run
      since = 0
    } else since += FRAME
    if (since >= delay) steer = (-snap.run || 0) as -1 | 0 | 1
    return { action: true, steer }
  }
}

const holdAndCounter = (snap: Reeling): Partial<FishingInput> => ({
  action: true,
  steer: (-snap.run || 0) as -1 | 0 | 1,
})

describe('鱼的性格（规划 1.13.0 T2）', () => {
  it('gives exactly the pilot species and the wreck-reef fish a behaviour, and their book entries a tip', () => {
    const pilots = FISH_SPECIES.filter((s) => s.behavior).map((s) => [s.id, s.behavior])
    expect(Object.fromEntries(pilots)).toEqual({
      'manta-ray': 'glider',
      octopus: 'clinger',
      'yellowfin-tuna': 'darter',
      'blue-shark': 'heavy',
      // 沉船礁的鱼（规划 1.14.0）：石斑沉重、梭鱼急转、裸胸鳝扒底。
      grouper: 'heavy',
      barracuda: 'darter',
      'moray-eel': 'clinger',
      // 发光湾的灯塔水母：漂着走，一冲就是很长一段。
      'immortal-jelly': 'glider',
      // 发光湾的萤火鱿（内容扩充 4）：喷水掉头。
      'firefly-squid': 'darter',
      // 清晨的大海鲢急转、黄昏的斑点鹰鳐长冲（内容扩充 5）。
      tarpon: 'darter',
      'eagle-ray': 'glider',
      'rig-trevally': 'darter',
      'rig-scorpionfish': 'clinger',
      'rig-lobster': 'clinger',
      'rig-king-crab': 'heavy',
      'box-jellyfish': 'glider',
      'oarfish': 'glider',
      'gulper-eel': 'darter',
      'siphonophore': 'glider',
    })
    const entries = FISH_CATALOG.pages.flatMap((page) => page.entries)
    // 有性格的鱼都有小贴士；没性格的鱼也可以自己写一句（`tip`，内容扩充 4/5）。
    const tipped = new Set(entries.filter((entry) => entry.tip).map((entry) => entry.id))
    for (const [id] of pilots) expect(tipped.has(id as string), id as string).toBe(true)
    for (const entry of entries.filter((item) => item.tip)) {
      const species = FISH_SPECIES.find((s) => s.id === entry.id)!
      expect(Boolean(species.behavior || species.tip), entry.id).toBe(true)
    }
  })

  it('reports the behaviour in the reeling snapshot', () => {
    const { trace } = reel(species('manta-ray'), 1, holdAndCounter, 1)
    expect(trace[0]).toMatchObject({ behavior: 'glider', clamped: false })
    const plain = reel(species('clownfish'), 1, holdAndCounter, 1)
    expect(plain.trace[0]!.behavior).toBe('default')
  })

  it('glider: runs far longer than the same fish without a behaviour, and never turns', () => {
    const manta = species('manta-ray')
    const plain = { ...manta, behavior: undefined }
    const glide: number[] = [],
      normal: number[] = []
    for (let seed = 1; seed <= 30; seed++) {
      for (const run of runs(reel(manta, seed, holdAndCounter).trace)) {
        glide.push(run.seconds)
        expect(run.reversals).toBe(0)
      }
      for (const run of runs(reel(plain, seed, holdAndCounter).trace)) normal.push(run.seconds)
    }
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
    expect(mean(glide)).toBeGreaterThan(mean(normal) * 1.5)
  })

  it('darter: turns at least once in every run', () => {
    let total = 0
    for (let seed = 1; seed <= 30; seed++) {
      const { trace } = reel(species('yellowfin-tuna'), seed, holdAndCounter)
      const all = runs(trace)
      // 收满那一刻还在冲的那一次被截断了，只看完整冲完的。
      if (trace.at(-1)!.run !== 0) all.pop()
      for (const run of all) {
        expect(run.reversals).toBeGreaterThanOrEqual(1)
        expect(run.reversals).toBeLessThanOrEqual(2)
        total++
      }
    }
    expect(total).toBeGreaterThan(20)
  })

  it('heavy: snaps when the player only holds, but not when they push back', () => {
    const shark = species('blue-shark')
    let snapped = 0
    for (let seed = 1; seed <= 30; seed++) {
      if (reel(shark, seed, () => ({ action: true })).outcome === 'snapped') snapped++
      expect(reel(shark, seed, holdAndCounter).outcome).toBe('caught')
    }
    expect(snapped).toBeGreaterThan(20)
  })

  it('clinger: holding on makes it grab the reef and stall; letting go briefly frees it', () => {
    const octopus = species('octopus')
    const c = T.behaviors.clinger
    // 一直按住：过了 clampAfter 秒就扒住，进度停在那里。
    const { trace } = reel(octopus, 3, () => ({ action: true }), c.clampAfter + 1)
    const grabbed = trace.findIndex((snap) => snap.clamped)
    expect(grabbed * FRAME).toBeCloseTo(c.clampAfter, 1)
    const stuck = trace.slice(grabbed, grabbed + 40).map((snap) => snap.progress)
    expect(Math.max(...stuck) - Math.min(...stuck)).toBeLessThan(1e-9)

    // 扒住以后松手 releaseSeconds 秒就松开。
    let releasedAt = -1
    const release = reel(
      octopus,
      3,
      (snap, t) => {
        if (snap.clamped && releasedAt < 0) releasedAt = t
        return { action: releasedAt < 0 }
      },
      c.clampAfter + 1.5,
    )
    const freed = release.trace.findIndex((snap, i) => i * FRAME > releasedAt && !snap.clamped)
    expect(freed * FRAME - releasedAt).toBeCloseTo(c.releaseSeconds, 1)
  })

  it('clinger: just holding wastes time but never snaps the line', () => {
    const octopus = species('octopus')
    for (let seed = 1; seed <= 40; seed++) {
      const { outcome, trace } = reel(octopus, seed, () => ({ action: true }), 30)
      expect(outcome).not.toBe('snapped')
      expect(Math.max(...trace.map((snap) => snap.tension))).toBeLessThan(1)
    }
    // 按一下松一下比死按快。
    const rhythm = (snap: Reeling, t: number): Partial<FishingInput> => ({
      action: t % 1.8 < 1.3,
      steer: (-snap.run || 0) as -1 | 0 | 1,
    })
    let stubborn = 0,
      rhythmic = 0
    for (let seed = 1; seed <= 20; seed++) {
      stubborn += reel(octopus, seed, holdAndCounter).seconds
      rhythmic += reel(octopus, seed, rhythm).seconds
    }
    expect(rhythmic).toBeLessThan(stubborn)
  })

  it('R1 holds for every behaviour even when the child reacts a quarter second late', () => {
    // 所有有性格的鱼（含沉船礁、发光湾、清晨 / 黄昏的新鱼）都要守住。
    for (const id of FISH_SPECIES.filter((s) => s.behavior).map((s) => s.id)) {
      let worst = 0
      for (let seed = 1; seed <= 200; seed++) {
        const { outcome, trace } = reel(species(id), seed, lateCounter(0.25))
        if (outcome !== 'caught') throw new Error(`${id} seed ${seed}: ${outcome}`)
        worst = Math.max(worst, ...trace.map((snap) => snap.tension))
      }
      expect(worst, id).toBeLessThan(0.95)
    }
  })
})
