import { describe, expect, it } from 'vitest'

import {
  JET_SKI_CRUISE_SPEED,
  SEAPLANE_CRUISE_SPEED,
  jetSkiSlalomCycleSeconds,
  jetSkiSlalomPose,
  seaplaneCircuitCycleSeconds,
  seaplaneCircuitPose,
  towParasailCycleSeconds,
  towParasailPose,
} from './waterCraftMotion'

// 航道原点在岛心外约 110：绕岛半径取离水点再往外 10。
const SEAPLANE = {
  laneLength: 27,
  restY: -3.1,
  cruiseY: 13,
  orbitX: 0,
  orbitZ: -110,
  orbitRadius: 136,
}
const TOW = { turnRadius: 9, farZ: 24.5, nearZ: 12, restY: -3, sailHeight: 14, towLength: 15 }
const SLALOM = { centerZ: 9.7, radiusX: 5.5, radiusZ: 8.2, restY: -3 }

function angleGap(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return Math.abs(d)
}

/** 走一整圈，返回每步的位移速度、航向跳变与下沉率。 */
function trace<P extends { x: number; y: number; z: number; headingRadians: number }>(
  pose: (t: number) => P,
  cycle: number,
  dt = 1 / 60,
) {
  const speeds: number[] = []
  const sinks: number[] = []
  let maxHeadingJump = 0
  let maxStep = 0
  let previous = pose(0)
  for (let t = dt; t <= cycle + 1e-9; t += dt) {
    const current = pose(t)
    const step = Math.hypot(current.x - previous.x, current.y - previous.y, current.z - previous.z)
    maxStep = Math.max(maxStep, step)
    speeds.push(step / dt)
    sinks.push((previous.y - current.y) / dt)
    // 只在真正移动时比较航向：停靠点掉头本身就是原地转。
    if (step > 1e-4)
      maxHeadingJump = Math.max(
        maxHeadingJump,
        angleGap(current.headingRadians, previous.headingRadians),
      )
    previous = current
  }
  return { speeds, sinks, maxHeadingJump, maxStep }
}

describe('水上飞机航线', () => {
  it('周期由航线长度派生：航程放大，周期变长而不是飞得更快', () => {
    const small = seaplaneCircuitCycleSeconds({ ...SEAPLANE, orbitZ: -40, orbitRadius: 66 })
    const large = seaplaneCircuitCycleSeconds(SEAPLANE)
    expect(large).toBeGreaterThan(small)
  })

  it('每个接缝位置与航向都连续——没有双翼机那种进近急转', () => {
    const cycle = seaplaneCircuitCycleSeconds(SEAPLANE)
    const { maxHeadingJump, maxStep } = trace((t) => seaplaneCircuitPose(t, SEAPLANE), cycle)
    expect(maxStep).toBeLessThan((SEAPLANE_CRUISE_SPEED * 1.3) / 60)
    // 60fps 下一帧转过的角度：最急的是半圈与 S 弯，远小于 5°。
    expect(maxHeadingJump).toBeLessThan(0.08)
  })

  it('下沉率不超过巡航速度的一半，触水时近乎平飘', () => {
    const cycle = seaplaneCircuitCycleSeconds(SEAPLANE)
    const { sinks } = trace((t) => seaplaneCircuitPose(t, SEAPLANE), cycle)
    expect(Math.max(...sinks)).toBeLessThan(SEAPLANE_CRUISE_SPEED / 2)
  })

  it('一圈的首尾都停在停靠点，一圈之内离开过水面并回到水面', () => {
    const cycle = seaplaneCircuitCycleSeconds(SEAPLANE)
    const start = seaplaneCircuitPose(0, SEAPLANE)
    const end = seaplaneCircuitPose(cycle - 1e-6, SEAPLANE)
    expect(Math.hypot(start.x, start.z)).toBeLessThan(1e-6)
    expect(Math.hypot(end.x, end.z)).toBeLessThan(1e-3)
    expect(start.y).toBe(SEAPLANE.restY)
    let highest = -Infinity
    for (let t = 0; t < cycle; t += 0.5)
      highest = Math.max(highest, seaplaneCircuitPose(t, SEAPLANE).y)
    expect(highest).toBeCloseTo(SEAPLANE.cruiseY, 5)
  })

  it('空中绕岛一整圈：离圆心的距离稳定在绕行半径附近，扫过的方位角接近 360°', () => {
    const cycle = seaplaneCircuitCycleSeconds(SEAPLANE)
    let swept = 0
    let previous: number | null = null
    for (let t = 0; t < cycle; t += 0.5) {
      const pose = seaplaneCircuitPose(t, SEAPLANE)
      if (pose.y < SEAPLANE.cruiseY - 0.01) continue
      const radius = Math.hypot(pose.x - SEAPLANE.orbitX, pose.z - SEAPLANE.orbitZ)
      expect(Math.abs(radius - SEAPLANE.orbitRadius), `t=${t}`).toBeLessThan(20)
      const angle = Math.atan2(pose.z - SEAPLANE.orbitZ, pose.x - SEAPLANE.orbitX)
      if (previous !== null) swept += angleGap(angle, previous)
      previous = angle
    }
    expect(swept).toBeGreaterThan(Math.PI * 1.6)
  })
})

describe('摩托艇拖曳伞', () => {
  it('停靠时伞收在艇尾，外海段完全放出，回到停靠点时又收回', () => {
    const cycle = towParasailCycleSeconds(TOW)
    expect(towParasailPose(0, TOW).deploy).toBe(0)
    expect(towParasailPose(cycle - 1e-6, TOW).deploy).toBeLessThan(0.02)
    let peak = 0
    for (let t = 0; t < cycle; t += 0.25) peak = Math.max(peak, towParasailPose(t, TOW).deploy)
    expect(peak).toBeCloseTo(1, 5)
  })

  it('艇的位置与航向连续，伞始终落后于艇', () => {
    const cycle = towParasailCycleSeconds(TOW)
    const boat = trace((t) => {
      const pose = towParasailPose(t, TOW)
      return { ...pose.boat }
    }, cycle)
    expect(boat.maxHeadingJump).toBeLessThan(0.08)
    for (let t = 6; t < cycle - 6; t += 0.5) {
      const pose = towParasailPose(t, TOW)
      if (pose.deploy < 0.9) continue
      // 伞在艇后方：从艇指向伞的水平向量与艇头朝向相反。
      const dx = pose.sail.x - pose.boat.x
      const dz = pose.sail.z - pose.boat.z
      const forward =
        dx * Math.sin(pose.boat.headingRadians) + dz * Math.cos(pose.boat.headingRadians)
      expect(forward, `t=${t}`).toBeLessThan(0.5)
      expect(pose.sail.y - pose.boat.y).toBeGreaterThan(TOW.sailHeight * 0.85)
    }
  })

  it('艇的轨迹整条落在航道的 -X 一侧与前方', () => {
    const cycle = towParasailCycleSeconds(TOW)
    for (let t = 0; t < cycle; t += 0.25) {
      const { boat } = towParasailPose(t, TOW)
      expect(boat.x).toBeLessThanOrEqual(1e-6)
      expect(boat.x).toBeGreaterThanOrEqual(-2 * TOW.turnRadius - 1e-6)
      expect(boat.z).toBeGreaterThanOrEqual(-1e-6)
      expect(boat.z).toBeLessThanOrEqual(TOW.farZ + TOW.turnRadius + 1e-6)
    }
  })

  it('伞慢慢升起、在高空停留大半程、再慢慢降回', () => {
    const cycle = towParasailCycleSeconds(TOW)
    let aloft = 0
    let maxRise = 0
    let previous = towParasailPose(0, TOW).sail.y
    for (let t = 0.1; t < cycle; t += 0.1) {
      const pose = towParasailPose(t, TOW)
      if (pose.deploy > 0.95) aloft += 0.1
      maxRise = Math.max(maxRise, Math.abs(pose.sail.y - previous) / 0.1)
      previous = pose.sail.y
    }
    expect(cycle).toBeGreaterThan(35)
    expect(aloft / cycle).toBeGreaterThan(0.3)
    // 升降速度：14 高的伞，每秒升降不超过 2.5。
    expect(maxRise).toBeLessThan(2.5)
  })
})

describe('水上摩托 "8" 字', () => {
  it('三台按 1/3 错开时互不相撞', () => {
    const cycle = jetSkiSlalomCycleSeconds(SLALOM)
    let closest = Infinity
    for (let t = 0; t < cycle; t += 0.05) {
      const poses = [0, 1 / 3, 2 / 3].map((phase) => jetSkiSlalomPose(t, SLALOM, phase))
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++)
          closest = Math.min(
            closest,
            Math.hypot(poses[i]!.x - poses[j]!.x, poses[i]!.z - poses[j]!.z),
          )
    }
    // 艇长 2.3：中心距 3 以上才不会重叠。
    expect(closest).toBeGreaterThan(3)
  })

  it('匀速：一圈里的速度波动很小', () => {
    const cycle = jetSkiSlalomCycleSeconds(SLALOM)
    const { speeds } = trace((t) => jetSkiSlalomPose(t, { ...SLALOM }, 0), cycle)
    const planar = speeds.map((speed) => speed)
    const mean = planar.reduce((a, b) => a + b, 0) / planar.length
    expect(mean).toBeGreaterThan(JET_SKI_CRUISE_SPEED * 0.9)
    // 竖向颠簸也计入了位移，峰值/均值留一点余量。
    expect(Math.max(...planar) / mean).toBeLessThan(1.2)
  })
})
