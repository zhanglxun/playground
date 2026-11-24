import { CORAL_BUDGET } from '../renderBudget'
import { LAUNCH_UNLOCK_TOYS } from '../launchPad/launchSite'
import { BOX_TOYS } from './toyCatalog'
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
    expect(draws).toBeLessThanOrEqual(CORAL_BUDGET.drawCalls)
    expect(tris).toBeLessThanOrEqual(CORAL_BUDGET.triangles)
    expect(materials).toBeLessThanOrEqual(CORAL_BUDGET.materials)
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
    expect(fishingPeak.draws).toBeLessThanOrEqual(CORAL_BUDGET.worstDrawCalls)
    expect(peak.draws).toBeLessThanOrEqual(CORAL_BUDGET.worstDrawCalls)
    expect(peak.tris).toBeLessThanOrEqual(CORAL_BUDGET.triangles)
    expect(peak.materials).toBeLessThanOrEqual(CORAL_BUDGET.materials)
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

  it('draws the helicopter and its parachute inside the freighter mesh, within the worst-case budget, and cleans up after itself', () => {
    const { world, fishing } = openWorld(true)
    const mesh = world.root.getObjectByName('Freighter · hull, containers, toy') as THREE.Mesh
    const heli = fishing.rigHeli!
    expect(heli).toBeDefined()
    // 让它马上起飞（第一趟是观光圈，把计数拨到下一趟就是空投）。
    ;(heli as unknown as { wait: number; flights: number }).wait = 0
    ;(heli as unknown as { flights: number }).flights = 1
    const pose = { x: 0, z: -9, heading: 0, speed: 0 }
    let clock = 0
    const tallest = { y: 0 }
    let peakDraws = 0
    let sawCrate = false
    for (let t = 0; t < T.sailSeconds + 90; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
      tallest.y = Math.max(tallest.y, heli.state.position.y)
      sawCrate ||= fishing.freighter!.cargo.boxes.some((box) => box.airdrop)
      peakDraws = Math.max(peakDraws, summarizeSceneCost(world.root).drawCalls)
    }
    expect(heli.visible).toBe(true)
    expect(mesh.visible).toBe(true)
    expect(tallest.y).toBeGreaterThan(heli.state.position.y + 5)
    expect(sawCrate).toBe(true)
    expect(peakDraws).toBeLessThanOrEqual(CORAL_BUDGET.worstDrawCalls)
    // 降落以后回到停机坪、旋翼停了。
    for (let t = 0; t < 120 && heli.flying; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update((clock += 0.1))
    }
    expect(heli.state.phase).toBe('parked')
    expect(heli.state.rotor).toBe(0)
    world.dispose()
  }, 30_000) // 整船网格 + 直升机 + 伞的面数统计，比全局 20 秒上限再放宽一档

  it('only shows the helicopter once the oil rig is open', () => {
    const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
    const fishing = getBoatFishing(world.root) as unknown as FishingSession
    const mesh = world.root.getObjectByName('Freighter · hull, containers, toy') as THREE.Mesh
    const pose = { x: 0, z: -9, heading: 0, speed: 0 }
    for (let t = 0; t < 2; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update(t)
    }
    expect(fishing.rigHeli!.visible).toBe(false)
    expect(mesh.visible).toBe(false)
    fishing.setTreasureProgress(40, [...TREASURES, ...CHART_PIECES].map((item) => item.id))
    for (let t = 2; t < 4; t += 0.1) {
      fishing.update(0.1, pose, IDLE)
      world.update(t)
    }
    expect(fishing.rigHeli!.visible).toBe(true)
    expect(mesh.visible).toBe(true)
    world.dispose()
  })

  it('keeps the launch closed until fifteen toys, then draws the whole launch (from the rig deck) inside the worst-case budget', () => {
    const { world, fishing } = openWorld(true)
    const pad = fishing.launchPad!
    expect(pad).toBeDefined()
    const poseAt = { x: pad.site.x + 50, z: pad.site.z - 30, heading: 0, speed: 0 }
    let clock = 0
    const tick = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.1) {
        fishing.update(0.1, poseAt, IDLE)
        world.update((clock += 0.1))
      }
    }
    tick(2)
    expect(pad.visible).toBe(false)
    fishing.setCollectedToys(BOX_TOYS.slice(0, LAUNCH_UNLOCK_TOYS).map((toy) => toy.id))
    ;(pad as unknown as { wait: number }).wait = 0
    let peak = 0
    let peakTriangles = 0
    let peakMaterials = 0
    let sawFlight = false
    for (let t = 0; t < 70; t += 0.5) {
      tick(0.5)
      const cost = summarizeSceneCost(world.root)
      peak = Math.max(peak, cost.drawCalls)
      peakTriangles = Math.max(peakTriangles, cost.triangles)
      peakMaterials = Math.max(peakMaterials, cost.materials)
      sawFlight ||= pad.phase === 'ascent' && pad.rocketRise > 20
    }
    expect(sawFlight).toBe(true)
    // 发射甲板在钻井平台那张网格里，火箭 / 烟 / 焰都在已有的共用网格和柔光球里：最坏情形仍在预算内。
    expect(peak).toBeLessThanOrEqual(CORAL_BUDGET.worstDrawCalls)
    // §4.4：尾焰 / 烟柱的细圆点多了（柔光球实例数 256 → 448），面数、材质种类仍在预算内。
    expect(peakTriangles).toBeLessThanOrEqual(CORAL_BUDGET.triangles)
    expect(peakMaterials).toBeLessThanOrEqual(CORAL_BUDGET.materials)
    // 火箭飞走以后，共用网格里不留残影；回收舱落在水里等着被捞。
    expect(fishing.freighter!.cargo.boxes.some((box) => box.capsule)).toBe(true)
    world.dispose()
  })
})
