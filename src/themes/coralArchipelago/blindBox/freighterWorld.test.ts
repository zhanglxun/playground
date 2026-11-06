import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { summarizeSceneCost } from '../../../rendering/sceneCost'
import { getBoatFishing, type FishingInput } from '../../shared/boatFishing'
import { getBoatNavigation } from '../../shared/boatNavigation'
import { CORAL_ARCHIPELAGO_THEME } from '../coralArchipelagoTheme'
import { CHART_PIECES, FISH_SPECIES, TREASURES } from '../fishing/fishingRules'
import type { FishingSession } from '../fishing/fishingSession'
import { BLIND_BOX_TUNING as T } from './blindBoxRules'
import { freighterTriangleBudget } from './freighterVisuals'
import { WATER_SLOTS, shipToWorld } from './freighterShape'

const IDLE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }

function openWorld(night: boolean) {
  const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
  world.root.userData.worldAmbient = { daylight: night ? 0 : 1, rain: night ? 1 : 0, dayFraction: night ? 0.76 : 0.5, fog: 0 }
  const fishing = getBoatFishing(world.root) as unknown as FishingSession
  fishing.setTreasureProgress(40, [...TREASURES, ...CHART_PIECES].map((item) => item.id))
  fishing.setCollected(FISH_SPECIES.slice(0, T.unlockFish).map((species) => species.id))
  return { world, fishing }
}

const besideSlot = (fishing: FishingSession, slot: number) => {
  const local = WATER_SLOTS[slot]!
  const p = shipToWorld(fishing.freighter!.pose, local.x + Math.sign(local.x) * 3.5, local.z)
  return { x: p.x, z: p.z, heading: 0, speed: 0 }
}

describe('货轮接进世界（规划 1.15.0 F1）', () => {
  it('builds a bright freighter inside its triangle target, with ribbed containers', () => {
    const budget = freighterTriangleBudget()
    expect(budget.hull).toBeLessThanOrEqual(9000)
    expect(budget.hull).toBeGreaterThan(2500)
    expect(budget.box).toBeGreaterThanOrEqual(100)
    expect(budget.box).toBeLessThanOrEqual(220)
  })

  it('stays hidden (and costs nothing) until the book has 15 fish, then shows its deck stock', () => {
    const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
    const fishing = getBoatFishing(world.root) as unknown as FishingSession
    const mesh = world.root.getObjectByName('Freighter · hull, containers, toy') as THREE.Mesh
    expect(mesh).toBeDefined()
    const pose = { x: 0, z: 0, heading: 0, speed: 0 }
    fishing.update(0.1, pose, IDLE)
    world.update(1)
    expect(mesh.visible).toBe(false)
    fishing.setCollected(FISH_SPECIES.slice(0, T.unlockFish).map((species) => species.id))
    for (let t = 0; t < T.sailSeconds + 1; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update(1 + t)
    }
    expect(mesh.visible).toBe(true)
    expect(fishing.freighter!.cargo.phase).toBe('present')
    world.dispose()
  })

  it('blocks the boat with the moving hull through the shared navigation', () => {
    const { world, fishing } = openWorld(false)
    const pose = { x: 0, z: 0, heading: 0, speed: 0 }
    for (let t = 0; t < T.sailSeconds + 1; t += 0.1) fishing.update(0.1, pose, IDLE)
    const navigation = getBoatNavigation(world.root)!
    navigation.active = true
    const hullCentre = fishing.freighter!.pose
    const nav = navigation.pose as { x: number; z: number }
    nav.x = hullCentre.x
    nav.z = hullCentre.z
    world.update(1)
    world.update(1.5)
    world.update(2)
    // 被压住的小艇正在被往外推（没有卡在原地）。
    expect(Math.hypot(nav.x - hullCentre.x, nav.z - hullCentre.z)).toBeGreaterThan(0.5)
    world.dispose()
  })

  it('keeps the whole world inside the render budget at night with every ground open and the freighter drifting', () => {
    // 守门口径同既有的「两个钓场全开的夜里」：小艇停着（不钓），世界里的东西全部可见。
    const { world, fishing } = openWorld(true)
    const pose = { x: 0, z: 0, heading: 0, speed: 0 }
    let clock = 0,
      draws = 0,
      tris = 0,
      materials = 0
    for (let t = 0; t < T.sailSeconds + 60; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
      const cost = summarizeSceneCost(world.root)
      draws = Math.max(draws, cost.drawCalls)
      tris = Math.max(tris, cost.triangles)
      materials = Math.max(materials, cost.materials)
    }
    expect(fishing.freighter!.visible).toBe(true)
    expect(draws).toBeLessThanOrEqual(120)
    expect(tris).toBeLessThanOrEqual(400_000)
    expect(materials).toBeLessThanOrEqual(28)
    world.dispose()
  })

  it('costs no more draws during a box ceremony than ordinary fishing beside the freighter', () => {
    const { world, fishing } = openWorld(true)
    let pose = { x: 0, z: 0, heading: 0, speed: 0 }
    let clock = 0
    for (let t = 0; t < T.sailSeconds + 2; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
    }
    const peak = () => {
      const cost = summarizeSceneCost(world.root)
      return [cost.drawCalls, cost.triangles, cost.materials] as const
    }
    // 开一只箱子：甩杆、拉箱、弹盖、光柱、玩具。
    pose = besideSlot(fishing, 0)
    fishing.update(0.05, pose, IDLE)
    fishing.update(0.05, pose, { ...IDLE, openPressed: true })
    expect(fishing.boxScene).not.toBeNull()
    let ceremony = [0, 0, 0]
    let sawReveal = false
    for (let t = 0; t < 14; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
      const [d, tr, m] = peak()
      ceremony = [Math.max(ceremony[0]!, d), Math.max(ceremony[1]!, tr), Math.max(ceremony[2]!, m)]
      if (fishing.boxScene?.stage === 'reveal') {
        sawReveal = true
        // 光柱和细圆点交给柔光球那一批（不多一次绘制）。
        const lights = world.root.getObjectByName('Reef life · glow lights') as THREE.InstancedMesh
        expect(lights.visible).toBe(true)
      }
    }
    expect(sawReveal).toBe(true)
    // 同一处钓一竿鱼（抛竿、等鱼）：浮标两块 + 鱼线 + 鱼竿。
    const spot = fishing.visibleSpots.find((one) => one.freighter)!
    pose = { x: spot.x, z: spot.z, heading: 0, speed: 0 }
    fishing.update(T.openCooldown, pose, IDLE)
    for (let i = 0; i < 80; i++) fishing.update(0.1, pose, IDLE)
    fishing.update(0.05, pose, { ...IDLE, actionPressed: true, action: true })
    fishing.update(0.05, pose, { ...IDLE, actionPressed: true, action: true })
    let fishingDraws = 0
    for (let t = 0; t < 2; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
      fishingDraws = Math.max(fishingDraws, peak()[0])
    }
    console.info('budget', JSON.stringify({ ceremony, fishingDraws }))
    expect(ceremony[0]).toBeLessThanOrEqual(fishingDraws)
    expect(ceremony[1]).toBeLessThanOrEqual(400_000)
    expect(ceremony[2]).toBeLessThanOrEqual(28)
    world.dispose()
  })

  it('keeps the daytime budget with the ceremony glows on', () => {
    const { world, fishing } = openWorld(false)
    let pose = { x: 0, z: 0, heading: 0, speed: 0 }
    let clock = 0
    for (let t = 0; t < T.sailSeconds + 2; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
    }
    pose = besideSlot(fishing, 0)
    fishing.update(0.05, pose, { ...IDLE, openPressed: true })
    let draws = 0
    for (let t = 0; t < 8; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
      draws = Math.max(draws, summarizeSceneCost(world.root).drawCalls)
    }
    expect(draws).toBeLessThanOrEqual(120)
    world.dispose()
  })
})
