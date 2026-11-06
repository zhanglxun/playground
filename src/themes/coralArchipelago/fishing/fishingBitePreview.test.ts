import { describe, expect, it } from 'vitest'
import { type FishingInput, type FishingSnapshot } from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import { ARCHIPELAGO_LAYOUT } from '../archipelagoGeometry'
import {
  FISHING_TUNING as T,
  FISH_SPECIES,
  KEEPSAKES,
  ODDITIES,
  sizeClassOf,
} from './fishingRules'
import { FishingSession } from './fishingSession'
import { fishingSpotCandidates, seededRandom } from './fishingSpots'

const candidates = fishingSpotCandidates(ARCHIPELAGO_LAYOUT)
const FRAME = 1 / 120
const NONE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }
const KIND = { small: 'tap', medium: 'dip', large: 'drag' } as const

/** 抛一竿，看着浮标直到真咬：记下每一下假咬（样子、时长）和真咬窗口的长短。 */
function watchCast(seed: number, spotIndex = 0) {
  const session = new FishingSession(candidates, seededRandom(seed))
  const spot = session.spots.active[spotIndex % session.spots.active.length]!
  const pose: BoatPose = { x: spot.x + 4, z: spot.z, heading: 0, speed: 0 }
  const step = (input: Partial<FishingInput> = {}) => {
    session.update(FRAME, pose, { ...NONE, ...input })
    return session.snapshot()
  }
  step({ actionPressed: true })
  step()
  let snap = step({ actionPressed: true })
  const nibbles: { kind: string; seconds: number; endsAt: number }[] = []
  let t = 0
  while (snap?.phase === 'waiting' && !snap.biting && t < 20) {
    if (snap.nibble) {
      const last = nibbles.at(-1)
      if (last && last.endsAt >= t - FRAME * 1.5) {
        last.seconds += FRAME
        last.endsAt = t
      } else nibbles.push({ kind: snap.nibbleKind!, seconds: FRAME, endsAt: t })
    }
    snap = step()
    t += FRAME
  }
  const biteAt = t
  // 咬钩了：提竿，按住收线、每次鱼冲都顶对，钓上来看是什么鱼。
  snap = step({ actionPressed: true, action: true })
  for (let s = 0; s < 60 && snap?.phase === 'reeling'; s += FRAME)
    snap = step({ action: true, steer: snap.phase === 'reeling' ? ((-snap.run) as -1 | 0 | 1) : 0 })
  const caught = snap?.phase === 'result' ? snap.catch : null
  return { nibbles, biteAt, caught, zone: spot.zone }
}

describe('咬钩预告（规划 1.13.0 T3）', () => {
  it('sorts every species into three size classes with at least five each', () => {
    const counts = { small: 0, medium: 0, large: 0 }
    for (const species of FISH_SPECIES) counts[sizeClassOf(species)]++
    expect(counts.small + counts.medium + counts.large).toBe(FISH_SPECIES.length)
    for (const n of Object.values(counts)) expect(n).toBeGreaterThanOrEqual(5)
  })

  it('previews the fish that is really on the line: nibble shape and count follow its size', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 60; seed++) {
      const { nibbles, caught } = watchCast(seed, seed)
      expect(caught).not.toBeNull()
      // 偶尔钓上来的是怪东西（T6）或小收藏（内容扩充 3）：它们统一走中档预告。
      const species = [...FISH_SPECIES, ...ODDITIES, ...KEEPSAKES].find(
        (s) => s.id === caught!.speciesId,
      )!
      const size = sizeClassOf(species)
      const plan = T.nibbles[size]
      seen.add(size)
      expect(nibbles).toHaveLength(plan.count)
      for (const nibble of nibbles) {
        expect(nibble.kind).toBe(KIND[size])
        expect(nibble.seconds).toBeCloseTo(plan.seconds, 1)
      }
    }
    // 60 竿分散在不同水域，三档都出现过。
    expect(seen).toEqual(new Set(['small', 'medium', 'large']))
  })

  it('keeps every nibble clear of the real bite, and the bite window the same for all sizes', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { nibbles, biteAt } = watchCast(seed, seed)
      const last = nibbles.at(-1)!
      expect(biteAt - last.endsAt).toBeGreaterThan(T.nibbleClearance - 0.05)
    }
    // 真咬窗口：不提竿，量它开着多久。
    for (let seed = 1; seed <= 12; seed++) {
      const session = new FishingSession(candidates, seededRandom(seed))
      const spot = session.spots.active[seed % session.spots.active.length]!
      const pose: BoatPose = { x: spot.x + 4, z: spot.z, heading: 0, speed: 0 }
      const step = (input: Partial<FishingInput> = {}) => {
        session.update(FRAME, pose, { ...NONE, ...input })
        return session.snapshot()
      }
      step({ actionPressed: true })
      step()
      let snap: FishingSnapshot | null = step({ actionPressed: true })
      while (snap?.phase === 'waiting' && !snap.biting) snap = step()
      let open = 0
      while (snap?.phase === 'waiting') {
        open += FRAME
        snap = step()
      }
      expect(open).toBeCloseTo(T.biteWindow, 1)
    }
  })

  it('never previews a big fish in the shallows or on the reef (there are none there)', () => {
    for (const species of FISH_SPECIES)
      if (sizeClassOf(species) === 'large') {
        expect(species.zones.shallow).toBe(0)
        expect(species.zones.reef).toBe(0)
      }
  })
})
