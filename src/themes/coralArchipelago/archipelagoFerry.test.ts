import { describe, expect, it } from 'vitest'
import { ARCHIPELAGO_LAYOUT as layout } from './archipelagoGeometry'
import { archipelagoFerries, dockSide, ferryPose, FERRY_DWELL } from './archipelagoFerry'
import { archipelagoBerths, isArchipelagoNavigable } from './archipelagoNavigation'
import { jettyFor, toJettyLocal } from './archipelagoJetties'

describe('珊瑚群岛渡轮', () => {
  it('runs a ferry from the build island to the reef rocks and to the lookout', () => {
    expect(archipelagoFerries(layout).map((ferry) => ferry.island)).toEqual([
      'reef-rocks',
      'lookout',
    ])
  })

  it('stays on navigable water along the whole route', () => {
    for (const ferry of archipelagoFerries(layout)) {
      expect(ferry.route.length).toBeGreaterThanOrEqual(2)
      for (let i = 1; i < ferry.route.length; i++) {
        const [ax, az] = ferry.route[i - 1]!,
          [bx, bz] = ferry.route[i]!
        const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5)
        for (let k = 0; k <= steps; k++)
          expect(
            isArchipelagoNavigable(
              layout,
              ax + ((bx - ax) * k) / steps,
              az + ((bz - az) * k) / steps,
            ),
          ).toBe(true)
      }
      // 一趟大约半分钟到一分钟：看得见船在走，游客也不至于等太久。
      expect(ferry.seconds).toBeGreaterThan(15)
      expect(ferry.seconds).toBeLessThan(60)
    }
  })

  it('docks on the other side of each jetty from the boat berth', () => {
    const berths = archipelagoBerths(layout)
    for (const id of ['build', 'reef-rocks', 'lookout'] as const) {
      const jetty = jettyFor(layout, id)!
      const berth = berths.find((candidate) => candidate.id === `berth-${id}`)!
      const [berthSide] = toJettyLocal(jetty, berth.x, berth.z)
      expect(Math.sign(dockSide(jetty))).toBe(-Math.sign(berthSide))
    }
  })

  it('shuttles back and forth without jumping, resting at each end', () => {
    for (const ferry of archipelagoFerries(layout)) {
      const period = 2 * (ferry.seconds + FERRY_DWELL)
      let previous = ferryPose(ferry, 0)
      expect(previous.docked).toBe(true)
      for (let t = 0.05; t < period * 2; t += 0.05) {
        const pose = ferryPose(ferry, t)
        expect(Math.hypot(pose.x - previous.x, pose.z - previous.z)).toBeLessThan(0.6)
        previous = pose
      }
      const far = ferryPose(ferry, FERRY_DWELL + ferry.seconds + 1)
      const [ex, ez] = ferry.route[ferry.route.length - 1]!
      expect(far.docked).toBe(true)
      expect(Math.hypot(far.x - ex, far.z - ez)).toBeLessThan(1e-6)
    }
  })
})
