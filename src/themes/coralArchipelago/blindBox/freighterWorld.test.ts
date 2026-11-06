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

const IDLE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }

function openWorld(night: boolean) {
  const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
  world.root.userData.worldAmbient = { daylight: night ? 0 : 1, rain: night ? 1 : 0, dayFraction: night ? 0.76 : 0.5, fog: 0 }
  const fishing = getBoatFishing(world.root) as unknown as FishingSession
  fishing.setTreasureProgress(40, [...TREASURES, ...CHART_PIECES].map((item) => item.id))
  fishing.setCollected(FISH_SPECIES.slice(0, T.unlockFish).map((species) => species.id))
  return { world, fishing }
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

  it('keeps the WORST case under 120 draws while actually fishing beside the freighter, or hooking and opening a box (round two)', () => {
    // 最坏情形：黄昏 + 雨 + 夜里，两个钓场全开，货轮在场；小艇真的在开（导航接管），钓鱼时浮标、
    // 鱼线、鱼竿都在画，开箱时绳子、抓钩、铁爪都在画。
    const { world, fishing } = openWorld(true)
    const navigation = getBoatNavigation(world.root)!
    navigation.active = true
    const nav = navigation.pose as { x: number; z: number; heading: number; speed: number }
    // 刹停（不让自动巡游把小艇开走）。
    navigation.setInput({ stop: true })
    let clock = 0
    const step = (seconds: number, input: Partial<FishingInput> = {}) => {
      fishing.update(seconds, nav, { ...IDLE, ...input })
      world.update((clock += seconds))
    }
    const peak = { draws: 0, tris: 0, materials: 0 }
    const measure = () => {
      const cost = summarizeSceneCost(world.root)
      peak.draws = Math.max(peak.draws, cost.drawCalls)
      peak.tris = Math.max(peak.tris, cost.triangles)
      peak.materials = Math.max(peak.materials, cost.materials)
    }
    for (let t = 0; t < T.sailSeconds + 2; t += 0.1) step(0.1)
    // 1) 在跟船钓点钓鱼。
    const spot = fishing.visibleSpots.find((one) => one.freighter)!
    nav.x = spot.x
    nav.z = spot.z
    step(0.05)
    step(0.05, { actionPressed: true, action: true })
    step(0.05, { actionPressed: true, action: true })
    expect(fishing.snapshot()?.phase).toBe('waiting')
    for (let t = 0; t < 2; t += 0.1) {
      step(0.1)
      measure()
    }
    fishing.cancel()
    // 1b) 在沉船礁、发光湾的钓点各钓一竿（浪花 / 水面光在画，货轮也在场）。
    for (const ground of ['wreck', 'glow', 'rig'] as const) {
      const site = fishing.groundSites.find((one) => one.ground.id === ground)!
      nav.x = site.x + 7
      nav.z = site.z
      for (let t = 0; t < 1; t += 0.1) step(0.1)
      const spotHere = fishing.visibleSpots.find((one) => Math.hypot(one.x - nav.x, one.z - nav.z) < 9)
      if (spotHere) {
        nav.x = spotHere.x
        nav.z = spotHere.z
      }
      step(0.05)
      step(0.05, { actionPressed: true, action: true })
      step(0.05, { actionPressed: true, action: true })
      for (let t = 0; t < 2; t += 0.1) {
        step(0.1)
        measure()
      }
      fishing.cancel()
    }
    const fishingPeak = { ...peak }
    // 2) 捞一只箱子、开箱。
    const box = fishing.freighter!.cargo.available[0]!
    nav.x = box.x + 6
    nav.z = box.z
    step(T.openCooldown)
    step(0.05, { openPressed: true })
    expect(fishing.boxScene).not.toBeNull()
    for (let t = 0; t < 12 && fishing.boxScene; t += 0.1) {
      step(0.1)
      measure()
    }
    console.info('worst', JSON.stringify({ fishing: fishingPeak, both: peak }))
    // 发光湾的水面光不再按距离收（用户要它在地图任何位置都一直亮着，不能"有船经过就消失"），
    // 最坏情形多了一次绘制：上限 120→122（守门口径是不看镜头的下界，真实画面里画面外的不会提交）。
    expect(fishingPeak.draws).toBeLessThanOrEqual(122)
    expect(peak.draws).toBeLessThanOrEqual(122)
    expect(peak.tris).toBeLessThanOrEqual(400_000)
    expect(peak.materials).toBeLessThanOrEqual(28)
    world.dispose()
  })

  it('keeps the glow-bay water lit at night wherever the boat is, and only drops the far wreck surf', () => {
    const { world, fishing } = openWorld(true)
    const navigation = getBoatNavigation(world.root)!
    navigation.active = true
    const nav = navigation.pose as { x: number; z: number }
    const sites = fishing.groundSites
    const wreck = sites.find((site) => site.ground.id === 'wreck')!
    const glow = sites.find((site) => site.ground.id === 'glow')!
    const rig = sites.find((site) => site.ground.id === 'rig')!
    const bay = world.root.getObjectByName('Ground · 发光湾')!
    let clock = 0
    // 小艇在沉船、发光湾、平台旁边、地图中央、平台和发光湾中间：发光湾的水面光一直在画。
    const between = { x: (rig.x + glow.x) / 2, z: (rig.z + glow.z) / 2 }
    for (const at of [wreck, glow, rig, between, { x: 0, z: -9 }]) {
      nav.x = at.x + 10
      nav.z = at.z
      fishing.update(0.1, { ...nav, heading: 0, speed: 0 }, IDLE)
      world.update((clock += 0.5))
      expect(bay.visible, `boat near ${at.x.toFixed(0)},${at.z.toFixed(0)}`).toBe(true)
    }
    // 沉船的浪花是小细节，离得远（> DISTANT_DETAIL_RANGE）仍然收掉。
    nav.x = glow.x
    nav.z = glow.z
    fishing.update(0.1, { ...nav, heading: 0, speed: 0 }, IDLE)
    world.update(clock + 0.5)
    const surf = world.root.getObjectByName('Ground · 沉船礁')!.children.find(
      (child) => (child as THREE.Mesh).material instanceof THREE.ShaderMaterial,
    )!
    expect(surf.visible).toBe(false)
    world.dispose()
  })

  it('draws a bow wave and a stern wake while the freighter sails, and lets them fade when it stops', () => {
    const { world, fishing } = openWorld(false)
    const pose = { x: 0, z: -9, heading: 0, speed: 0 }
    let clock = 0
    const mesh = world.root.getObjectByName('Freighter · hull, containers, toy') as THREE.Mesh
    const wakeArea = () => {
      // 船尾后面那一段水面（船体局部 z < -18）上有没有白沫的顶点。
      const f = fishing.freighter!
      const p = mesh.geometry.getAttribute('position')
      const s = Math.sin(f.pose.heading),
        c = Math.cos(f.pose.heading)
      let behind = 0
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) - f.pose.x,
          z = p.getZ(i) - f.pose.z
        if (p.getX(i) === 0 && p.getZ(i) === 0) continue
        // 漂在附近的箱子（和它们的浮沫）不算。
        if (f.cargo.boxes.some((box) => Math.hypot(box.x - p.getX(i), box.z - p.getZ(i)) < 4)) continue
        const along = x * s + z * c
        if (along < -20 && p.getY(i) < 0.2 && Math.abs(x * c - z * s) < 8) behind++
      }
      return behind
    }
    for (let t = 0; t < T.sailSeconds + 40; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
    }
    expect(fishing.freighter!.velocity).toBeGreaterThan(0.5)
    expect(wakeArea()).toBeGreaterThan(20)
    // 小艇挡在船头：货轮停下来，浪慢慢收掉。
    const f = fishing.freighter!
    for (let t = 0; t < 20; t += 0.1) {
      const bow = { x: f.pose.x + Math.sin(f.pose.heading) * 26, z: f.pose.z + Math.cos(f.pose.heading) * 26 }
      fishing.update(0.1, { ...bow, heading: 0, speed: 0 }, IDLE)
      world.update((clock += 0.1))
    }
    expect(f.velocity).toBeLessThan(0.05)
    expect(wakeArea()).toBe(0)
    world.dispose()
  })

  it('draws fallen boxes where they float in the world, not glued to the ship', () => {
    const { world, fishing } = openWorld(false)
    const pose = { x: 0, z: -9, heading: 0, speed: 0 }
    let clock = 0
    for (let t = 0; t < T.sailSeconds + 2; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
    }
    const box = fishing.freighter!.cargo.boxes[0]!
    const mesh = world.root.getObjectByName('Freighter · hull, containers, toy') as THREE.Mesh
    const near = () => {
      const p = mesh.geometry.getAttribute('position')
      let n = 0
      for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - box.x, p.getZ(i) - box.z) < 2) n++
      return n
    }
    expect(near()).toBeGreaterThan(100)
    for (let t = 0; t < 60; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
    }
    // 船开走了，箱子还画在它自己漂到的地方。
    expect(Math.hypot(box.x - fishing.freighter!.pose.x, box.z - fishing.freighter!.pose.z)).toBeGreaterThan(30)
    expect(near()).toBeGreaterThan(100)
    world.dispose()
  })

  it('keeps the oil rig on screen from far away, day and night, once its charts are in', () => {
    for (const night of [false, true]) {
      const { world, fishing } = openWorld(night)
      const site = fishing.groundSites.find((one) => one.ground.id === 'rig')!
      const navigation = getBoatNavigation(world.root)!
      navigation.active = true
      navigation.setInput({ stop: true })
      const nav = navigation.pose as { x: number; z: number }
      // 沉船和平台都开放以后合成一张网格画（省一次绘制），平台自己的网格就不单独画了。
      const drawn = () =>
        [
          world.root.getObjectByName('Ground · 废弃钻井平台'),
          world.root.getObjectByName('Ground · 沉船礁 + 废弃钻井平台'),
        ].some((one) => one?.visible === true)
      // 比原来的 95 远得多（镜头拉到全景时也该看得见），白天夜里都一样。
      for (const away of [10, 60, 120, 145, 200, 240]) {
        nav.x = site.x - away
        nav.z = site.z
        world.update(1)
        world.update(1.1)
        expect(drawn(), `${away} away, night=${night}`).toBe(true)
      }
      world.dispose()
    }
  })
})
