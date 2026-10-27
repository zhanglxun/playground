import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import type { Vec3 } from '../shared/lowPolyModelContext'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { ARCHIPELAGO_LAYOUT as layout, archipelagoHeight, findIsland } from './archipelagoGeometry'
import {
  BOOBY_CYCLE,
  COMMUTE_PERIOD,
  SCHOOL_TUNING,
  birdPerches,
  boobyFlight,
  colonyCircle,
  colonyFlight,
  colonyFlightDuration,
  commuterFlight,
  createArchipelagoEcology,
  schoolHomes,
  stepSchool,
  TERN_COUNT,
  ternFlight,
  type FishSchool,
} from './archipelagoEcology'

const FRAME = 1 / 60
const heightAt = (x: number, z: number) => archipelagoHeight(layout, x, z)

/** 逐帧采样一条航线：每帧走的距离有上限（不瞬移），相邻两帧的步长变化不突兀（速度连续）。 */
function expectSmooth(
  sample: (t: number) => readonly number[],
  from: number,
  to: number,
  impact: (t: number) => boolean = () => false,
) {
  let previous = [...sample(from)],
    previousStep = -1
  for (let t = from + FRAME; t <= to; t += FRAME) {
    const p = sample(t)
    const step = Math.hypot(p[0]! - previous[0]!, p[1]! - previous[1]!, p[2]! - previous[2]!)
    expect(step).toBeLessThan(0.6)
    // 速度跳变：相邻两帧的位移差不超过一个小量（加速度有界）。`impact` 是故意的急停（扎进水里）。
    if (previousStep >= 0 && !impact(t)) expect(Math.abs(step - previousStep)).toBeLessThan(0.05)
    previousStep = step
    previous = [...p]
  }
}

describe('珊瑚群岛生态（阶段 F）', () => {
  it('never sinks a colony bird into the island while taking off, circling or landing', () => {
    birdPerches(layout).forEach((perch, i) => {
      const at: Vec3 = [perch.x, perch.y + 0.2, perch.z]
      const seed = (i * 0.37) % 1
      for (let s = 0; s <= colonyFlightDuration(seed); s += 0.05) {
        const [x, y, z] = colonyFlight(at, centre, seed, s)!
        expect(y! - Math.max(0, heightAt(x!, z!)), `${perch.species} ${i} @${s}`).toBeGreaterThan(
          0.1,
        )
      }
    })
  })

  it('keeps the tern flock skimming over water, never flying into either island', () => {
    for (let i = 0; i < TERN_COUNT; i++)
      for (let t = 0; t < 60; t += 0.1) {
        const [x, y, z] = ternFlight(i, t, heightAt)
        // 大部分时间在水面上贴水飞；任何时候都比地面（或水面）高出一截。
        expect(y! - Math.max(0, heightAt(x!, z!))).toBeGreaterThan(0.6)
        expect(heightAt(x!, z!)).toBeLessThan(0)
      }
    expectSmooth((t) => ternFlight(0, t, heightAt), 0, 30)
  })

  const centre = findIsland(layout, 'bird').center

  it('flies a startled bird on one continuous path: take off, circle the island, land back', () => {
    for (const perch of birdPerches(layout).slice(0, 4)) {
      const at: Vec3 = [perch.x, perch.y + 0.2, perch.z]
      const seed = 0.37
      const total = colonyFlightDuration(seed)
      expectSmooth((s) => colonyFlight(at, centre, seed, s)!, 0, total)
      expect(colonyFlight(at, centre, seed, 0)).toEqual([...at])
      const end = colonyFlight(at, centre, seed, total)!
      expect(Math.hypot(end[0]! - at[0], end[2]! - at[2])).toBeLessThan(1e-6)
      expect(colonyFlight(at, centre, seed, total + 0.1)).toBeNull()
      // 中段确实在绕岛飞，而且飞得比岛高。
      const circle = colonyCircle(centre, seed)
      const mid = colonyFlight(at, centre, seed, total / 2)!
      expect(Math.hypot(mid[0]! - centre[0], mid[2]! - centre[1])).toBeCloseTo(circle.radius, 0)
      expect(mid[1]).toBeGreaterThan(3)
    }
  })

  it('perches every colony bird on dry land of the bird island, five species in all', () => {
    const perches = birdPerches(layout)
    expect(new Set(perches.map((p) => p.species))).toEqual(new Set(['gull', 'pelican', 'booby']))
    for (const perch of perches) expect(perch.y).toBeGreaterThan(0)
    const ecology = createArchipelagoEcology(
      new LowPolyModelContext(heightAt),
      new THREE.Group(),
      layout,
    )
    expect(ecology.group.userData.species).toEqual(
      expect.arrayContaining(['gull', 'booby', 'frigatebird', 'tern', 'pelican']),
    )
    ecology.dispose()
  })

  it('commutes between islands without teleporting, resting at both ends', () => {
    const home: Vec3 = [20, 1, -75]
    const targets: Vec3[] = [
      [60, 0.5, -60],
      [-10, 0.8, 60],
      [42, 0.12, -40],
    ]
    for (const seed of [0.1, 0.6]) {
      expectSmooth((t) => commuterSample(home, targets, seed, t), 0, COMMUTE_PERIOD * 3)
    }
  })

  it('dives the booby into the water and climbs back onto its circle every cycle', () => {
    const circle = { cx: 0, cz: 0, radius: 7, height: 7, omega: 0.5 }
    const target: [number, number] = [3, 2]
    const sample = (t: number) => {
      const out = [0, 0, 0]
      boobyFlight(circle, 0.3, t, target, out)
      return out
    }
    // 跨三个周期的接缝都连续（俯冲那一下最快，步长上限放宽到每帧 0.6）。
    const splashing = (t: number) => {
      const s = (t + 0.3 * BOOBY_CYCLE.period) % BOOBY_CYCLE.period
      return Math.abs(s - BOOBY_CYCLE.splash) < FRAME * 2.5
    }
    expectSmooth(sample, 0, BOOBY_CYCLE.period * 3, splashing)
    let reachedWater = false
    for (let t = 0; t < BOOBY_CYCLE.period; t += FRAME) {
      const out = [0, 0, 0]
      if (boobyFlight(circle, 0.3, t, target, out).stage === 'float') {
        reachedWater = true
        expect(out[1]).toBeLessThan(0.2)
        expect(Math.hypot(out[0]! - 3, out[2]! - 2)).toBeLessThan(1e-6)
      }
    }
    expect(reachedWater).toBe(true)
  })

  it('scatters a whole fish school away from the boat in an arc, then regroups at home', () => {
    for (const [hx, hz] of schoolHomes(layout)) {
      expect(heightAt(hx, hz)).toBeLessThan(-1.5)
      const school: FishSchool = {
        homeX: hx,
        homeZ: hz,
        x: hx,
        z: hz,
        vx: 0,
        vz: 0,
        heading: 0,
        flee: 0,
        turn: 0,
        seed: 0.4,
      }
      const boat = { x: hx + 3, z: hz, heading: -Math.PI / 2 }
      let t = 0
      stepSchool(school, FRAME, t, boat, heightAt)
      expect(school.flee).toBeGreaterThan(0)
      for (; t < SCHOOL_TUNING.fleeSeconds; t += FRAME) {
        stepSchool(school, FRAME, t, null, heightAt)
        expect(heightAt(school.x, school.z)).toBeLessThan(-1)
      }
      // 背后是岛的时候逃不远（沿等深线转开），但一定比受惊时离船更远。
      expect(Math.hypot(school.x - boat.x, school.z - boat.z)).toBeGreaterThan(4)
      for (; t < 60; t += FRAME) stepSchool(school, FRAME, t, null, heightAt)
      expect(Math.hypot(school.x - hx, school.z - hz)).toBeLessThan(SCHOOL_TUNING.wander + 2.5)
    }
  })

  it('lifts the bird-island colony into the air when the boat sails up', () => {
    const ctx = new LowPolyModelContext(heightAt)
    const ecology = createArchipelagoEcology(ctx, new THREE.Group(), layout)
    const island = findIsland(layout, 'bird')
    const highest = () => {
      const mesh = ecology.group.children[0] as THREE.InstancedMesh
      const m = new THREE.Matrix4(),
        p = new THREE.Vector3()
      let airborne = 0
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m)
        p.setFromMatrixPosition(m)
        // 只数鸟岛附近、低于军舰鸟高度的零件。
        if (Math.hypot(p.x - island.center[0], p.z - island.center[1]) < 30 && p.y > 3 && p.y < 11)
          airborne++
      }
      return airborne
    }
    const far = { x: -60, z: 60, heading: 0, speed: 0 }
    for (let t = 1; t < 5; t += FRAME) ecology.update(t, far, true)
    const before = highest()
    const near = { x: island.center[0] + 22, z: island.center[1], heading: 0, speed: 0 }
    for (let t = 5; t < 9; t += FRAME) ecology.update(t, near, true)
    expect(highest()).toBeGreaterThan(before + 20)
    // 船开走后，整群落回岛上。
    for (let t = 9; t < 40; t += FRAME) ecology.update(t, far, true)
    expect(highest()).toBeLessThanOrEqual(before + 4)
    ecology.dispose()
    ctx.dispose()
  })
})

function commuterSample(home: Vec3, targets: Vec3[], seed: number, t: number) {
  const out = [0, 0, 0]
  commuterFlight(home, targets, seed, t, out)
  return out
}
