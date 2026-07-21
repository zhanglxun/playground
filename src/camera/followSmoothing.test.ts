import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { smoothFollowPosition } from './followSmoothing'

describe('smoothFollowPosition', () => {
  it('leaves the position unchanged when no time has passed', () => {
    const current = new THREE.Vector3(1, 2, 3)
    const desired = new THREE.Vector3(10, 20, 30)

    const result = smoothFollowPosition(current, desired, 0)

    expect(result.equals(current)).toBe(true)
  })

  it('moves strictly closer to the desired position as time passes', () => {
    const current = new THREE.Vector3(0, 0, 0)
    const desired = new THREE.Vector3(10, 0, 0)

    const afterShort = smoothFollowPosition(current, desired, 0.05)
    const afterLong = smoothFollowPosition(current, desired, 0.3)

    expect(afterShort.distanceTo(desired)).toBeLessThan(current.distanceTo(desired))
    expect(afterLong.distanceTo(desired)).toBeLessThan(afterShort.distanceTo(desired))
  })

  it('never overshoots the desired position', () => {
    const current = new THREE.Vector3(0, 5, -2)
    const desired = new THREE.Vector3(10, 5, -2)

    const result = smoothFollowPosition(current, desired, 50)

    expect(result.distanceTo(desired)).toBeLessThanOrEqual(current.distanceTo(desired))
    expect(result.x).toBeLessThanOrEqual(desired.x)
  })

  it('converges to within a hair of the target after several settling windows', () => {
    const current = new THREE.Vector3(0, 0, 0)
    const desired = new THREE.Vector3(10, 0, 0)

    const result = smoothFollowPosition(current, desired, 3, 0.3)

    expect(result.distanceTo(desired)).toBeLessThan(0.01)
  })

  it('repeated per-frame steps converge toward a moving-then-fixed target', () => {
    let position = new THREE.Vector3(0, 0, 0)
    const desired = new THREE.Vector3(10, 0, 0)
    for (let frame = 0; frame < 120; frame += 1) {
      position = smoothFollowPosition(position, desired, 1 / 60)
    }

    expect(position.distanceTo(desired)).toBeLessThan(0.02)
  })

  it('snaps directly to the desired position when smoothingTimeSeconds is zero', () => {
    const current = new THREE.Vector3(0, 0, 0)
    const desired = new THREE.Vector3(10, 20, 30)

    const result = smoothFollowPosition(current, desired, 0.016, 0)

    expect(result.equals(desired)).toBe(true)
  })
})
