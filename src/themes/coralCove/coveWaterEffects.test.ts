import { describe, expect, it } from 'vitest'
import { CoveWakeHistory, createCoveWaterEffects, type CoveWaterEffectsOptions } from './coveWaterEffects'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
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

/** 开 8 秒直线，读尾浪碎片数和船头水花颗数。 */
function run(options: CoveWaterEffectsOptions) {
  const ctx = new LowPolyModelContext(() => 0)
  const root = new THREE.Group()
  const effects = createCoveWaterEffects(ctx, root, { heightAt: () => -3, ...options })
  for (let t = 0; t <= 8; t += 0.05)
    effects.update(t, { x: t * 3, z: 0, heading: Math.PI / 2, speed: 3 })
  const [wake, spray] = root.children as THREE.InstancedMesh[]
  const sides = (wake!.geometry.index?.count ?? 0) / 3
  const result = { wake: wake!.count, spray: spray!.count, sides }
  ctx.dispose()
  return result
}

describe('尾浪省面数的开关', () => {
  it('keeps the original wake when no options are given', () => {
    const plain = run({})
    expect(plain.sides).toBe(7)
    expect(plain.spray).toBe(64)
    // 6 秒历史、每 0.075 秒一个采样、每个 6 片，再加船头 40 个浪脊。
    expect(plain.wake).toBeGreaterThan(400)
  })

  it('thins old foam, simplifies the discs and cuts the spray when asked', () => {
    const plain = run({})
    const player = run({ foamSides: 6, thinAfter: 3 })
    const ferry = run({ foamSides: 6, thinAfter: 3, discsPerSample: 4, sprayDrops: 32 })
    expect(player.sides).toBe(6)
    expect(player.wake).toBeLessThan(plain.wake)
    expect(player.wake).toBeGreaterThan(plain.wake * 0.7)
    expect(player.spray).toBe(64)
    expect(ferry.wake).toBeLessThan(player.wake * 0.8)
    expect(ferry.spray).toBe(32)
    // 面数 = 碎片数 × 每片面数，比原来明显少。
    expect(ferry.wake * ferry.sides + ferry.spray * 20).toBeLessThan(
      (plain.wake * plain.sides + plain.spray * 20) * 0.55,
    )
  })
})
