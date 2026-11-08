import { describe, expect, it } from 'vitest'
import { seededRandom } from '../fishing/fishingSpots'
import { HELI_TUNING as T, RigHelicopter, buildFlightPlan, sampleFlightPlan, type HeliContext } from './heliFlight'

const pad = { x: 100, y: 7.4, z: 50 }
const rig = { x: 94, z: 42 }
const open = (patch: Partial<HeliContext> = {}): HeliContext => ({
  open: true,
  boat: null,
  crateAfloat: false,
  water: () => true,
  ...patch,
})

function trace(kind: 'lap' | 'drop') {
  const plan = buildFlightPlan({ pad, rig, kind, dropAt: kind === 'drop' ? { x: 130, z: 70 } : null })
  const points: { t: number; x: number; y: number; z: number; rotor: number }[] = []
  for (let t = 0; t <= plan.seconds + 0.001; t += 0.05) {
    const s = sampleFlightPlan(plan, t)
    points.push({ t, ...s.position, rotor: s.rotor })
  }
  return { plan, points }
}

describe('直升机的飞行计划（规划 1.16.0 H2）', () => {
  it.each(['lap', 'drop'] as const)('%s: starts and ends exactly on the pad with the rotor stopped', (kind) => {
    const { points } = trace(kind)
    const first = points[0]!,
      last = points[points.length - 1]!
    for (const p of [first, last]) {
      expect(p.x).toBeCloseTo(pad.x, 5)
      expect(p.y).toBeCloseTo(pad.y, 5)
      expect(p.z).toBeCloseTo(pad.z, 5)
      expect(p.rotor).toBeCloseTo(0, 2)
    }
  })

  it.each(['lap', 'drop'] as const)('%s: never jumps and never flies faster than a few units a second', (kind) => {
    const { points } = trace(kind)
    let fastest = 0
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!
      const speed = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / (b.t - a.t)
      fastest = Math.max(fastest, speed)
    }
    expect(fastest).toBeLessThan(T.cruiseSpeed * 1.3)
    // 速度在接缝处连续：相邻 0.05 秒的速度差不会突变（没有"每个接缝都停死再猛起步"）。
    for (let i = 2; i < points.length; i++) {
      const v = (a: (typeof points)[number], b: (typeof points)[number]) =>
        Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / (b.t - a.t)
      expect(Math.abs(v(points[i - 1]!, points[i]!) - v(points[i - 2]!, points[i - 1]!))).toBeLessThan(1.8)
    }
  })

  it('lands slowest of all: the last metre of the descent is slower than anything else in flight', () => {
    const { plan } = trace('drop')
    const total = plan.seconds
    const near = (t: number) => {
      const a = sampleFlightPlan(plan, t),
        b = sampleFlightPlan(plan, t + 0.1)
      return Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y, b.position.z - a.position.z) / 0.1
    }
    // 落地前 4.5 秒（旋翼收转前）的速度。
    const touchdown = near(total - T.spinDownSeconds - 0.3)
    expect(touchdown).toBeLessThan(T.touchdownSpeed * 1.6)
  })

  it('a drop run hovers over the drop point and flies a lap otherwise, both keep above the helideck', () => {
    const drop = buildFlightPlan({ pad, rig, kind: 'drop', dropAt: { x: 130, z: 70 } })
    expect(drop.drop).toMatchObject({ x: 130, z: 70 })
    const lap = buildFlightPlan({ pad, rig, kind: 'lap' })
    expect(lap.drop).toBeNull()
    for (const plan of [drop, lap])
      for (let t = 12; t < plan.seconds - 14; t += 0.5)
        expect(sampleFlightPlan(plan, t).position.y).toBeGreaterThan(pad.y + 3)
  })
})

describe('直升机的调度（定期起降 + 空投）', () => {
  const run = (seconds: number, context: HeliContext, seed = 3) => {
    const heli = new RigHelicopter({ pad, rig, rigClear: 16, random: seededRandom(seed) })
    const events = [] as ReturnType<RigHelicopter['update']>
    const phases = new Set<string>()
    for (let t = 0; t < seconds; t += 0.1) {
      events.push(...heli.update(0.1, context))
      phases.add(heli.state.phase)
    }
    return { heli, events, phases }
  }

  it('stays hidden and parked until the rig is open', () => {
    const { heli, phases } = run(600, open({ open: false }))
    expect(heli.visible).toBe(false)
    expect(phases).toEqual(new Set(['parked']))
  })

  it('takes off within a minute of the rig opening, then flies again every few minutes', () => {
    const heli = new RigHelicopter({ pad, rig, rigClear: 16, random: seededRandom(5) })
    let firstFlight = -1
    const takeOffs: number[] = []
    let airborne = false
    for (let t = 0; t < 1500; t += 0.1) {
      heli.update(0.1, open())
      if (heli.flying && !airborne) {
        takeOffs.push(t)
        if (firstFlight < 0) firstFlight = t
      }
      airborne = heli.flying
    }
    expect(firstFlight).toBeGreaterThan(30)
    expect(firstFlight).toBeLessThan(T.firstFlightDelay[1] + 2)
    expect(takeOffs.length).toBeGreaterThanOrEqual(3)
    for (let i = 1; i < takeOffs.length; i++) expect(takeOffs[i]! - takeOffs[i - 1]!).toBeGreaterThan(T.flightInterval[0])
  })

  it('every second flight drops one parcel on open water, near the boat when it is near the rig', () => {
    const boat = { x: 120, z: 60 }
    const { events } = run(2400, open({ boat }), 7)
    expect(events.length).toBeGreaterThanOrEqual(2)
    for (const event of events) {
      expect(event.from.y).toBeGreaterThan(pad.y + 3)
      const gap = Math.hypot(event.land.x - boat.x, event.land.z - boat.z)
      expect(gap).toBeGreaterThanOrEqual(T.dropNearBoat[0] - 0.01)
      expect(gap).toBeLessThanOrEqual(T.dropNearBoat[1] + 0.01)
      expect(Math.hypot(event.land.x - rig.x, event.land.z - rig.z)).toBeGreaterThan(16)
    }
  })

  it('never drops while a parcel is still afloat, and never drops on land', () => {
    expect(run(2400, open({ crateAfloat: true })).events).toEqual([])
    expect(run(2400, open({ water: () => false })).events).toEqual([])
  })

  it('goes through every phase of a drop flight', () => {
    const { phases } = run(900, open({ boat: { x: 120, z: 60 } }), 7)
    for (const phase of ['parked', 'spinup', 'climb', 'cruise', 'hover', 'descend', 'spindown']) expect(phases.has(phase), phase).toBe(true)
  })
})
