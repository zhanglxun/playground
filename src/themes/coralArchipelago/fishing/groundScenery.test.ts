import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { summarizeSceneCost } from '../../../rendering/sceneCost'
import { getBoatFishing } from '../../shared/boatFishing'
import { getBoatNavigation } from '../../shared/boatNavigation'
import { CORAL_ARCHIPELAGO_THEME } from '../coralArchipelagoTheme'
import { CHART_PIECES, TREASURES } from './fishingRules'
import type { FishingSession } from './fishingSession'
import { wreckGeometry } from './groundScenery'
import { wreckShoalGeometry } from './wreckGeometry'
import { seabedColor } from '../seabedShading'
import { ARCHIPELAGO_LAYOUT } from '../archipelagoGeometry'
import { isArchipelagoNavigable } from '../archipelagoNavigation'
import { groundSpotCandidates } from './fishingGrounds'
import {
  WRECK_HEADING,
  WRECK_HULL_CLEARANCE,
  WRECK_HULL_HALF_LENGTH,
  WRECK_SPOT_RING,
  wreckHullBlocks,
  wreckLocal,
} from './wreckShape'

const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position!.count) / 3

describe('沉船礁的布景（规划 1.14.0 A1、§16）', () => {
  it('keeps the ship, corals and cargo in one vertex-coloured mesh inside the budget', () => {
    const geometry = wreckGeometry(-7)
    // 船 + 珊瑚海草 + 货物（沙洲是另一块，见下）。2026-11-05 由 3,000 放宽：全局面数还有余量（§16）；触礁礁石加入后放到 4,500。
    expect(triangles(geometry)).toBeLessThanOrEqual(4500)
    expect(triangles(geometry)).toBeGreaterThan(1500)
    expect(geometry.getAttribute('color')).toBeDefined()
    expect([...geometry.attributes.position!.array].every(Number.isFinite)).toBe(true)
  })

  it('keeps the mast about five above the sea and everything inside the spot ring', () => {
    const geometry = wreckGeometry(-7)
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    expect(box.max.y).toBeGreaterThan(4.5)
    expect(box.max.y).toBeLessThan(6.5)
    // 没有东西沉到海床下面；整个布景在钓点圈里面，钓点不会压在船上。
    expect(box.min.y).toBeGreaterThan(-7)
    const reach = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z)
    expect(reach).toBeLessThan(WRECK_SPOT_RING + 0.5)
  })

  it('buries the stern in the sand while the bow rides above the sea', () => {
    const g = wreckGeometry(-7)
    const p = g.getAttribute('position')
    const c = g.getAttribute('color')
    const timber = [0x986335, 0xb77b40, 0xa5703e, 0xc08a4d, 0x624632, 0xd4a568, 0x7d7140].map(
      (hex) => new THREE.Color(hex),
    )
    let sternVertices = 0,
      sternAbove = 0,
      bowTop = -Infinity
    for (let i = 0; i < p.count; i++) {
      const isTimber = timber.some(
        (v) =>
          Math.abs(c.getX(i) - v.r) < 1e-5 &&
          Math.abs(c.getY(i) - v.g) < 1e-5 &&
          Math.abs(c.getZ(i) - v.b) < 1e-5,
      )
      if (!isTimber) continue
      if (p.getX(i) < -4) {
        sternVertices++
        if (p.getY(i) > 0) sternAbove++
      }
      if (p.getX(i) > 3) bowTop = Math.max(bowTop, p.getY(i))
    }
    expect(sternVertices).toBeGreaterThan(300)
    // 船尾的木头绝大部分在水面下（只有零星栏杆和桅杆根露头）。
    expect(sternAbove / sternVertices).toBeLessThan(0.1)
    expect(bowTop).toBeGreaterThan(2)
    g.dispose()
  })

  describe('the sand shoal under it', () => {
    const shoal = wreckShoalGeometry(-7)
    const p = shoal.getAttribute('position')

    it('is one smooth indexed surface, like the seabed around the other islands', () => {
      expect(shoal.index).not.toBeNull()
      expect(triangles(shoal)).toBeGreaterThan(1000)
      expect(triangles(shoal)).toBeLessThan(3000)
      // 平滑法线：相邻顶点的法线不会翻折（平面着色的折面会接近 0 或为负）。
      const n = shoal.getAttribute('normal')
      const index = shoal.index!
      let worst = 1
      for (let t = 0; t < index.count; t += 3) {
        const a = index.getX(t),
          b = index.getX(t + 1)
        const dot = n.getX(a) * n.getX(b) + n.getY(a) * n.getY(b) + n.getZ(a) * n.getZ(b)
        worst = Math.min(worst, dot)
      }
      expect(worst).toBeGreaterThan(0.5)
    })

    it('lets the shoal drop to the sea floor gently, like the reef flats round the islands', () => {
      // 群岛礁坪外的坡最陡约 31°（宽 10 落 4）。沙洲的坡：相邻顶点之间的坡度不超过 0.75（约 37°）。
      const index = shoal.index!
      let steepest = 0
      for (let t = 0; t < index.count; t += 3)
        for (const [i, j] of [
          [0, 1],
          [1, 2],
          [2, 0],
        ] as const) {
          const a = index.getX(t + i),
            b = index.getX(t + j)
          const run = Math.hypot(p.getX(a) - p.getX(b), p.getZ(a) - p.getZ(b))
          if (run > 0.3) steepest = Math.max(steepest, Math.abs(p.getY(a) - p.getY(b)) / run)
        }
      expect(steepest).toBeLessThan(0.75)
    })

    it('keeps the first design outline: an ellipse with a few lobes, not a circle', () => {
      // 轮廓（平顶的边）：沿船身长、垂直方向短，起伏明显。取平顶与坡交界处（高度刚离开平顶）的半径。
      const byAngle = new Map<number, number>()
      for (let i = 1; i < p.count; i++) {
        const y = p.getY(i)
        if (y > -2.6 || y < -3.4) continue
        const bucket = Math.round((Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2)) * 24)
        byAngle.set(bucket, Math.max(byAngle.get(bucket) ?? 0, Math.hypot(p.getX(i), p.getZ(i))))
      }
      const radii = [...byAngle.values()]
      expect(radii.length).toBeGreaterThan(18)
      expect(Math.max(...radii) / Math.min(...radii)).toBeGreaterThan(1.25)
    })

    it('fades into the sea floor: same colour at the rim, rim just below the floor', () => {
      const c = shoal.getAttribute('colour' in shoal.attributes ? 'colour' : 'color')
      const deep = seabedColor(-7)
      let rim = 0
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > -7) continue
        rim++
        expect(Math.abs(c.getX(i) - deep.r) + Math.abs(c.getY(i) - deep.g) + Math.abs(c.getZ(i) - deep.b)).toBeLessThan(0.08)
      }
      expect(rim).toBeGreaterThan(30)
      // 内部的沙面在水下浅处，比海床亮：看得见它。
      let top = -Infinity
      for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i))
      expect(top).toBeGreaterThan(-1.8)
      expect(top).toBeLessThan(-0.3)
      // 平顶整体偏深（礁坪色一档），不是一整块亮青的浅滩：中位高度在 −1.8 以下。
      const heights = [...Array(p.count).keys()].map((i) => p.getY(i)).filter((y) => y > -6.5).sort((a, b) => a - b)
      expect(heights[Math.floor(heights.length / 2)]).toBeLessThan(-2)
    })

    it('takes the ship stern into the sand: the sand under the stern is above the stern deck', () => {
      let sandAtStern = -Infinity
      for (let i = 0; i < p.count; i++)
        if (p.getX(i) < -4 && p.getX(i) > -8 && Math.abs(p.getZ(i)) < 2)
          sandAtStern = Math.max(sandAtStern, p.getY(i))
      expect(sandAtStern).toBeGreaterThan(-1.9)
      expect(sandAtStern).toBeLessThan(-0.3)
    })
  })

  it('shows only once the ground is open, and then still fits the whole-world budget', () => {
    const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
    const fishing = getBoatFishing(world.root) as unknown as FishingSession
    const scenery = world.root.getObjectByName('Ground · 沉船礁') as THREE.Object3D
    expect(scenery).toBeDefined()
    world.update(1)
    expect(scenery.visible).toBe(false)
    const before = summarizeSceneCost(world.root)

    const done = [...TREASURES, ...CHART_PIECES.filter((piece) => piece.ground === 'wreck')].map(
      (item) => item.id,
    )
    fishing.setTreasureProgress(30, done)
    world.update(2)
    expect(scenery.visible).toBe(true)
    // 沙洲 + 船/珊瑚/货物 + 浪花涟漪，三次绘制。
    const after = summarizeSceneCost(world.root)
    expect(after.drawCalls - before.drawCalls).toBeLessThanOrEqual(4)
    expect(after.triangles - before.triangles).toBeLessThanOrEqual(8000)
    expect(after.drawCalls).toBeLessThanOrEqual(120)
    expect(after.triangles).toBeLessThanOrEqual(400_000)
    expect(after.materials).toBeLessThanOrEqual(28)
    world.dispose()
  })

  it('animates the foam and ripples with the world clock', () => {
    const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
    const wreck = world.root.getObjectByName('Ground · 沉船礁')!
    const sea = wreck.children.find((child) => (child as THREE.Mesh).material instanceof THREE.ShaderMaterial) as THREE.Mesh
    expect(sea).toBeDefined()
    const uniforms = (sea.material as THREE.ShaderMaterial).uniforms
    world.update(5)
    const a = uniforms.uTime!.value
    world.update(8)
    expect(uniforms.uTime!.value).toBeGreaterThan(a)
    expect(triangles(sea.geometry)).toBeGreaterThan(50)
    world.dispose()
  })
})

describe('沉船桅杆上的小灯（规划 1.14.0 §16）', () => {
  const lampCount = (night: boolean, unlocked: boolean) => {
    const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
    world.root.userData.worldAmbient = { daylight: night ? 0 : 1, rain: 0 }
    const fishing = getBoatFishing(world.root) as unknown as FishingSession
    if (unlocked)
      fishing.setTreasureProgress(
        30,
        [...TREASURES, ...CHART_PIECES.filter((piece) => piece.ground === 'wreck')].map((i) => i.id),
      )
    const pose = { x: 0, z: 0, heading: 0, speed: 0 }
    for (let t = 0; t < 4; t += 0.25) {
      fishing.update(0.25, pose, { action: false, actionPressed: false, cancelPressed: false })
      world.update(t)
    }
    const lights = world.root.getObjectByName('Reef life · glow lights') as THREE.InstancedMesh
    const warm = new THREE.Color('#ffc864')
    const colour = new THREE.Color()
    let found = 0
    for (let i = 0; i < lights.count; i++) {
      lights.getColorAt(i, colour)
      if (Math.abs(colour.r - warm.r) + Math.abs(colour.g - warm.g) + Math.abs(colour.b - warm.b) < 1e-3) found++
    }
    world.dispose()
    return found
  }

  it('hangs a warm lamp on the mast only at night, and only once the wreck is open', () => {
    expect(lampCount(true, true)).toBe(1)
    expect(lampCount(false, true)).toBe(0)
    expect(lampCount(true, false)).toBe(0)
  })
})

describe('沉船的船体挡路（规划 1.14.0 §16）', () => {
  const open = () => {
    const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
    const fishing = getBoatFishing(world.root) as unknown as FishingSession
    const site = fishing.groundSites.find((s) => s.ground.id === 'wreck')!
    return { world, fishing, site }
  }
  /**
   * 从沉船船头前方（局部 (16, 0)）出发，朝十六个方向各开 12 秒，返回最靠近船体中轴的距离。
   * 导航的朝向约定不用猜：十六个方向里总有正对船体的。
   */
  const driveAtHull = (world: { root: THREE.Object3D }, site: { x: number; z: number }) => {
    const nav = getBoatNavigation(world.root)!
    nav.active = true
    const c = Math.cos(WRECK_HEADING),
      s = Math.sin(WRECK_HEADING)
    let nearest = Infinity
    for (let k = 0; k < 16; k++) {
      nav.pose.x = site.x + 16 * c
      nav.pose.z = site.z - 16 * s
      nav.pose.heading = (k / 16) * Math.PI * 2
      nav.pose.speed = 0
      nav.setInput({ forward: true })
      for (let t = 0; t < 12; t += 0.1) {
        nav.update(0.1)
        const { along, across } = wreckLocal(site, nav.pose.x, nav.pose.z)
        const clamped = Math.max(-WRECK_HULL_HALF_LENGTH, Math.min(WRECK_HULL_HALF_LENGTH, along))
        nearest = Math.min(nearest, Math.hypot(along - clamped, across))
      }
    }
    return nearest
  }

  it('lets the boat sail over the shoal site before the wreck shows up, and stops it at the hull afterwards', () => {
    const closed = open()
    const free = driveAtHull(closed.world, closed.site)
    closed.world.dispose()
    expect(free).toBeLessThan(WRECK_HULL_CLEARANCE)

    const opened = open()
    const done = [...TREASURES, ...CHART_PIECES.filter((piece) => piece.ground === 'wreck')].map(
      (item) => item.id,
    )
    opened.fishing.setTreasureProgress(30, done)
    opened.world.update(1)
    const stopped = driveAtHull(opened.world, opened.site)
    opened.world.dispose()
    // 开放后无论怎么冲，都不会钻进船体的碰撞圈（留一点数值余量）。
    expect(stopped).toBeGreaterThan(WRECK_HULL_CLEARANCE - 0.6)
  })

  it('keeps every spot of the wreck reef clear of the hull and reachable by boat', () => {
    const { site } = open()
    const spots = groundSpotCandidates(ARCHIPELAGO_LAYOUT).filter((c) => c.ground === 'wreck')
    expect(spots).toHaveLength(4)
    for (const spot of spots) {
      expect(wreckHullBlocks(site, spot.x, spot.z)).toBe(false)
      // 钓点离船体中轴至少一个小艇 + 一圈留白。
      const { along, across } = wreckLocal(site, spot.x, spot.z)
      const clamped = Math.max(-WRECK_HULL_HALF_LENGTH, Math.min(WRECK_HULL_HALF_LENGTH, along))
      expect(Math.hypot(along - clamped, across)).toBeGreaterThan(WRECK_HULL_CLEARANCE + 2)
      expect(isArchipelagoNavigable(ARCHIPELAGO_LAYOUT, spot.x, spot.z)).toBe(true)
    }
  })

  it('covers the whole hull footprint, with the boat width included, and not much more', () => {
    const site = { x: 0, z: 0 }
    // 船头、船尾、两舷都在碰撞圈里；沙洲边上的钓点圈不在。
    for (const along of [-7, 0, 7])
      for (const across of [-2, 0, 2]) {
        const x = along * Math.cos(WRECK_HEADING) + across * Math.sin(WRECK_HEADING)
        const z = -along * Math.sin(WRECK_HEADING) + across * Math.cos(WRECK_HEADING)
        expect(wreckHullBlocks(site, x, z), `${along},${across}`).toBe(true)
      }
    expect(wreckHullBlocks(site, WRECK_SPOT_RING, 0)).toBe(false)
    expect(wreckHullBlocks(site, 0, WRECK_SPOT_RING)).toBe(false)
  })
})

describe('发光湾的布景（规划 1.14.0 A2）', () => {
  const unlockAll = (fishing: FishingSession) =>
    fishing.setTreasureProgress(
      40,
      [...TREASURES, ...CHART_PIECES].map((item) => item.id),
    )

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
    // 物体本身 y = 0（编辑器里和地标数据一致），平面在几何里抬高了一点点。
    expect(bay.position.y).toBe(0)
    bay.geometry.computeBoundingBox()
    expect(bay.geometry.boundingBox!.max.y).toBeGreaterThan(0)
    expect(bay.geometry.boundingBox!.max.y).toBeLessThan(0.2)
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
