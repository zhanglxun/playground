import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { jadeHousePoint, jadeOverwaterLayout } from './jadePeakOverwater'
import { jadePeakHeight, shapedRadius, shoreDrift } from './jadePeakTerrain'

describe('jade reef and inhabited boardwalk', () => {
  it('has no height jumps or cliff-like slopes across the submerged reef', () => {
    let maximumJump = 0,
      maximumSlope = 0
    for (let i = 0; i < 360; i++) {
      const a = (i * Math.PI) / 180
      const factor = 100 / shapedRadius(Math.cos(a) * 100, Math.sin(a) * 100)
      const height = (r: number) =>
        jadePeakHeight(Math.cos(a) * r * factor, Math.sin(a) * r * factor)
      for (let r = 88 + shoreDrift(a) + 1; r < 240; r += 0.25) {
        maximumJump = Math.max(maximumJump, Math.abs(height(r + 0.001) - height(r - 0.001)))
        maximumSlope = Math.max(
          maximumSlope,
          Math.abs(height(r + 0.25) - height(r)) / (0.25 * factor),
        )
      }
    }
    expect(maximumJump).toBeLessThan(0.005)
    expect(maximumSlope).toBeLessThan(0.7)
  })

  it('connects every house to a zigzag route with room for separate roofs and terraces', () => {
    const { route, houses } = jadeOverwaterLayout()
    expect(houses.length).toBeGreaterThanOrEqual(4)
    const turns = route.slice(1, -1).map((p, i) =>
      p
        .clone()
        .sub(route[i]!)
        .cross(route[i + 2]!.clone().sub(p)),
    )
    expect(turns.some((t) => t > 0)).toBe(true)
    expect(turns.some((t) => t < 0)).toBe(true)
    for (const h of houses) {
      const a = route[h.segment]!,
        b = route[h.segment + 1]!
      expect(h.join.distanceTo(a) + h.join.distanceTo(b)).toBeCloseTo(a.distanceTo(b), 6)
      const entrance = jadeHousePoint(h.center, h.yaw, 0, -2.65)
      const terrace = jadeHousePoint(h.center, h.yaw, 0, 4.25)
      expect(entrance.distanceTo(h.join)).toBeCloseTo(5.35, 6)
      expect(terrace.distanceTo(h.join)).toBeGreaterThan(h.center.distanceTo(h.join))
      for (const u of [-2.4, 2.4])
        for (const v of [-2.3, 4]) {
          const p = jadeHousePoint(h.center, h.yaw, u, v)
          expect(jadePeakHeight(p.x, p.y)).toBeLessThan(0)
        }
      for (const other of houses)
        if (h !== other) expect(h.center.distanceTo(other.center)).toBeGreaterThanOrEqual(10)
    }
  })

  it('uses the same rotation for house parts and access points', () => {
    const center = new THREE.Vector2(12, -7),
      yaw = 1.13
    const point = jadeHousePoint(center, yaw, 2, -3)
    const meshPoint = new THREE.Vector3(2, 0, -3).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    expect(point.x).toBeCloseTo(center.x + meshPoint.x, 10)
    expect(point.y).toBeCloseTo(center.y + meshPoint.z, 10)
  })
})
