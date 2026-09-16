import { describe, expect, it } from 'vitest'
import { CoveWakeHistory } from './coveWaterEffects'
import { CORAL_COVE_THEME } from './coralCoveTheme'
import { getCoveNavigation } from './coveNavigation'
import * as THREE from 'three'

describe('actual-path boat foam and live collision integration', () => {
  it('anchors a deforming flag at the bow and stops new spray when stationary', () => {
    const world = CORAL_COVE_THEME.createWorld(CORAL_COVE_THEME.world)
    const flag = world.root.getObjectByName('Fluttering bow pennant') as THREE.Mesh
    expect(flag.position.z).toBeGreaterThan(1)
    const positions = flag.geometry.attributes.position!
    world.update(1)
    const first = Array.from(positions.array)
    world.update(1.2)
    expect(Array.from(positions.array)).not.toEqual(first)
    for (let i = 0; i < positions.count; i++)
      if (positions.getX(i) === 0) expect(positions.getZ(i)).toBe(0)
    const nav = getCoveNavigation(world.root)!
    nav.active = true
    nav.setInput({ stop: true })
    world.update(1.3)
    expect(
      (world.root.getObjectByName('Speed-driven bow droplets') as THREE.InstancedMesh).count,
    ).toBe(0)
    world.dispose()
  })
  it('preserves world positions through a turn and expires after stopping', () => {
    const history = new CoveWakeHistory()
    history.update(0, { x: 10, z: 15, heading: 0, speed: 2 })
    history.update(0.1, { x: 10, z: 15.2, heading: 0, speed: 2 })
    const first = { ...history.samples[0]! }
    history.update(0.2, { x: 10.1, z: 15.3, heading: Math.PI / 2, speed: 2 })
    expect(history.samples[0]).toEqual(first)
    for (let t = 0.3; t < 7; t += 0.1)
      history.update(t, { x: 10.1, z: 15.3, heading: Math.PI / 2, speed: 0 })
    expect(history.samples).toHaveLength(0)
  })
  it('samples consistently across render rates and bounds its pool', () => {
    const sample = (hz: number) => {
      const history = new CoveWakeHistory()
      for (let i = 0; i <= hz * 20; i++)
        history.update(i / hz, { x: i / hz, z: 20, heading: Math.PI / 2, speed: 1 })
      return history.samples
    }
    const a = sample(30),
      b = sample(120)
    expect(a.length).toBeLessThanOrEqual(82)
    expect(a.length).toBe(b.length)
    a.forEach((p, i) => expect(p.x).toBeCloseTo(b[i]!.x, 8))
  })
  it('does not sail through either island or the editable jetty', () => {
    const world = CORAL_COVE_THEME.createWorld(CORAL_COVE_THEME.world)
    const nav = getCoveNavigation(world.root)!
    nav.active = true
    const jetty = world.root.children.find((o) => o.userData.sceneElementId === 'cove-jetty')!
    const origin = jetty.localToWorld(new THREE.Vector3(4, 0, 8))
    Object.assign(nav.pose, {
      x: origin.x,
      z: origin.z,
      heading: jetty.rotation.y - Math.PI / 2,
      speed: 0,
    })
    nav.setInput({ forward: true })
    for (let i = 0; i < 600; i++) world.update(i / 60)
    const local = jetty.worldToLocal(new THREE.Vector3(nav.pose.x, 0, nav.pose.z))
    expect(local.x).toBeGreaterThan(2.7)
    for (const target of [
      { x: 0, z: 0 },
      { x: -34, z: -25 },
    ]) {
      nav.reset()
      nav.setInput({ mouseHeld: true, target })
      for (let i = 600; i < 2400; i++) world.update(i / 60)
      expect(Math.hypot(nav.pose.x - target.x, nav.pose.z - target.z)).toBeGreaterThan(8)
    }
    world.dispose()
  })
})
