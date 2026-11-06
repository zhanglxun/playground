import { describe, expect, it } from 'vitest'
import { findRouteJoin } from '../shared/boatNavigation'
import { ARCHIPELAGO_LAYOUT, shoreDistance } from './archipelagoGeometry'
import {
  ARCHIPELAGO_CRUISE,
  CRUISE_SPEED,
  HARD_BOUNDARY_RADIUS,
  SEA_CENTRE,
  archipelagoBerths,
  createArchipelagoNavigation,
  isArchipelagoNavigable,
} from './archipelagoNavigation'

const layout = ARCHIPELAGO_LAYOUT
const navigable = (x: number, z: number) => isArchipelagoNavigable(layout, x, z)

function run(
  nav: ReturnType<typeof createArchipelagoNavigation>,
  seconds: number,
  check?: () => void,
) {
  for (let i = 0; i < seconds * 60; i++) {
    nav.update(1 / 60)
    check?.()
  }
}

describe('珊瑚群岛航行（阶段 C）', () => {
  it('keeps the whole cruise loop on open water, passing every island without hugging it', () => {
    for (const point of ARCHIPELAGO_CRUISE.points) expect(navigable(point.x, point.z)).toBe(true)
    for (const island of layout.islands) {
      const nearest = Math.min(
        ...ARCHIPELAGO_CRUISE.points.map((p) => shoreDistance(island, p.x, p.z)),
      )
      // 自动巡游是「路过」：每座岛都看得见（离岸 < 45），但不贴岸（> 8）。
      expect(nearest, island.id).toBeLessThan(45)
      expect(nearest, island.id).toBeGreaterThan(8)
    }
  })

  it('gives every island a berth on navigable water close to its shore', () => {
    const berths = archipelagoBerths(layout)
    expect(berths.map((berth) => berth.name)).toHaveLength(6)
    for (const berth of berths) {
      expect(navigable(berth.x, berth.z), berth.name).toBe(true)
      const island = layout.islands.find((candidate) => berth.id === `berth-${candidate.id}`)!
      const distance = shoreDistance(island, berth.x, berth.z)
      expect(distance, berth.name).toBeGreaterThan(1)
      expect(distance, berth.name).toBeLessThan(5)
      // 每个泊位都能接回巡游，停靠后放手不会卡死在岸边。
      expect(
        findRouteJoin(
          berth,
          ARCHIPELAGO_CRUISE.points,
          navigable,
          (x, z) => Math.hypot(x - SEA_CENTRE.x, z - SEA_CENTRE.z) < HARD_BOUNDARY_RADIUS,
        ),
        berth.name,
      ).not.toBeNull()
    }
  })

  it('cruises the archipelago from the home berth without touching land', () => {
    const nav = createArchipelagoNavigation(layout)
    nav.active = true
    const visited = new Set<string>()
    run(nav, 360, () => {
      expect(navigable(nav.pose.x, nav.pose.z)).toBe(true)
      for (const island of layout.islands)
        if (shoreDistance(island, nav.pose.x, nav.pose.z) < 45) visited.add(island.id)
    })
    expect(nav.mode).toBe('cruise')
    expect(visited.size).toBeGreaterThanOrEqual(4)
  })

  it('reaches fishing spots faster by keyboard and pointer, and still brakes on open water', () => {
    for (const input of [{ forward: true }, { mouseHeld: true, target: { x: 0, z: 120 } }]) {
      const nav = createArchipelagoNavigation(layout)
      nav.active = true
      Object.assign(nav.pose, { x: 0, z: 70, heading: 0, speed: 0 })
      nav.setInput(input)
      run(nav, 4, () => expect(navigable(nav.pose.x, nav.pose.z)).toBe(true))
      expect(nav.pose.speed).toBeGreaterThan(4.5)
      expect(nav.pose.z).toBeGreaterThan(82)
      nav.setInput({ stop: true })
      run(nav, 1)
      expect(Math.abs(nav.pose.speed)).toBeLessThan(0.01)
    }
  })

  it('slows and turns the boat back at the soft boundary instead of hitting a wall', () => {
    const nav = createArchipelagoNavigation(layout)
    nav.active = true
    // 从南岸外开足马力朝外海直冲。
    Object.assign(nav.pose, { x: 0, z: 110, heading: 0, speed: 0 })
    nav.setInput({ forward: true })
    let farthest = 0
    run(nav, 120, () => {
      farthest = Math.max(
        farthest,
        Math.hypot(nav.pose.x - SEA_CENTRE.x, nav.pose.z - SEA_CENTRE.z),
      )
    })
    expect(farthest).toBeLessThan(HARD_BOUNDARY_RADIUS)
    expect(farthest).toBeGreaterThan(130)
    // 被带着转回来，最后在往回开。
    const outward =
      Math.sin(nav.pose.heading) * (nav.pose.x - SEA_CENTRE.x) +
      Math.cos(nav.pose.heading) * (nav.pose.z - SEA_CENTRE.z)
    expect(outward).toBeLessThan(0)
  })

  it('docks with Enter near a berth, holds there, and leaves when driven again', () => {
    const nav = createArchipelagoNavigation(layout)
    nav.active = true
    const berth = archipelagoBerths(layout).find((candidate) => candidate.name === '椰冠岛')!
    Object.assign(nav.pose, { x: berth.x + 3, z: berth.z + 1, heading: 0, speed: 0 })
    nav.setInput({ stop: true })
    run(nav, 1)
    expect(nav.nearbyBerth?.name).toBe('椰冠岛')
    nav.setInput({ dock: true })
    run(nav, 1 / 60)
    nav.clearInput()
    expect(nav.mode).toBe('docked')
    run(nav, 20)
    // 停靠后不会因为闲置 8 秒被巡游带走。
    expect(nav.mode).toBe('docked')
    expect(Math.hypot(nav.pose.x - berth.x, nav.pose.z - berth.z)).toBeLessThan(0.05)
    nav.setInput({ forward: true })
    run(nav, 2)
    expect(nav.mode).toBe('manual')
    expect(nav.dockedBerth).toBeNull()
  })

  it('does not offer docking while racing past a berth', () => {
    const nav = createArchipelagoNavigation(layout)
    nav.active = true
    const berth = archipelagoBerths(layout)[0]!
    Object.assign(nav.pose, { x: berth.x, z: berth.z, heading: berth.heading, speed: 3.4 })
    nav.setInput({ forward: true })
    run(nav, 1 / 60)
    expect(nav.nearbyBerth).toBeNull()
  })

  it('moves the unpiloted preview boat along the same loop at cruise speed', () => {
    for (let t = 0; t < ARCHIPELAGO_CRUISE.length / CRUISE_SPEED; t += 7) {
      const pose = ARCHIPELAGO_CRUISE.poseAt(t, CRUISE_SPEED)
      expect(navigable(pose.x, pose.z)).toBe(true)
    }
  })

  it('goes faster while Shift is held and falls back to the normal speed when it is released', () => {
    const topSpeed = (boost: boolean) => {
      const nav = createArchipelagoNavigation(layout)
      nav.active = true
      Object.assign(nav.pose, { x: 0, z: 70, heading: 0, speed: 0 })
      // 往开阔水面开几秒，到最高速。
      nav.setInput({ forward: true, boost })
      run(nav, 4)
      return nav.pose.speed
    }
    const normal = topSpeed(false)
    const boosted = topSpeed(true)
    expect(normal).toBeCloseTo(7, 0)
    expect(boosted).toBeGreaterThan(normal * 1.5)
    expect(boosted).toBeLessThan(normal * 1.9)
  })
})
