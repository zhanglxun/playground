import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { summarizeSceneCost } from '../../../rendering/sceneCost'
import { getBoatFishing } from '../../shared/boatFishing'
import { CORAL_ARCHIPELAGO_THEME } from '../coralArchipelagoTheme'
import { CHART_PIECES, TREASURES } from './fishingRules'
import type { FishingSession } from './fishingSession'
import { wreckGeometry } from './groundScenery'

const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position!.count) / 3

describe('沉船礁的布景（规划 1.14.0 A1）', () => {
  it('stays inside the 3,000-triangle ground budget, as one mesh with vertex colours', () => {
    const geometry = wreckGeometry(-7)
    expect(triangles(geometry)).toBeLessThanOrEqual(3000)
    expect(triangles(geometry)).toBeGreaterThan(800)
    expect(geometry.getAttribute('color')).toBeDefined()
    expect([...geometry.attributes.position!.array].every(Number.isFinite)).toBe(true)
  })

  it('puts a mast above the sea and the hull under it, resting on the sea mount', () => {
    const geometry = wreckGeometry(-7)
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    // 桅杆戳出水面好几个单位，海山的底就是海床。
    expect(box.max.y).toBeGreaterThan(3)
    expect(box.min.y).toBeCloseTo(-7, 1)
    // 整个布景圈在钓场半径里（钓点一圈半径 7，船不超出）。
    expect(Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z)).toBeLessThan(11)
  })

  it('shows only once the ground is open, and then still fits the whole-world budget', () => {
    const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
    const fishing = getBoatFishing(world.root) as unknown as FishingSession
    const scenery = world.root.getObjectByName('Ground · 沉船礁') as THREE.Mesh
    expect(scenery).toBeDefined()
    world.update(1)
    expect(scenery.visible).toBe(false)
    const before = summarizeSceneCost(world.root)

    const done = [...TREASURES, ...CHART_PIECES.filter((piece) => piece.ground === 'wreck')].map((item) => item.id)
    fishing.setTreasureProgress(30, done)
    world.update(2)
    expect(scenery.visible).toBe(true)
    // 发光湾还没开：它没有布景，也不能顺带显示。
    const after = summarizeSceneCost(world.root)
    expect(after.drawCalls - before.drawCalls).toBeLessThanOrEqual(2)
    expect(after.triangles - before.triangles).toBeLessThanOrEqual(3000)
    expect(after.drawCalls).toBeLessThanOrEqual(120)
    expect(after.triangles).toBeLessThanOrEqual(400_000)
    expect(after.materials).toBeLessThanOrEqual(28)
    world.dispose()
  })
})

describe('发光湾的布景（规划 1.14.0 A2）', () => {
  const unlockAll = (fishing: FishingSession) =>
    fishing.setTreasureProgress(40, [...TREASURES, ...CHART_PIECES].map((item) => item.id))

  const open = (night: boolean) => {
    const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
    world.root.userData.worldAmbient = { daylight: night ? 0 : 1, rain: 0 }
    const fishing = getBoatFishing(world.root) as unknown as FishingSession
    unlockAll(fishing)
    return { world, fishing }
  }
  const frames = (world: { update(t: number): void }, fishing: FishingSession, seconds: number) => {
    const pose = { x: 0, z: 0, heading: 0, speed: 0 }
    for (let t = 0; t < seconds; t += 0.25) {
      fishing.update(0.25, pose, { action: false, actionPressed: false, cancelPressed: false })
      world.update(t)
    }
  }

  it('lights the water only at night, and only once the ground is unlocked', () => {
    const day = open(false)
    frames(day.world, day.fishing, 3)
    const dayBay = day.world.root.getObjectByName('Ground · 发光湾') as THREE.Mesh
    expect(dayBay.visible).toBe(false)
    day.world.dispose()

    const night = open(true)
    frames(night.world, night.fishing, 3)
    const bay = night.world.root.getObjectByName('Ground · 发光湾') as THREE.Mesh
    expect(bay.visible).toBe(true)
    // 贴着水面的一张平面，两个三角面，叠加发光。
    expect(bay.position.y).toBeGreaterThan(0)
    expect(bay.position.y).toBeLessThan(0.2)
    expect(triangles(bay.geometry)).toBeLessThanOrEqual(2)
    expect((bay.material as THREE.ShaderMaterial).blending).toBe(THREE.AdditiveBlending)
    expect((bay.material as THREE.ShaderMaterial).depthWrite).toBe(false)
    night.world.dispose()
  })

  it('animates the glow with the world clock', () => {
    const { world, fishing } = open(true)
    frames(world, fishing, 3)
    const bay = world.root.getObjectByName('Ground · 发光湾') as THREE.Mesh
    const uniforms = (bay.material as THREE.ShaderMaterial).uniforms
    world.update(10)
    const a = uniforms.uTime!.value
    world.update(12)
    expect(uniforms.uTime!.value).toBeGreaterThan(a)
    world.dispose()
  })

  it('lights up every jellyfish in the bay with its own colour, and the lantern fish with its own', () => {
    const { world, fishing } = open(true)
    frames(world, fishing, 20)
    const lights = world.root.getObjectByName('Reef life · glow lights') as THREE.InstancedMesh
    expect(lights.visible).toBe(true)
    // 发光湾钓点旁一满群（6 条）水母 + 常驻的灯笼鱼，每个都有自己的颜色。
    expect(lights.count).toBeGreaterThanOrEqual(6)
    const colours = new Set<string>()
    const colour = new THREE.Color()
    for (let i = 0; i < lights.count; i++) {
      lights.getColorAt(i, colour)
      colours.add(colour.getHexString())
    }
    expect(colours.size).toBeGreaterThanOrEqual(3)
    world.dispose()
  })

  it('keeps the whole world inside the budget with both grounds open at night', () => {
    const { world, fishing } = open(true)
    const pose = { x: 0, z: 0, heading: 0, speed: 0 }
    let draws = 0,
      tris = 0,
      materials = 0
    for (let t = 0; t < 180; t += 0.25) {
      fishing.update(0.25, pose, { action: false, actionPressed: false, cancelPressed: false })
      world.update(t)
      const cost = summarizeSceneCost(world.root)
      draws = Math.max(draws, cost.drawCalls)
      tris = Math.max(tris, cost.triangles)
      materials = Math.max(materials, cost.materials)
    }
    expect(draws).toBeLessThanOrEqual(120)
    expect(tris).toBeLessThanOrEqual(400_000)
    expect(materials).toBeLessThanOrEqual(28)
    world.dispose()
  })
})
