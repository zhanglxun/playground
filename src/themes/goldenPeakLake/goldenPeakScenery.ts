import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LowPolyModelContext, type Vec3 } from '../shared/lowPolyModelContext'
import { seedUnit, wobble } from '../shared/proceduralMath'
import { readWorldAmbient } from '../shared/softMist'
import { gablePrism } from '../blackSandCoast/blackSandGeometry'
import { type AlpenglowUniforms, patchAlpenglow } from './goldenPeakAlpenglow'
import { massifLedgeSpots, waterfallPath, westPortalFace } from './goldenPeakMassif'
import {
  BRIDGE_EAST_INDEX,
  EAST_PORTAL_INDEX,
  RAIL_ROUTE,
  ROPEWAY,
  STATION_BUILDING,
  STATION_INDEX,
  TUNNELS,
  WEST_PORTAL_INDEX,
} from '../../data/alpineTransit'
import { TUNNEL_BOTTOM, TUNNEL_HALF_WIDTH, TUNNEL_WALL_HEIGHT } from './goldenPeakTunnels'
import {
  GROUND_Y,
  LAKE_Y,
  RAIL_Y,
  RIVERS,
  VALLEY,
  VILLAGE,
  goldenPeakHeight,
  goldenPeakTerrainAt,
  inTown,
  massifRelief,
  railbedRelief,
  ridgeRelief,
  rimRelief,
  riverDistance,
  terraceWeight,
  domeInset,
  villageCoords,
  villageMask,
  villageTerraceEdge,
} from './goldenPeakLakeTerrain'

export { RAIL_Y }

/**
 * 布景：拱桥、轨道、隧道口、车站、索道钢缆与钢架塔、台地小镇、针叶林（含圆顶山每一级
 * 台面上的一排排树）、瀑布与河。会动的列车与索道车厢不在这里——它们是预置设施
 * （`data/alpineTransit.ts` + `alpineTransitModels.ts`），点了能选中、能跟随。
 */
export function createGoldenPeakScenery(glow: AlpenglowUniforms) {
  const root = new THREE.Group()
  root.name = '高山聚落、拱桥与针叶林'
  const ctx = new LowPolyModelContext(goldenPeakHeight)
  const gable = ctx.geometry(gablePrism())
  const cone = ctx.geometry(new THREE.ConeGeometry(1, 1, 7))
  const trunk = ctx.geometry(new THREE.CylinderGeometry(0.6, 1, 1, 5))
  const box = (p: THREE.Object3D, c: number, pos: Vec3, size: Vec3, rot: Vec3 = [0, 0, 0]) =>
    ctx.add(p, ctx.box, c, pos, size, rot)
  const stone = 0xb1ab94,
    wood = 0x674737,
    roof = 0x484b50

  // ─── 拱桥：沿线路，从西隧道口外到桥东头，桥墩落进湖里 ─────────────────────────
  const SPAN = 7.2
  const archShape = new THREE.Shape()
  archShape.moveTo(-SPAN / 2, 0)
  archShape.lineTo(-SPAN / 2, 4.6)
  archShape.lineTo(SPAN / 2, 4.6)
  archShape.lineTo(SPAN / 2, 0)
  archShape.absarc(0, 0, SPAN / 2 - 0.55, 0, Math.PI, false)
  archShape.closePath()
  const arch = ctx.geometry(
    new THREE.ExtrudeGeometry(archShape, { depth: 3.2, bevelEnabled: false, curveSegments: 12 }),
  )
  arch.translate(0, 0, -1.6)
  arch.rotateY(Math.PI / 2)
  const cumulative = [0]
  for (let i = 1; i < RAIL_ROUTE.length; i++) {
    const a = RAIL_ROUTE[i - 1]!,
      b = RAIL_ROUTE[i]!
    cumulative.push(cumulative[i - 1]! + Math.hypot(b[0] - a[0], b[2] - a[2]))
  }
  const along = (s: number) => {
    let i = 1
    while (i < cumulative.length - 1 && cumulative[i]! < s) i++
    const a = RAIL_ROUTE[i - 1]!,
      b = RAIL_ROUTE[i]!
    const t = (s - cumulative[i - 1]!) / (cumulative[i]! - cumulative[i - 1]! || 1)
    return { x: a[0] + (b[0] - a[0]) * t, z: a[2] + (b[2] - a[2]) * t, heading: Math.atan2(b[0] - a[0], b[2] - a[2]) }
  }
  const springY = RAIL_Y - 1.15 - 4.6
  const bridgeFrom = cumulative[WEST_PORTAL_INDEX]! + 4,
    bridgeTo = cumulative[BRIDGE_EAST_INDEX]! + 6
  for (let s = bridgeFrom + SPAN / 2; s < bridgeTo; s += SPAN) {
    const mid = along(s)
    const ground = goldenPeakHeight(mid.x, mid.z)
    if (ground > RAIL_Y - 2.5) continue
    // 拱形在局部 −Z 方向跨开（建模时绕 Y 转过 90°），转到线路朝向上：拱洞顺着桥身。
    ctx.add(root, arch, stone, [mid.x, springY, mid.z], [1, 1, 1], [0, mid.heading, 0])
    // 桥面板。
    box(root, 0xc3bca5, [mid.x, RAIL_Y - 0.95, mid.z], [3.5, 0.4, SPAN + 0.05], [0, mid.heading, 0])
    for (const side of [-1, 1]) {
      const nx = Math.cos(mid.heading) * side,
        nz = -Math.sin(mid.heading) * side
      box(root, 0x65685e, [mid.x + nx * 1.6, RAIL_Y + 0.9, mid.z + nz * 1.6], [0.07, 0.08, SPAN], [0, mid.heading, 0])
      for (const f of [-0.5, 0])
        ctx.beam(
          root,
          [mid.x + nx * 1.6 + Math.sin(mid.heading) * SPAN * f, RAIL_Y - 0.7, mid.z + nz * 1.6 + Math.cos(mid.heading) * SPAN * f],
          [mid.x + nx * 1.6 + Math.sin(mid.heading) * SPAN * f, RAIL_Y + 0.95, mid.z + nz * 1.6 + Math.cos(mid.heading) * SPAN * f],
          0.05,
          0x5f625b,
        )
    }
    // 桥墩：落到湖底或地面，下粗上细。
    const pier = along(s - SPAN / 2)
    const base = Math.min(goldenPeakHeight(pier.x, pier.z), LAKE_Y - 0.5)
    box(root, stone, [pier.x, (base + springY) / 2, pier.z], [1.25, springY - base, 3.4], [0, pier.heading, 0])
    box(root, 0xa39d86, [pier.x, base + 1.2, pier.z], [1.9, 2.4, 3.9], [0, pier.heading, 0])
  }

  // ─── 轨道：两个隧道口之间露在外面的一段 ───────────────────────────────────────
  let sleeper = 0
  for (let i = WEST_PORTAL_INDEX; i < EAST_PORTAL_INDEX; i++) {
    const a = RAIL_ROUTE[i]!,
      b = RAIL_ROUTE[i + 1]!
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      length = Math.hypot(dx, dz)
    const heading = Math.atan2(dx, dz),
      nx = dz / length,
      nz = -dx / length
    const mx = (a[0] + b[0]) / 2,
      mz = (a[2] + b[2]) / 2
    box(root, 0xa6a18c, [mx, RAIL_Y - 0.55, mz], [3.2, 0.7, length + 0.15], [0, heading, 0])
    for (const side of [-1, 1])
      box(root, 0x535456, [mx + nx * 0.7 * side, RAIL_Y + 0.02, mz + nz * 0.7 * side], [0.09, 0.14, length + 0.1], [0, heading, 0])
    for (let t = (sleeper % 1.1) / Math.max(length, 0.001); t < 1; t += 1.1 / length)
      box(root, 0x675548, [a[0] + dx * t, RAIL_Y - 0.12, a[2] + dz * t], [2.3, 0.15, 0.22], [0, heading, 0])
    sleeper += length
  }

  // ─── 车站：月台在轨道南侧，站楼（火车站兼索道谷底站）在月台后 ────────────────
  {
    const st = RAIL_ROUTE[STATION_INDEX]!
    const next = RAIL_ROUTE[STATION_INDEX + 1]!
    const heading = Math.atan2(next[0] - st[0], next[2] - st[2])
    const sx = Math.cos(heading),
      sz = -Math.sin(heading)
    const south = sz > 0 ? 1 : -1
    const px = st[0] + sx * 2.7 * south,
      pz = st[2] + sz * 2.7 * south
    box(root, 0xc9c1a8, [px, RAIL_Y + 0.25, pz], [2.4, 0.5, 16], [0, heading, 0])
    for (const f of [-5, 5])
      box(root, wood, [px + Math.sin(heading) * f + sx * 0.6 * south, RAIL_Y + 1.9, pz + Math.cos(heading) * f + sz * 0.6 * south], [0.25, 3.2, 0.25])
    box(root, roof, [px + sx * 0.3 * south, RAIL_Y + 3.6, pz + sz * 0.3 * south], [2.8, 0.2, 12.5], [0, heading, 0])
  }

  // ─── 隧道口：拱形门脸贴着山面，后面一截深色衬砌 ─────────────────────────────
  const archRing = new THREE.Shape()
  const outer = TUNNEL_HALF_WIDTH + 0.6
  archRing.moveTo(-outer, 0)
  archRing.lineTo(-outer, TUNNEL_WALL_HEIGHT)
  archRing.absarc(0, TUNNEL_WALL_HEIGHT, outer, Math.PI, 0, true)
  archRing.lineTo(outer, 0)
  archRing.lineTo(TUNNEL_HALF_WIDTH, 0)
  archRing.lineTo(TUNNEL_HALF_WIDTH, TUNNEL_WALL_HEIGHT)
  archRing.absarc(0, TUNNEL_WALL_HEIGHT, TUNNEL_HALF_WIDTH, 0, Math.PI, false)
  archRing.lineTo(-TUNNEL_HALF_WIDTH, 0)
  archRing.closePath()
  const portalGeo = ctx.geometry(
    new THREE.ExtrudeGeometry(archRing, { depth: 0.8, bevelEnabled: false, curveSegments: 14 }),
  )
  for (const tunnel of TUNNELS) {
    const [ix, iz] = tunnel.inward
    const [px, pz] = tunnel.id === 'west' ? westPortalFace() : [tunnel.portal[0], tunnel.portal[1]]
    const portal = new THREE.Group()
    portal.position.set(px, TUNNEL_BOTTOM, pz)
    portal.rotation.y = Math.atan2(-ix, -iz)
    root.add(portal)
    ctx.add(portal, portalGeo, 0xc3bda8, [0, 0, -0.4])
    const depth = tunnel.depth
    box(portal, 0x151b1d, [0, 2.2, -depth], [3.4, 4.5, 0.3])
    box(portal, 0x42423c, [0, -0.05, -depth / 2], [3.3, 0.3, depth])
    for (const side of [-1, 1]) box(portal, 0x45453d, [side * 1.7, 1.75, -depth / 2], [0.15, 3, depth])
    box(portal, 0x353b39, [0, 4.55, -depth / 2], [3.5, 0.2, depth])
  }

  // ─── 台地小镇 ─────────────────────────────────────────────────────────────────
  /** 小镇坐标 (u, v) → 世界 (x, z)。 */
  const villagePoint = (u: number, v: number): [number, number] => [
    VILLAGE.origin[0] + u * VILLAGE.up[0] + v * -VILLAGE.up[1],
    VILLAGE.origin[1] + u * VILLAGE.up[1] + v * VILLAGE.up[0],
  ]
  /** 房子正面朝下坡（朝湖）。 */
  const facingLake = Math.atan2(-VILLAGE.up[0], -VILLAGE.up[1])

  function chalet(x: number, z: number, y: number, scale = 1, rotation = facingLake) {
    const group = new THREE.Group()
    root.add(group)
    group.position.set(x, y, z)
    group.rotation.y = rotation
    group.scale.setScalar(scale)
    box(group, 0xc4bc9d, [0, 0.18, 0], [7, 0.36, 6.4])
    box(group, 0xe6dfc7, [0, 1.25, 0], [6, 2.2, 5])
    box(group, wood, [0, 3.4, 0], [6, 2.1, 5])
    ctx.add(group, gable, wood, [0, 4.45, 0], [6, 1.7, 5])
    ctx.add(group, gable, roof, [0, 4.45, 0], [7.4, 1.9, 6.5])
    box(group, 0x756955, [2, 5.5, -0.7], [0.65, 2, 0.7])
    for (const sx of [-2, 0, 2])
      for (const wy of [1.35, 3.55]) {
        box(group, 0x443c32, [sx, wy, 2.52], [1.05, 1.2, 0.14])
        ctx.add(group, ctx.box, 0xffffff, [sx, wy, 2.61], [0.73, 0.88, 0.05], [0, 0, 0], ctx.glow)
        box(group, wood, [sx, wy, 2.66], [0.07, 0.95, 0.08])
      }
    box(group, 0x392f28, [0, 1, 2.68], [1, 1.9, 0.12])
    box(group, 0x906c47, [0, 2.6, 3], [6.6, 0.2, 1.3])
    for (const sx of [-3, -2, -1, 0, 1, 2, 3]) box(group, wood, [sx, 3, 3.55], [0.12, 0.9, 0.12])
    box(group, wood, [0, 3.4, 3.55], [6.2, 0.12, 0.12])
    for (const sx of [-2, 2]) {
      box(group, 0x846346, [sx, 2.95, 3.65], [1.6, 0.32, 0.42])
      for (let f = 0; f < 5; f++)
        ctx.add(group, ctx.sphere, 0xbe4655, [sx - 0.6 + f * 0.3, 3.17, 3.65], [0.23, 0.2, 0.23])
    }
    box(group, stone, [0, 0.15, 3.1], [1.6, 0.3, 0.8])
  }

  /** 这个点能不能放一栋房子：在小镇里、台面平、不压路堤、不压湖、和已放的不挤。 */
  const placed: [number, number][] = []
  const housePlot = (x: number, z: number) => {
    if (villageMask(x, z) < 0.85) return false
    if (railbedRelief(x, z) > 0.3) return false
    const target = goldenPeakHeight(x, z)
    if (target < GROUND_Y - 0.05) return false
    for (const [dx, dz] of [
      [3, 3],
      [-3, 3],
      [3, -3],
      [-3, -3],
    ] as const)
      if (Math.abs(goldenPeakHeight(x + dx, z + dz) - target) > 0.15) return false
    return !placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 8.8)
  }
  const houses: { x: number; z: number; y: number }[] = []
  let churchPlaced = false
  for (let level = 0; level < VILLAGE.levels.length; level++) {
    const lowU = level === 0 ? 0 : VILLAGE.levels[level - 1]!.u
    const highU = VILLAGE.levels[level]!.u
    for (let v = -44; v <= 44; v += 4) {
      const vj = v + (seedUnit(level * 29 + v) - 0.5) * 1.6
      const from = level === 0 ? 4 : villageTerraceEdge(level - 1, vj) + 1
      const to = villageTerraceEdge(level, vj)
      const u = (from + to) / 2 + (seedUnit(level * 31 + v + 7) - 0.5) * 1.2
      if (to - from < 7 || u < lowU || u > highU + 2) continue
      const [x, z] = villagePoint(u, vj)
      if (!housePlot(x, z)) continue
      const y = goldenPeakHeight(x, z)
      placed.push([x, z])
      // 教堂：第二级台地上离湖最近的那一块，作小镇的锚点。
      if (!churchPlaced && level === 1) {
        churchPlaced = true
        const church = new THREE.Group()
        church.position.set(x, y, z)
        church.rotation.y = facingLake
        root.add(church)
        box(church, 0xe9e5d6, [0, 3, 0], [5, 6, 8])
        ctx.add(church, gable, roof, [0, 6, 0], [5.8, 2, 9], [0, Math.PI / 2, 0])
        box(church, 0xe9e5d6, [0, 5, 3.4], [2.8, 10, 2.8])
        ctx.add(church, cone, roof, [0, 12, 3.4], [2.2, 5, 2.2], [0, Math.PI / 4, 0])
        for (const sx of [-2.55, 2.55]) for (const sz of [-2, 1]) box(church, 0x526975, [sx, 3, sz], [0.12, 1.8, 0.8])
        box(church, 0x453b30, [0, 1.2, 4.85], [1.1, 2.4, 0.12])
        box(church, 0x524c42, [0, 14.9, 3.4], [0.12, 1, 0.12])
        box(church, 0x524c42, [0, 15, 3.4], [0.65, 0.12, 0.12])
        continue
      }
      houses.push({ x, z, y })
      chalet(x, z, y, 1.05, facingLake + (seedUnit(level * 7 + v) - 0.5) * 0.25)
    }
  }
  root.userData.villageHouses = houses.length
  // 台与台之间的石砌挡土墙（高度场里那 1 单位宽的坡按 1.5 采样画不直，用一排石块立起来）。
  for (let level = 0; level < VILLAGE.levels.length; level++) {
    const low = GROUND_Y + (level === 0 ? 0 : VILLAGE.levels[level - 1]!.h)
    const high = GROUND_Y + VILLAGE.levels[level]!.h
    for (let v = -46; v <= 46; v += 2) {
      const u = villageTerraceEdge(level, v) + 0.5
      const [x, z] = villagePoint(u, v)
      if (villageMask(x, z) < 0.9 || railbedRelief(x, z) > 0.5) continue
      const tone = seedUnit(level * 61 + v) < 0.5 ? 0xb3aa91 : 0xa59c83
      box(root, tone, [x, (low + high) / 2 - 0.2, z], [2.1, high - low + 0.5, 1.1], [0, facingLake, 0])
      box(root, 0xcfc6ad, [x, high + 0.12, z], [2.15, 0.25, 1.3], [0, facingLake, 0])
    }
  }
  // 台与台之间的石阶：每级两道，从下一级台面爬上来。
  for (let level = 0; level < VILLAGE.levels.length - 1; level++)
    for (const v of [-14 + level * 3, 12 - level * 4]) {
      const edge = villageTerraceEdge(level, v)
      const low = GROUND_Y + (level === 0 ? 0 : VILLAGE.levels[level - 1]!.h)
      const high = GROUND_Y + VILLAGE.levels[level]!.h
      const steps = 6
      for (let k = 0; k < steps; k++) {
        const [x, z] = villagePoint(edge - 1.6 + (k / steps) * 2.6, v)
        if (villageMask(x, z) < 0.9) break
        box(root, 0xbfb69c, [x, low + ((k + 0.5) / steps) * (high - low) - 0.1, z], [2, (high - low) / steps + 0.2, 0.5], [0, facingLake, 0])
      }
    }
  // 湖岸步道与码头、路灯。
  for (let v = -30; v <= 34; v += 1.2) {
    const [x, z] = villagePoint(3, v)
    if (villageMask(x, z) < 0.6 || goldenPeakHeight(x, z) < GROUND_Y - 0.2) continue
    box(root, 0xc5b48b, [x, GROUND_Y + 0.07, z], [1.4, 0.12, 2.2], [0, facingLake, 0])
    if (Math.round(v / 1.2) % 7 === 0) {
      ctx.beam(root, [x, GROUND_Y, z], [x, GROUND_Y + 2.6, z], 0.08, 0x3f3a33)
      ctx.add(root, ctx.box, 0xffffff, [x, GROUND_Y + 2.75, z], [0.35, 0.4, 0.35], [0, 0, 0], ctx.glow)
    }
  }
  for (const v of [-8, 10]) {
    const [sx, sz] = villagePoint(1, v)
    const dirX = -VILLAGE.up[0],
      dirZ = -VILLAGE.up[1]
    for (let k = 0; k < 14; k++) {
      const x = sx + dirX * k * 0.6,
        z = sz + dirZ * k * 0.6
      box(root, 0xa28259, [x, LAKE_Y + 0.9, z], [2.4, 0.18, 0.5], [0, facingLake, 0])
      if (k % 4 === 0)
        for (const side of [-1, 1])
          box(root, wood, [x + dirZ * side * 1.1, LAKE_Y - 0.6, z - dirX * side * 1.1], [0.2, 3.2, 0.2])
    }
  }

  // 站楼：比民居大一号，坐在最上一级的车站台上，正对月台。
  chalet(STATION_BUILDING.x, STATION_BUILDING.z, RAIL_Y, 1.05, facingLake)

  // ─── 针叶树 ─────────────────────────────────────────────────────────────────
  const tree = (x: number, y: number, z: number, height: number, radius: number, seed: number) => {
    ctx.add(root, trunk, 0x65523c, [x, y + height * 0.24, z], [0.22, height * 0.55, 0.22])
    for (let tier = 0; tier < 3; tier++)
      ctx.add(
        root,
        cone,
        tier === 2 ? 0x5e8247 : tier === 1 ? 0x3f6c46 : 0x335c3d,
        [x + 0.1 * tier, y + height * (0.4 + tier * 0.19), z],
        [radius * (1 - tier * 0.23), height * 0.63, radius * (1 - tier * 0.23)],
        [0, seedUnit(seed + 31) * 6.28, 0],
      )
  }
  // 圆顶山每一级台面上的一排排树：层次感的关键（岩块 / 树 / 岩块 / 树……）。
  massifLedgeSpots().forEach((p, k) => {
    const height = (4.2 + seedUnit(k * 5) * 2.8) * p.scale,
      radius = (1.25 + seedUnit(k * 5 + 2) * 0.5) * p.scale
    tree(p.x, p.y, p.z, height, radius, k)
  })
  const treeSpots: { x: number; z: number; radius: number }[] = []
  for (let i = 0; i < 16000; i++) {
    const x = -205 + seedUnit(i * 7 + 12) * 410,
      z = -245 + seedUnit(i * 7 + 13) * 445,
      h = goldenPeakHeight(x, z)
    if (h < GROUND_Y + 0.3 || h > 72 || riverDistance(x, z) < 4.5 || inTown(x, z)) continue
    if (railbedRelief(x, z) > 0.3) continue
    // 远山不长树（蓝灰色，读成远处）。
    if (ridgeRelief(x, z) > rimRelief(x, z) + 0.5) continue
    // 圆顶山的退台面交给上面那几排；这里只种山顶和背坡。
    const { theta } = domeInset(x, z)
    if (massifRelief(x, z) > 0.3 && terraceWeight(theta) > 0.3 && h < 64) continue
    const radius = 1.5 + seedUnit(i + 53) * 1.4
    if (
      [
        [-radius, 0],
        [radius, 0],
        [0, -radius],
        [0, radius],
        [0, 0],
      ].some(([dx, dz]) => goldenPeakTerrainAt(x + dx!, z + dz!) !== 'background')
    )
      continue
    const slope = Math.max(Math.abs(goldenPeakHeight(x + 1, z) - h), Math.abs(goldenPeakHeight(x, z + 1) - h))
    if (slope > 0.95 || wobble(x, z, 0.065) < -0.25 || seedUnit(i + 500) < 0.25) continue
    const height = 4 + seedUnit(i + 92) * 5.5
    treeSpots.push({ x, z, radius })
    tree(x, h, z, height, radius, i)
    if (i % 4 === 0)
      ctx.add(root, ctx.rock, 0x9b9479, [x + radius * 0.7, h + 0.2, z], [1.1, 0.8, 0.9], [0, i, 0])
  }
  root.userData.treeSpots = treeSpots
  // 草甸外缘一圈大块灰色圆石，三五成堆，堆边几棵树（概念图里林带与草甸的交界）。
  for (let i = 0; i < 260; i++) {
    const a = seedUnit(i * 5 + 7000) * Math.PI * 2
    const edge = 1.02 + 0.08 * seedUnit(i * 5 + 7001)
    const wob = 1 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5 - 0.7) + 0.04 * Math.sin(a * 7 + 2)
    const x = VALLEY.x + Math.cos(a) * VALLEY.rx * edge * wob,
      z = VALLEY.z + Math.sin(a) * VALLEY.rz * edge * wob
    if (goldenPeakTerrainAt(x, z) !== 'background' || inTown(x, z)) continue
    const h = goldenPeakHeight(x, z)
    if (h > GROUND_Y + 4 || h < GROUND_Y - 0.5) continue
    const n = 2 + Math.floor(seedUnit(i + 7100) * 3)
    for (let k = 0; k < n; k++) {
      const s = 1.2 + seedUnit(i * 7 + k + 7200) * 2.4
      const ox = (seedUnit(i * 7 + k + 7300) - 0.5) * 5,
        oz = (seedUnit(i * 7 + k + 7400) - 0.5) * 5
      if (goldenPeakTerrainAt(x + ox, z + oz) !== 'background') continue
      ctx.add(root, ctx.rock, k % 2 ? 0xa9a597 : 0x908d82, [x + ox, goldenPeakHeight(x + ox, z + oz) + s * 0.25, z + oz], [s, s * 0.75, s * 0.9], [0, i + k, 0])
    }
  }
  // 湖岸与圆顶山脚的石块。
  for (let i = 0; i < 1600; i++) {
    const x = -140 + seedUnit(i * 3 + 2000) * 240,
      z = -100 + seedUnit(i * 3 + 2001) * 85
    const h = goldenPeakHeight(x, z),
      s = 0.9 + seedUnit(i + 2400) * 2.2
    if (h < LAKE_Y - 0.6 || h > GROUND_Y + 1.5 || inTown(x, z) || railbedRelief(x, z) > 0.3) continue
    if (goldenPeakTerrainAt(x, z) !== 'background') continue
    ctx.add(root, ctx.rock, i % 3 ? 0xb3a687 : 0x8a8774, [x, h + s * 0.12, z], [s, s * 0.65, s * 0.8], [0, i * 0.8, 0])
  }

  // ─── 索道：钢缆、两座钢架塔、中间站与山顶站 ──────────────────────────────────
  const valley = new THREE.Vector3(...ROPEWAY.valley)
  const shoulder = new THREE.Vector3(...ROPEWAY.shoulder)
  const summit = new THREE.Vector3(...ROPEWAY.summit)
  const cableAt = (a: THREE.Vector3, b: THREE.Vector3, t: number, sag: number) =>
    a
      .clone()
      .lerp(b, t)
      .add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0))
  for (const p of [shoulder, summit]) {
    const h = goldenPeakHeight(p.x, p.z)
    box(root, stone, [p.x, h + 0.3, p.z], [9, 0.8, 7.5])
    box(root, 0xd3c5a5, [p.x, (h + p.y) / 2, p.z], [7, p.y - h, 5])
    ctx.add(root, gable, roof, [p.x, p.y + 0.6, p.z], [8, 1.6, 6])
  }
  {
    const dx = shoulder.x - valley.x,
      dz = shoulder.z - valley.z,
      span = Math.hypot(dx, dz)
    const sideX = -dz / span,
      sideZ = dx / span
    for (const t of [0.34, 0.67]) {
      const p = cableAt(valley, shoulder, t, ROPEWAY.gondolaSag),
        h = goldenPeakHeight(p.x, p.z)
      // A 字钢架：两条腿往两侧叉开，顶上一根横梁托两根缆。
      for (const side of [-1, 1]) {
        ctx.beam(root, [p.x + sideX * side * 2.6, h, p.z + sideZ * side * 2.6], [p.x + sideX * side * 0.7, p.y + 0.3, p.z + sideZ * side * 0.7], 0.22, 0x5d6662)
        ctx.beam(root, [p.x + sideX * side * 1.9, h + (p.y - h) * 0.3, p.z + sideZ * side * 1.9], [p.x - sideX * side * 1.2, h + (p.y - h) * 0.62, p.z - sideZ * side * 1.2], 0.1, 0x5d6662)
      }
      box(root, 0x4f5854, [p.x, p.y + 0.35, p.z], [0.35, 0.35, 3.2], [0, Math.atan2(sideX, sideZ), 0])
    }
  }
  for (const [a, b, sag] of [
    [valley, shoulder, ROPEWAY.gondolaSag],
    [shoulder, summit, ROPEWAY.tramSag],
  ] as const) {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      span = Math.hypot(dx, dz)
    for (const side of [-1, 1]) {
      const off = new THREE.Vector3((-dz / span) * side * ROPEWAY.side, 0, (dx / span) * side * ROPEWAY.side)
      for (let i = 0; i < 40; i++) {
        const p = cableAt(a, b, i / 40, sag).add(off),
          q = cableAt(a, b, (i + 1) / 40, sag).add(off)
        ctx.beam(root, p.toArray(), q.toArray(), 0.055, 0x353e41, trunk)
      }
    }
  }

  // ─── 瀑布与河 ───────────────────────────────────────────────────────────────
  const fallMat = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xf4fbfc,
      emissive: 0x6d8890,
      transparent: true,
      opacity: 0.96,
      roughness: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  const clock = { value: 0 }
  fallMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlowTime = clock
    shader.vertexShader =
      'varying vec3 flowP;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nflowP=position;')
    shader.fragmentShader =
      'uniform float uFlowTime; varying vec3 flowP;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat flow=.5+.5*sin((flowP.x+flowP.z)*9.+sin(flowP.y*.15+uFlowTime*2.)*.4); diffuseColor.rgb*=.92+.08*flow; diffuseColor.a*=.86+.14*flow;',
      )
    // 火瀑：瀑布上半截落在日照线以上时被染橙（与岩面同一条日照线）。
    patchAlpenglow(shader, glow, 'flowP.y')
  }
  fallMat.customProgramCacheKey = () => 'golden-fall-v4'
  {
    const path = waterfallPath()
    const positions: number[] = [],
      indices: number[] = []
    path.forEach((p, i) => {
      const t = i / (path.length - 1)
      const width = 2.2 + t * 2.4
      // 横向沿岩面切线（垂直于山心方向）。
      const dx = p.x - (-62),
        dz = p.z - (-112)
      const length = Math.hypot(dx, dz)
      const tx = -dz / length,
        tz = dx / length
      positions.push(p.x - tx * width, p.y, p.z - tz * width, p.x + tx * width, p.y, p.z + tz * width)
      if (i < path.length - 1) {
        const j = i * 2
        indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3)
      }
    })
    const fg = ctx.geometry(new THREE.BufferGeometry())
    fg.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    fg.setIndex(indices)
    fg.computeVertexNormals()
    const fall = new THREE.Mesh(fg, fallMat)
    fall.name = '岩壁瀑布'
    fall.renderOrder = 4
    root.add(fall)
    // 落水处一圈白沫。
    const foot = path.at(-1)!
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2
      ctx.add(root, ctx.sphere, 0xf2f6f6, [foot.x + Math.cos(a) * 2.2, LAKE_Y + 0.15, foot.z + Math.sin(a) * 1.6], [1.4, 0.35, 1.2])
    }
  }
  const streamParts: THREE.BufferGeometry[] = []
  for (const river of RIVERS)
    for (let j = 0; j < river.length - 1; j++) {
      const a = river[j]!,
        b = river[j + 1]!,
        n = 12
      for (let i = 0; i < n; i++) {
        const x = a[0] + ((b[0] - a[0]) * i) / n,
          z = a[1] + ((b[1] - a[1]) * i) / n
        const nx = a[0] + ((b[0] - a[0]) * (i + 1)) / n,
          nz = a[1] + ((b[1] - a[1]) * (i + 1)) / n
        const y = Math.max(LAKE_Y, goldenPeakHeight(x, z) + 0.25),
          ny = Math.max(LAKE_Y, goldenPeakHeight(nx, nz) + 0.25)
        // 峡谷溪只画谷口以下那段：再往上是陡的谷底，水带竖起来像第二条瀑布。
        if (Math.max(y, ny) > GROUND_Y + 4) continue
        const geo = new THREE.BufferGeometry()
        geo.setAttribute(
          'position',
          new THREE.Float32BufferAttribute([x - 1.3, y, z, x + 1.3, y, z, nx - 1.3, ny, nz, nx + 1.3, ny, nz], 3),
        )
        geo.setIndex([0, 2, 1, 1, 2, 3])
        geo.computeVertexNormals()
        streamParts.push(geo)
      }
    }
  if (streamParts.length) {
    const streams = ctx.geometry(mergeGeometries(streamParts)!)
    streamParts.forEach((g) => g.dispose())
    const riverMat = ctx.material(
      new THREE.MeshStandardMaterial({
        color: 0x70a9aa,
        roughness: 0.28,
        transparent: true,
        opacity: 0.76,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    const riverMesh = new THREE.Mesh(streams, riverMat)
    riverMesh.renderOrder = 4
    root.add(riverMesh)
  }
  ctx.flush()
  return {
    root,
    update(elapsed: number) {
      clock.value = elapsed
      ctx.glow.emissiveIntensity = 0.12 + 1.1 * (1 - readWorldAmbient(root.parent ?? root).daylight)
    },
    dispose() {
      ctx.dispose()
      root.clear()
    },
  }
}

export { villageCoords }
