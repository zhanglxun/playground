import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LowPolyModelContext, type Vec3 } from '../shared/lowPolyModelContext'
import { hashUnit, seedUnit } from '../shared/proceduralMath'
import { readWorldAmbient } from '../shared/softMist'
import { gablePrism } from '../blackSandCoast/blackSandGeometry'
import { type AlpenglowUniforms, patchAlpenglow } from './goldenPeakAlpenglow'
import {
  alpineCrownGeometry,
  alpineBoulderGeometry,
  broadleafGeometry,
} from './goldenPeakNatureGeometry'
import { HORN_PAD, HORN_SURFACE, MASSIF_PAD, MASSIF_SURFACE } from './goldenPeakMountainShape'
import { fallLip, waterfallPath, westPortalFace } from './goldenPeakMassif'
import { createWaterfallSpray } from './goldenPeakWaterfallSpray'
import { forestDensity, forestSpots } from './goldenPeakForest'
import {
  type BuildingKit,
  type HouseKind,
  buildHouse,
  buildPlatformCanopy,
  buildSwissStation,
  fieldStone,
  houseFootprint,
} from './goldenPeakBuildings'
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
  CUTTING_LENGTH,
  FALL_BEARING,
  GROUND_Y,
  LAKE_Y,
  RAIL_Y,
  RIVERS,
  VALLEY,
  VILLAGE,
  goldenPeakHeight,
  goldenPeakTerrainAt,
  inTown,
  lakeshoreMask,
  LAKE,
  HAMLETS,
  meadowPathDistance,
  railbedRelief,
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
  const crown = ctx.geometry(alpineCrownGeometry())
  const boulder = ctx.geometry(alpineBoulderGeometry())
  const broadleaf = ctx.geometry(broadleafGeometry())
  const foliage = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }),
  )
  const nature = ctx.material(new THREE.MeshStandardMaterial({ roughness: 0.96 }))
  const shrub = (x: number, y: number, z: number, r: number, seed: number) => {
    ctx.add(
      root,
      boulder,
      seedUnit(seed) > 0.5 ? 0x7b9455 : 0x647f4e,
      [x, y + r * 0.26, z],
      [r, r * 0.6, r * 0.83],
      [0, seed, 0],
      nature,
    )
  }
  const gable = ctx.geometry(gablePrism())
  const cone = ctx.geometry(new THREE.ConeGeometry(1, 1, 7))
  const trunk = ctx.geometry(new THREE.CylinderGeometry(0.6, 1, 1, 5, 1, true))
  const box = (p: THREE.Object3D, c: number, pos: Vec3, size: Vec3, rot: Vec3 = [0, 0, 0]) =>
    ctx.add(p, ctx.box, c, pos, size, rot)
  const stone = 0xb8b09a,
    wood = 0x6f4530,
    roof = 0x3e4a50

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
    return {
      x: a[0] + (b[0] - a[0]) * t,
      z: a[2] + (b[2] - a[2]) * t,
      heading: Math.atan2(b[0] - a[0], b[2] - a[2]),
    }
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
      box(
        root,
        0x65685e,
        [mid.x + nx * 1.6, RAIL_Y + 0.9, mid.z + nz * 1.6],
        [0.07, 0.08, SPAN],
        [0, mid.heading, 0],
      )
      for (const f of [-0.5, 0])
        ctx.beam(
          root,
          [
            mid.x + nx * 1.6 + Math.sin(mid.heading) * SPAN * f,
            RAIL_Y - 0.7,
            mid.z + nz * 1.6 + Math.cos(mid.heading) * SPAN * f,
          ],
          [
            mid.x + nx * 1.6 + Math.sin(mid.heading) * SPAN * f,
            RAIL_Y + 0.95,
            mid.z + nz * 1.6 + Math.cos(mid.heading) * SPAN * f,
          ],
          0.05,
          0x5f625b,
        )
    }
    // 桥墩：落到湖底或地面，下粗上细。
    const pier = along(s - SPAN / 2)
    const base = Math.min(goldenPeakHeight(pier.x, pier.z), LAKE_Y - 0.5)
    box(
      root,
      stone,
      [pier.x, (base + springY) / 2, pier.z],
      [1.25, springY - base, 3.4],
      [0, pier.heading, 0],
    )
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
      box(
        root,
        0x535456,
        [mx + nx * 0.7 * side, RAIL_Y + 0.02, mz + nz * 0.7 * side],
        [0.09, 0.14, length + 0.1],
        [0, heading, 0],
      )
    for (let t = (sleeper % 1.1) / Math.max(length, 0.001); t < 1; t += 1.1 / length)
      box(
        root,
        0x675548,
        [a[0] + dx * t, RAIL_Y - 0.12, a[2] + dz * t],
        [2.3, 0.15, 0.22],
        [0, heading, 0],
      )
    sleeper += length
  }

  // ─── 车站：月台在轨道南侧，站楼（火车站兼索道谷底站）在月台后 ────────────────
  const kit: BuildingKit = { ctx, gable, cone, boulder }
  {
    const st = RAIL_ROUTE[STATION_INDEX]!
    const next = RAIL_ROUTE[STATION_INDEX + 1]!
    const tx = next[0] - st[0],
      tz = next[2] - st[2],
      tl = Math.hypot(tx, tz)
    // 垂直于轨道、朝镇子（+z）的一侧。
    let nx = -tz / tl,
      nz = tx / tl
    if (nz < 0) {
      nx = -nx
      nz = -nz
    }
    const facing = Math.atan2(nx, nz)
    const platform = new THREE.Group()
    platform.position.set(st[0] + nx * 2.9, RAIL_Y, st[2] + nz * 2.9)
    platform.rotation.y = facing
    root.add(platform)
    platform.userData.consolidate = true
    buildPlatformCanopy(kit, platform, 16)
    buildSwissStation(
      kit,
      root,
      STATION_BUILDING.x,
      RAIL_Y,
      STATION_BUILDING.z,
      facing,
      ROPEWAY.valley[1] - RAIL_Y,
    )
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
  /**
   * 东隧道口的路堑：尖峰网格在路堑里是整块挖掉的（着色器 discard），两侧本该是切开的山体，
   * 却什么也没画，露出下面的草地——读成"山上凹进去一块、里面搭了个门"。这里按山区铁路的
   * 做法补上：两侧倾斜的干砌石护墙（斜度与挖切面一致，墙背正好贴着山面），洞门外一道带
   * 压顶的石端墙，墙头与路堑口几块落石。
   */
  function eastCutting(portal: THREE.Group, px: number, pz: number, ix: number, iz: number) {
    const batter = 0.55
    const lean = Math.atan(batter)
    // 局部 +x 在世界里的方向（portal 绕 y 转了 atan2(-ix, -iz)）。
    const ax = -iz,
      az = ix
    const surfaceAt = (along: number, across: number) =>
      GROUND_Y + HORN_SURFACE.height(px - ix * along + ax * across, pz - iz * along + az * across)
    for (let along = 0.6; along < CUTTING_LENGTH - 0.5; along += 0.9)
      for (const side of [-1, 1]) {
        // 墙顶 = 挖切面与山面的交线：沿切面往外走，直到山面低过切面。
        let top = RAIL_Y
        for (let y = RAIL_Y + 0.5; y < RAIL_Y + 30; y += 0.5) {
          const across = 2.7 + batter * (y - RAIL_Y)
          if (surfaceAt(along, side * across) < y) break
          top = y
        }
        const hh = top - RAIL_Y
        if (hh < 0.6) continue
        const mid = RAIL_Y + hh / 2
        const across = 2.7 + 0.45 + batter * (mid - RAIL_Y)
        const tone = seedUnit(along * 7 + side) < 0.5 ? 0xa9a291 : 0x9c9585
        box(
          portal,
          tone,
          [side * across, mid - TUNNEL_BOTTOM, along],
          [0.9, hh / Math.cos(lean) + 0.3, 1.0],
          [0, 0, -side * lean],
        )
        // 压顶石。
        box(
          portal,
          0xc0b9a6,
          [side * (2.7 + 0.45 + batter * hh), top - TUNNEL_BOTTOM + 0.15, along],
          [1.3, 0.3, 1.05],
        )
        if (seedUnit(along * 13 + side * 3) < 0.45) {
          const bx = px - ix * along + ax * side * (3.6 + batter * hh),
            bz = pz - iz * along + az * side * (3.6 + batter * hh)
          const size = 0.9 + seedUnit(along + side * 5) * 1.2
          ctx.add(root, boulder, 0x9a958b, [bx, goldenPeakHeight(bx, bz) + size * 0.1, bz], [size * 1.3, size * 0.7, size], [0, along, 0])
        }
      }
    // 端墙：洞门外一道石墙（拱门处开口），宽到挖切面、高 7，墙顶压一道檐石。
    // 端墙砌到山面：取墙线上中间与两侧挖切面处的山面高度，最低 7.2。
    let headH = 7.2
    for (const across of [0, 2, -2, 3.5, -3.5])
      headH = Math.max(headH, surfaceAt(-0.45, across) - TUNNEL_BOTTOM + 0.6)
    headH = Math.min(headH, 11)
    const headW = 2 * (2.7 + batter * headH) + 1.2
    const archTop = TUNNEL_WALL_HEIGHT + TUNNEL_HALF_WIDTH + 0.7
    const opening = TUNNEL_HALF_WIDTH + 0.65
    for (const side of [-1, 1]) {
      const w = headW / 2 - opening
      box(portal, 0xb0a998, [side * (opening + w / 2), headH / 2 - 0.2, 0.45], [w, headH, 0.9])
    }
    box(portal, 0xb0a998, [0, (archTop + headH) / 2 - 0.2, 0.45], [opening * 2 + 0.1, headH - archTop, 0.9])
    box(portal, 0xc6bfac, [0, headH - 0.1, 0.6], [headW + 0.4, 0.45, 1.2])
    // 墙面石缝：一道道错落的横缝，读成一层层砌起来的石头，不是一块浇出来的板。
    for (let y = 1.1; y < headH - 0.4; y += 1.05) {
      const half = headW / 2 - 0.2
      for (let x = -half; x < half; x += 1.6 + seedUnit(y * 7 + x) * 1.4) {
        const len = 0.9 + seedUnit(y * 13 + x) * 1.6
        if (Math.abs(x + len / 2) < opening + 0.2 && y < archTop + 0.2) continue
        box(portal, 0x8f897b, [x + len / 2, y, 0.92], [len, 0.07, 0.04])
      }
    }
    // 两侧壁柱。
    for (const side of [-1, 1])
      box(portal, 0xa7a08f, [side * (headW / 2 - 0.5), headH / 2 - 0.2, 1.0], [1.0, headH, 0.5])
    // 墙顶一排落石与灌木，把墙接进山坡。
    for (let k = 0; k < 7; k++) {
      const across = -headW / 2 + (k + 0.5) * (headW / 7)
      const bx = px - ix * -0.2 + ax * across,
        bz = pz - iz * -0.2 + az * across
      const size = 1 + seedUnit(k + 4200) * 1.1
      if (k % 2)
        shrub(bx, TUNNEL_BOTTOM + headH + 0.1, bz, size * 0.9, k + 4200)
      else
        ctx.add(root, boulder, 0x8f8a80, [bx, TUNNEL_BOTTOM + headH + size * 0.25, bz], [size * 1.3, size * 0.75, size], [0.1, k, 0])
    }
    // 洞门两侧的扶壁。
    for (const side of [-1, 1]) box(portal, 0xa39c8b, [side * (2.75 + 0.2), 1.6, 1.0], [0.8, 3.4, 0.9])
    // 洞口上方的山面上几块凸出的岩石，把端墙接进山体。
    for (let k = 0; k < 6; k++) {
      const across = (seedUnit(k + 4100) - 0.5) * headW * 1.1
      const bx = px + ix * 1.5 + ax * across,
        bz = pz + iz * 1.5 + az * across
      const size = 1.4 + seedUnit(k + 4110) * 1.6
      ctx.add(root, boulder, 0x8f8a80, [bx, Math.max(TUNNEL_BOTTOM + headH, goldenPeakHeight(bx, bz)) - size * 0.2, bz], [size * 1.4, size * 0.8, size], [0.2, k, 0.1])
    }
  }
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
    for (const side of [-1, 1])
      box(portal, 0x45453d, [side * 1.7, 1.75, -depth / 2], [0.15, 3, depth])
    box(portal, 0x353b39, [0, 4.55, -depth / 2], [3.5, 0.2, depth])
    if (tunnel.id === 'east') eastCutting(portal, px, pz, ix, iz)
  }

  // ─── 台地小镇 ─────────────────────────────────────────────────────────────────
  /** 小镇坐标 (u, v) → 世界 (x, z)。 */
  const villagePoint = (u: number, v: number): [number, number] => [
    VILLAGE.origin[0] + u * VILLAGE.up[0] + v * -VILLAGE.up[1],
    VILLAGE.origin[1] + u * VILLAGE.up[1] + v * VILLAGE.up[0],
  ]
  /** 房子正面朝下坡（朝湖）。 */
  const facingLake = Math.atan2(-VILLAGE.up[0], -VILLAGE.up[1])

  /**
   * 这块地能不能放一栋占地 `radius` 的房子：在小镇里、台面平、不压路堤与湖、离车站够远、
   * 和已放的房子留出各自半径之和再多一点的距离（挨得近一些才像山里的老镇）。
   */
  const railDistance = (x: number, z: number) => {
    let best = Infinity
    for (let i = 0; i < RAIL_ROUTE.length - 1; i++) {
      const a = RAIL_ROUTE[i]!,
        b = RAIL_ROUTE[i + 1]!
      const ex = b[0] - a[0],
        ez = b[2] - a[2]
      const t = THREE.MathUtils.clamp(((x - a[0]) * ex + (z - a[2]) * ez) / (ex * ex + ez * ez || 1), 0, 1)
      best = Math.min(best, Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t))
    }
    return best
  }
  const placed: { x: number; z: number; r: number }[] = []
  const housePlot = (x: number, z: number, radius: number) => {
    if (villageMask(x, z) < 0.85 && lakeshoreMask(x, z) < 0.85) return false
    if (railbedRelief(x, z) > 0.3) return false
    if (Math.hypot(x - STATION_BUILDING.x, z - STATION_BUILDING.z) < 9.5 + radius) return false
    // 整栋房子（不只是中心点）离轨道中线至少 3.5：不压轨道、不贴着车跑。
    if (railDistance(x, z) < radius + 3.5) return false
    if (meadowPathDistance(x, z) < radius + 1) return false
    const target = goldenPeakHeight(x, z)
    if (target < GROUND_Y - 0.05) return false
    const k = radius * 0.6
    for (const [dx, dz] of [
      [k, k],
      [-k, k],
      [k, -k],
      [-k, -k],
      [k, 0],
      [-k, 0],
      [0, k],
      [0, -k],
    ] as const)
      if (Math.abs(goldenPeakHeight(x + dx, z + dz) - target) > 0.55) return false
    return !placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + radius + 0.2)
  }
  const houses: { x: number; z: number; y: number; kind: HouseKind }[] = []
  /** 镇里的花园树：房子之间留一块空地种一两棵圆冠树，镇子不是一张房子的方阵。 */
  const gardenTree = (x: number, z: number, seed: number) => {
    const y = goldenPeakHeight(x, z)
    const size = 0.85 + 0.3 * seedUnit(seed + 5)
    ctx.add(
      root,
      broadleaf,
      [0x86a855, 0x799d4d, 0x97b35d][Math.floor(seedUnit(seed + 9) * 3)]!,
      [x, y - 0.15, z],
      [3 * size, 5.4 * size, 3 * size],
      [0, seed, 0],
      foliage,
    )
  }
  // 教堂：第二级台地上离湖最近、够大的一块，作小镇的锚点。
  for (let v = -6; v <= 30; v += 2) {
    const u = (villageTerraceEdge(0, v) + VILLAGE.levels[0]!.bank + villageTerraceEdge(1, v)) / 2
    const [x, z] = villagePoint(u, v)
    if (!housePlot(x, z, 5)) continue
    const y = goldenPeakHeight(x, z)
    placed.push({ x, z, r: 5 })
    const church = new THREE.Group()
    church.position.set(x, y, z)
    church.rotation.y = facingLake
    root.add(church)
    church.userData.consolidate = true
    box(church, 0xeeeadc, [0, 3, 0], [5, 6, 8])
    ctx.add(church, gable, roof, [0, 6, 0], [5.8, 2.2, 9], [0, Math.PI / 2, 0])
    box(church, 0xeeeadc, [0, 6, 3.4], [2.8, 12, 2.8])
    box(church, 0x3d352d, [0, 10.3, 4.82], [0.9, 1.2, 0.06])
    ctx.add(church, cone, 0x3f444b, [0, 14.8, 3.4], [2.1, 5.6, 2.1], [0, Math.PI / 4, 0])
    for (const sx of [-2.55, 2.55])
      for (const sz of [-2, 1]) box(church, 0x526975, [sx, 3, sz], [0.12, 1.8, 0.8])
    box(church, 0x453b30, [0, 1.2, 4.85], [1.1, 2.4, 0.12])
    box(church, 0x524c42, [0, 18, 3.4], [0.12, 1, 0.12])
    box(church, 0x524c42, [0, 18.1, 3.4], [0.65, 0.12, 0.12])
    break
  }
  let hotels = 0
  // 湖岸房带：沿湖东岸、南岸一字排开，正脸朝湖。
  for (let i = 0; i < 600; i++) {
    const a = seedUnit(i * 5 + 1601) * Math.PI * 2
    const q = 1.3 + seedUnit(i * 5 + 1602) * 0.4
    const c = Math.cos(LAKE.rotation),
      sn = Math.sin(LAKE.rotation)
    const lu = Math.cos(a) * q * LAKE.rx,
      lv = Math.sin(a) * q * LAKE.rz
    const x = LAKE.x + lu * c - lv * sn,
      z = LAKE.z + lu * sn + lv * c
    if (lakeshoreMask(x, z) < 0.85) continue
    const roll = seedUnit(i * 5 + 1603)
    const kind: HouseKind = roll < 0.5 ? 'townhouse' : roll < 0.9 ? 'chalet' : 'hut'
    const seed = i * 11 + 5003
    const { w, d } = houseFootprint(kind, seed)
    const radius = Math.hypot(w, d) / 2
    if (!housePlot(x, z, radius)) continue
    placed.push({ x, z, r: radius })
    // 正脸背向湖心（朝镜头与草甸），各自偏转；湖那一面也开窗（见 buildHouse）。
    const facing = Math.atan2(x - LAKE.x, z - LAKE.z) + (seedUnit(i + 1607) - 0.5) * 0.6
    const y = goldenPeakHeight(x, z)
    buildHouse(kit, root, kind, x, y, z, facing, seed).userData.consolidate = true
    houses.push({ x, z, y, kind })
  }
  // 山谷四周的小村落：林缘与山坡上的林间空地里两三栋木屋或仓房，正脸朝山谷。
  // 坡地上的房子坐在高石基上（取占地四角最高处当地坪，石基砌到最低处以下）。
  HAMLETS.forEach((hamlet, hi) => {
    let built = 0
    for (let i = 0; i < 260 && built < hamlet.houses; i++) {
      const a = seedUnit(hi * 1000 + i * 3 + 1) * Math.PI * 2
      const r = Math.sqrt(seedUnit(hi * 1000 + i * 3 + 2)) * hamlet.r * 0.8
      const x = hamlet.x + Math.cos(a) * r,
        z = hamlet.z + Math.sin(a) * r
      const kind: HouseKind = seedUnit(hi * 1000 + i * 3 + 3) < 0.6 ? 'chalet' : 'hut'
      const seed = hi * 977 + i * 13 + 7
      const { w, d } = houseFootprint(kind, seed)
      const radius = Math.hypot(w, d) / 2
      if (goldenPeakTerrainAt(x, z) !== 'background') continue
      if (railDistance(x, z) < radius + 4 || meadowPathDistance(x, z) < radius + 1) continue
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + radius + 1.5)) continue
      const k = radius * 0.7
      const heights = [
        [k, k],
        [-k, k],
        [k, -k],
        [-k, -k],
        [0, 0],
      ].map(([dx, dz]) => goldenPeakHeight(x + dx!, z + dz!))
      const top = Math.max(...heights),
        low = Math.min(...heights)
      if (low < LAKE_Y + 0.3 || top - low > 2.6) continue
      placed.push({ x, z, r: radius })
      const facing =
        Math.atan2(0 - x, 20 - z) + (seedUnit(hi * 1000 + i + 9) - 0.5) * 0.7
      buildHouse(kit, root, kind, x, top, z, facing, seed, top - low + 1.3).userData.consolidate = true
      houses.push({ x, z, y: top, kind })
      built++
    }
  })
  // 房子：在台面上随机取点、能放就放。大小、样式、朝向各不相同——
  // 湖边一两座大旅馆，其余是木屋与彩色石墙小楼混着，镇边散几座原木仓房，五分之一是花园。
  for (let i = 0; i < 2400; i++) {
    // 湖边三级台地，加上车站台上站房两侧——车站周围本来就是镇子最热闹的地方。
    const u = 4 + seedUnit(i * 3 + 801) * 44
    const v = -44 + seedUnit(i * 3 + 802) * 88
    const level = u < villageTerraceEdge(0, v) ? 0 : u < villageTerraceEdge(1, v) ? 1 : 2
    const roll = seedUnit(i * 3 + 803)
    const edgeOfTown = Math.abs(v) > 32 && roll < 0.5
    const kind: HouseKind =
      level === 0 && hotels < 2 && roll < 0.08
        ? 'hotel'
        : edgeOfTown && roll < 0.16
          ? 'hut'
          : roll < 0.52
            ? 'chalet'
            : 'townhouse'
    const seed = i * 7 + 13
    const { w, d } = houseFootprint(kind, seed)
    const radius = Math.hypot(w, d) / 2
    const [x, z] = villagePoint(u, v)
    if (!housePlot(x, z, radius)) continue
    placed.push({ x, z, r: radius })
    if (kind !== 'hotel' && seedUnit(i + 911) < 0.12) {
      gardenTree(x - 0.8, z + 0.6, i)
      if (seedUnit(i + 913) < 0.6) gardenTree(x + 1.6, z - 1.2, i + 1)
      continue
    }
    if (kind === 'hotel') hotels++
    // 多数正脸朝湖，带一点各自的偏转；约五分之一侧身（山墙朝邻居）。
    const turn =
      (seedUnit(i + 917) - 0.5) * 0.55 + (kind !== 'hotel' && seedUnit(i + 919) < 0.2 ? Math.PI / 2 : 0)
    const y = goldenPeakHeight(x, z)
    buildHouse(kit, root, kind, x, y, z, facingLake + turn, seed).userData.consolidate = true
    houses.push({ x, z, y, kind })
  }
  root.userData.villageHouses = houses.length
  root.userData.housePlots = placed
  // 车站台下的长草坡：几丛圆冠树与灌木，坡上不是一块空草皮。
  {
    const bank = VILLAGE.levels[3]!
    for (let v = -40; v <= 40; v += 3.1) {
      if (seedUnit(v * 7 + 3) < 0.45) continue
      const u = villageTerraceEdge(3, v) + bank.bank * (0.2 + 0.6 * seedUnit(v * 5 + 1))
      const [x, z] = villagePoint(u, v + (seedUnit(v + 11) - 0.5) * 2)
      if (villageMask(x, z) < 0.6 || railbedRelief(x, z) > 0.1) continue
      if (Math.hypot(x - STATION_BUILDING.x, z - STATION_BUILDING.z) < 9) continue
      if (seedUnit(v * 3 + 17) < 0.6) gardenTree(x, z, v * 13)
      else shrub(x, goldenPeakHeight(x, z) - 0.1, z, 0.9 + 0.4 * seedUnit(v), v)
    }
  }
  // 台坎脚下一道就地取材的干砌石墙：两层错缝的扁石，长短不一，偶尔断开让草坡露出来。
  for (let level = 0; level < VILLAGE.levels.length - 1; level++) {
    const low = GROUND_Y + (level === 0 ? 0 : VILLAGE.levels[level - 1]!.h)
    let v = -46
    while (v <= 46) {
      const seed = level * 997 + Math.round(v * 10)
      const size = 0.62 + seedUnit(seed + 3) * 0.22
      const length = size * (1.1 + 0.6 * seedUnit(seed + 7))
      v += length * 0.95
      if (seedUnit(Math.floor(v / 9) * 31 + level) < 0.15) continue
      const u = villageTerraceEdge(level, v) + 0.2
      const [x, z] = villagePoint(u, v)
      if (villageMask(x, z) < 0.9 || railbedRelief(x, z) > 0.5) continue
      // 墙顺着台坎走向：取台坎线的切线方向。
      const [ax, az] = villagePoint(villageTerraceEdge(level, v - 0.5), v - 0.5)
      const [bx, bz] = villagePoint(villageTerraceEdge(level, v + 0.5), v + 0.5)
      const along = Math.atan2(bx - ax, bz - az) - Math.PI / 2
      fieldStone(kit, root, x, low + size * 0.25, z, size, along, seed)
      if (seedUnit(seed + 4) < 0.8) {
        const [x2, z2] = villagePoint(u + 0.08, v + length * 0.45)
        fieldStone(kit, root, x2, low + size * 0.72, z2, size * 0.9, along, seed + 9)
      }
    }
  }
  // 台与台之间的石阶：每级两道，顺着草坡爬上去。
  for (let level = 0; level < VILLAGE.levels.length - 1; level++)
    for (const v of [-14 + level * 3, 12 - level * 4]) {
      const edge = villageTerraceEdge(level, v)
      const bank = VILLAGE.levels[level]!.bank
      const steps = 6
      for (let k = 0; k < steps; k++) {
        const [x, z] = villagePoint(edge + ((k + 0.5) / steps) * bank, v)
        if (villageMask(x, z) < 0.9) break
        box(
          root,
          0xc4bba1,
          [x, goldenPeakHeight(x, z) - 0.05, z],
          [2, 0.3, bank / steps + 0.15],
          [0, facingLake, 0],
        )
      }
    }
  // 湖岸步道与码头、路灯。
  for (let v = -30; v <= 34; v += 1.2) {
    const [x, z] = villagePoint(3, v)
    if (villageMask(x, z) < 0.6 || goldenPeakHeight(x, z) < GROUND_Y - 0.2) continue
    box(root, 0xc5b48b, [x, GROUND_Y + 0.07, z], [1.4, 0.12, 2.2], [0, facingLake, 0])
    if (Math.round(v / 1.2) % 7 === 0) {
      ctx.beam(root, [x, GROUND_Y, z], [x, GROUND_Y + 2.6, z], 0.08, 0x3f3a33)
      ctx.add(
        root,
        ctx.box,
        0xffffff,
        [x, GROUND_Y + 2.75, z],
        [0.35, 0.4, 0.35],
        [0, 0, 0],
        ctx.glow,
      )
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
          box(
            root,
            wood,
            [x + dirZ * side * 1.1, LAKE_Y - 0.6, z - dirX * side * 1.1],
            [0.2, 3.2, 0.2],
          )
    }
  }


  // ─── 林子：一份密度场种满台面、林沟、山裙与谷边林坡 ─────────────────────────
  const spruceTones = [0x315f47, 0x386849, 0x416f4b, 0x49784f, 0x557f51]
  const broadTones = [0x789955, 0x6f914f, 0x86a35a, 0x64864c]
  const spots = forestSpots()
  for (const t of spots) {
    const turn = hashUnit(t.x, t.z, 9) * Math.PI * 2
    // 山后与谷缘使用更冷、更暗的绿；低处湖村附近稍暖。树林由片区组织，不再像随机色糖果。
    const depth = 1 - THREE.MathUtils.smoothstep(t.z, -150, -20)
    const toneSeed = Math.min(0.999, hashUnit(t.x, t.z, 7) * 0.62 + depth * 0.22)
    if (t.kind === 'spruce')
      ctx.add(
        root,
        crown,
        spruceTones[Math.floor(toneSeed * spruceTones.length)]!,
        [t.x, t.y - 0.35, t.z],
        [t.radius, t.height, t.radius * (0.92 + 0.16 * hashUnit(t.x, t.z, 8))],
        [0, turn, 0],
        foliage,
      )
    else
      ctx.add(
        root,
        broadleaf,
        broadTones[Math.floor(toneSeed * broadTones.length)]!,
        [t.x, t.y - 0.2, t.z],
        [t.radius * 1.15, t.height, t.radius * 1.15],
        [0, turn, 0],
        foliage,
      )
  }
  root.userData.forestSpots = spots.length

  // 草甸外缘：林子与草甸之间零星几堆半埋的圆石，三两块一堆，不连成一圈。
  for (let i = 0; i < 46; i++) {
    const a = seedUnit(i * 5 + 7000) * Math.PI * 2
    const edge = 1.03 + 0.1 * seedUnit(i * 5 + 7001)
    const wob =
      1 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5 - 0.7) + 0.04 * Math.sin(a * 7 + 2)
    const x = VALLEY.x + Math.cos(a) * VALLEY.rx * edge * wob,
      z = VALLEY.z + Math.sin(a) * VALLEY.rz * edge * wob
    if (goldenPeakTerrainAt(x, z) !== 'background' || inTown(x, z)) continue
    const h = goldenPeakHeight(x, z)
    if (h > GROUND_Y + 4 || h < GROUND_Y - 0.5) continue
    const n = 2 + Math.floor(seedUnit(i + 7100) * 2)
    for (let k = 0; k < n; k++) {
      const s = 0.9 + seedUnit(i * 7 + k + 7200) * 1.3 * (k === 0 ? 1 : 0.6)
      const ox = (seedUnit(i * 7 + k + 7300) - 0.5) * 3.4,
        oz = (seedUnit(i * 7 + k + 7400) - 0.5) * 3.4
      if (goldenPeakTerrainAt(x + ox, z + oz) !== 'background') continue
      ctx.add(
        root,
        boulder,
        k % 2 ? 0xaaa596 : 0x96938a,
        [x + ox, goldenPeakHeight(x + ox, z + oz) - s * 0.18, z + oz],
        [s, s * 0.5, s * 0.85],
        [0, i + k, 0],
      )
    }
  }
  // 湖岸卵石：沿水线一圈小而扁的，半截没在水里。
  for (let i = 0; i < 420; i++) {
    const x = -70 + seedUnit(i * 3 + 2000) * 120,
      z = -90 + seedUnit(i * 3 + 2001) * 72
    const h = goldenPeakHeight(x, z),
      s = 0.55 + seedUnit(i + 2400) * 0.9
    if (h < LAKE_Y - 0.5 || h > GROUND_Y + 0.4 || inTown(x, z) || railbedRelief(x, z) > 0.3)
      continue
    if (goldenPeakTerrainAt(x, z) !== 'background') continue
    ctx.add(
      root,
      boulder,
      i % 3 ? 0xb4aa90 : 0x8f8c7c,
      [x, h - s * 0.12, z],
      [s, s * 0.42, s * 0.8],
      [0, i * 0.8, 0],
    )
  }
  // 山脚碎石裙上的落石：崖脚一带少量，半埋、扁，顺着坡。
  for (let i = 0; i < 260; i++) {
    const x = -140 + seedUnit(i * 13 + 710) * 270,
      z = -190 + seedUnit(i * 13 + 711) * 130
    const surface = x < 0 ? MASSIF_SURFACE : HORN_SURFACE,
      sample = surface.sample(x, z),
      h = goldenPeakHeight(x, z)
    if (sample.height < 1 || sample.height > 14 || sample.slope < 0.25 || sample.slope > 0.9)
      continue
    if (inTown(x, z) || railbedRelief(x, z) > 0.1 || seedUnit(i + 621) > 0.55) continue
    if (Math.abs(h - GROUND_Y - sample.height) > 0.2) continue
    const size = 1 + seedUnit(i + 624) * 1.4
    ctx.add(
      root,
      boulder,
      x < 0 ? 0xbcae94 : 0xa3a197,
      [x, h - size * 0.3, z],
      [size * 1.1, size * 0.55, size * 1.3],
      [0.1, Math.atan2(-sample.dx, -sample.dz), 0.05],
      nature,
    )
  }
  // 台坎草坡上：一溜花灌木，把矮墙上沿软化掉。
  for (let level = 0; level < 3; level++)
    for (let v = -30; v <= 26; v += 3.6) {
      const bank = VILLAGE.levels[level]!.bank
      const [x, z] = villagePoint(
        villageTerraceEdge(level, v) + bank * 0.55,
        v + seedUnit(v * 3 + level),
      )
      if (villageMask(x, z) < 0.85 || railbedRelief(x, z) > 0.1) continue
      shrub(x, goldenPeakHeight(x, z) - 0.1, z, 0.65 + seedUnit(v + level) * 0.35, v + level)
    }
  // 林缘灌丛与野花：只在林子边上（密度不高不低处），林子与草甸之间有一道软边。
  for (let i = 0; i < 1400; i++) {
    const x = -160 + seedUnit(i * 11 + 501) * 320,
      z = -170 + seedUnit(i * 11 + 502) * 330
    const h = goldenPeakHeight(x, z)
    if (h < GROUND_Y + 0.1 || h > GROUND_Y + 40) continue
    const density = forestDensity(x, z)
    if (density < 0.08 || density > 0.55 || seedUnit(i + 77) > 0.6) continue
    if (goldenPeakTerrainAt(x, z) !== 'background') continue
    const radius = 0.6 + seedUnit(i + 3) * 0.6
    shrub(x, h - 0.12, z, radius, i)
    if (i % 3 === 0)
      for (let k = 0; k < 4; k++) {
        const a = k * 2.4 + i,
          px = x + Math.cos(a) * radius * 1.1,
          pz = z + Math.sin(a) * radius * 0.9
        ctx.add(
          root,
          boulder,
          [0xf1e6b8, 0xe6b8c4, 0xc9b6e2, 0xf5f2ea][k]!,
          [px, goldenPeakHeight(px, pz) + 0.25, pz],
          [0.2, 0.13, 0.2],
          [0, a, 0],
          nature,
        )
      }
  }

  // 谷底花甸：花只沿两侧林缘与湖岸形成几片宽窄不一的色带，中间的可建草甸保持安静。
  // 远看先读成奶白、金黄、淡紫三种暖色节奏，靠近后才看见是一簇簇小花。
  const meadowFlowerTones = [0xf3e6ad, 0xf6f0da, 0xd9bdd8, 0xe9b67f]
  for (let i = 0; i < 1500; i++) {
    const x = -132 + seedUnit(i * 17 + 8101) * 264
    const z = -94 + seedUnit(i * 17 + 8102) * 244
    const h = goldenPeakHeight(x, z)
    if (Math.abs(h - GROUND_Y) > 0.32 || inTown(x, z) || railbedRelief(x, z) > 0.05) continue
    const lakeQ = Math.hypot((x + 6) / 48, (z + 48) / 27)
    const sideBand = THREE.MathUtils.smoothstep(Math.abs(x), 42, 112)
    const shoreBand = 1 - THREE.MathUtils.smoothstep(Math.abs(lakeQ - 1), 0.06, 0.3)
    const patch = 0.5 + 0.5 * Math.sin(x * 0.075 + Math.sin(z * 0.045) * 2.2)
    const density = Math.max(sideBand * 0.68, shoreBand * 0.82) * patch
    if (seedUnit(i * 17 + 8103) > density * 0.62) continue
    const tone = meadowFlowerTones[Math.floor(seedUnit(i + 8110) * meadowFlowerTones.length)]!
    const size = 0.22 + seedUnit(i + 8120) * 0.2
    ctx.add(
      root,
      boulder,
      tone,
      [x, h + 0.22 + size * 0.25, z],
      [size * 1.25, size * 0.5, size],
      [0, i * 0.73, 0],
      nature,
    )
  }

  // 水边芦草是湖与草甸之间的中间层；只在远离村落的岸段出现，避免岸线像卵石描边。
  for (let i = 0; i < 280; i++) {
    const a = seedUnit(i * 19 + 8301) * Math.PI * 2
    if (Math.cos(a) > 0.35) continue
    const radius = 0.94 + seedUnit(i * 19 + 8302) * 0.13
    const x = -6 + Math.cos(a) * 45 * radius
    const z = -48 + Math.sin(a) * 24 * radius
    const h = goldenPeakHeight(x, z)
    if (h < LAKE_Y - 0.15 || h > GROUND_Y + 0.25) continue
    const r = 0.38 + seedUnit(i + 8303) * 0.35
    shrub(x, h - 0.18, z, r, i + 8300)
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
  /**
   * 山站：石砌基础 + 白墙底层 + 木构上层 + 大坡屋顶，屋脊顺着来缆方向，缆线从山墙上的深色
   * 洞口进站。站房坐在台面朝来缆一侧的边沿上，前半截探出去，下面是一段顺坡往下的石基础
   * ——高山缆车站本来就是这样"扒"在山肩上的，不是一个立在平台中间的高箱子。
   */
  const mountainStation = (
    station: THREE.Vector3,
    padCentre: { x: number; z: number },
    cables: THREE.Vector3[],
    seed: number,
  ) => {
    const level = goldenPeakHeight(padCentre.x, padCentre.z)
    const from = cables[0]!
    const group = new THREE.Group()
    group.position.set(station.x, level, station.z)
    group.rotation.y = Math.atan2(from.x - station.x, from.z - station.z)
    root.add(group)
    group.userData.consolidate = true
    const L = 9.5,
      W = 7.4,
      cable = station.y - level,
      eave = cable + 1.1
    // 基础：往下一直砌进坡里，探出台面的那半截读成一段石墙。
    // 矮石基：只露出一截勒脚，其余埋进山肩；探出台面的那一小截读成一段石墙。
    box(group, 0x9d968a, [0, -1.2, 0], [W + 1.2, 3.8, L + 1.2])
    box(group, 0xb4ad9c, [0, 0.55, 0], [W + 1.4, 0.3, L + 1.4])
    // 白墙底层、木构上层、出檐很深的坡屋顶。
    box(group, 0xe6e0d0, [0, 0.7 + 1.35, 0], [W, 2.7, L])
    box(group, 0x7c5a3d, [0, 3.4 + (eave - 3.4) / 2, 0], [W + 0.1, eave - 3.4, L + 0.1])
    ctx.add(group, gable, roof, [0, eave, 0], [L + 2, 2.8, W + 2.2], [0, Math.PI / 2, 0])
    box(group, 0x6f6a62, [W / 2 - 1.4, eave + 2.2, -1.5], [0.8, 1.6, 0.8])
    // 两侧窗，夜里亮。
    for (const side of [-1, 1])
      for (const k of [-2.6, 0, 2.6]) {
        box(group, 0x3a3631, [side * (W / 2 + 0.03), 2.1, k], [0.1, 1.2, 1.1])
        ctx.add(group, ctx.box, 0xffffff, [side * (W / 2 + 0.06), 2.1, k], [0.06, 0.9, 0.8], [0, 0, 0], ctx.glow)
      }
    // 缆线进出的洞口：按每条缆的方向落在对应的那面墙上。
    const inverse = new THREE.Matrix4().makeRotationY(-group.rotation.y)
    for (const end of cables) {
      const d = end.clone().sub(station).setY(0).applyMatrix4(inverse)
      const y = cable - 1.4
      if (Math.abs(d.z) >= Math.abs(d.x))
        box(group, 0x22272a, [0, y, Math.sign(d.z) * (L / 2 + 0.06)], [3, 2.8, 0.12])
      else box(group, 0x22272a, [Math.sign(d.x) * (W / 2 + 0.06), y, 0], [0.12, 2.8, 3])
    }
    // 基础脚下几块落石，把石墙接进山坡。
    for (let k = 0; k < 4; k++) {
      const a = group.rotation.y + (k - 1.5) * 0.7
      const r = L / 2 + 1.5
      const bx = station.x + Math.sin(a) * r,
        bz = station.z + Math.cos(a) * r
      const size = 1.2 + seedUnit(seed + k) * 1.1
      ctx.add(
        root,
        boulder,
        0x9a958b,
        [bx, goldenPeakHeight(bx, bz) - size * 0.3, bz],
        [size * 1.2, size * 0.7, size],
        [0, seed + k, 0],
      )
    }
  }
  mountainStation(shoulder, HORN_PAD, [valley, summit], 11)
  mountainStation(summit, MASSIF_PAD, [shoulder], 23)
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
        ctx.beam(
          root,
          [p.x + sideX * side * 2.6, h, p.z + sideZ * side * 2.6],
          [p.x + sideX * side * 0.7, p.y + 0.3, p.z + sideZ * side * 0.7],
          0.22,
          0x5d6662,
        )
        ctx.beam(
          root,
          [p.x + sideX * side * 1.9, h + (p.y - h) * 0.3, p.z + sideZ * side * 1.9],
          [p.x - sideX * side * 1.2, h + (p.y - h) * 0.62, p.z - sideZ * side * 1.2],
          0.1,
          0x5d6662,
        )
      }
      box(
        root,
        0x4f5854,
        [p.x, p.y + 0.35, p.z],
        [0.35, 0.35, 3.2],
        [0, Math.atan2(sideX, sideZ), 0],
      )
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
      const off = new THREE.Vector3(
        (-dz / span) * side * ROPEWAY.side,
        0,
        (dx / span) * side * ROPEWAY.side,
      )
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
      color: 0xcce8e8,
      emissive: 0x426b72,
      transparent: true,
      opacity: 0.84,
      roughness: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  const clock = { value: 0 }
  let spray: ReturnType<typeof createWaterfallSpray> | undefined
  fallMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlowTime = clock
    shader.vertexShader =
      'varying vec3 flowP;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nflowP=position;',
      )
    shader.fragmentShader =
      'uniform float uFlowTime; varying vec3 flowP;\n' +
      'float flowHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n' +
      'float flowNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(flowHash(i),flowHash(i+vec2(1,0)),f.x),mix(flowHash(i+vec2(0,1)),flowHash(i+vec2(1,1)),f.x),f.y);}\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          // 往下冲的白水：横向（沿岩面）一条条细水束，纵向随时间往下走；两档尺度叠加，
          // 白的是翻起的水花，透的是水束之间的空隙。水平的山顶溪也用同一套，只是走得慢。
          float across = dot(flowP.xz, vec2(${(-Math.sin(FALL_BEARING)).toFixed(4)}, ${Math.cos(FALL_BEARING).toFixed(4)}));
          float falling = smoothstep(${(LAKE_Y + 2).toFixed(1)}, ${(LAKE_Y + 6).toFixed(1)}, flowP.y) * step(flowP.y, ${(GROUND_Y + 60).toFixed(1)});
          float drop = flowP.y * 0.22 + uFlowTime * mix(0.6, 3.4, falling);
          float n1 = flowNoise(vec2(across * 2.6, drop));
          float n2 = flowNoise(vec2(across * 6.1 + 7.0, drop * 2.3));
          float foam = smoothstep(0.35, 0.8, n1 * 0.6 + n2 * 0.4);
          diffuseColor.rgb = mix(vec3(0.58, 0.78, 0.85), vec3(0.98, 1.0, 1.0), 0.35 + 0.65 * foam);
          diffuseColor.a = 0.62 + 0.36 * foam;
        }`,
      )
    // 火瀑：瀑布上半截落在日照线以上时被染橙（与岩面同一条日照线）。
    patchAlpenglow(shader, glow, 'flowP.y')
  }
  fallMat.customProgramCacheKey = () => 'golden-fall-v7'
  {
    const path = waterfallPath()
    const { stream } = fallLip()
    const positions: number[] = [],
      indices: number[] = []
    const ox = Math.cos(FALL_BEARING),
      oz = Math.sin(FALL_BEARING)
    // 横向：沿岩面（垂直于出水方向）。
    const tx = -oz,
      tz = ox
    /**
     * 水柱：每个路径点一圈扁椭圆截面（宽 w、厚 0.42w），连成一根有体积的水柱——
     * 从侧面看也是一股水，不是一张纸片。上窄下宽，边缘慢慢摆动。
     */
    const RING = 10
    path.forEach((p, i) => {
      const t = i / (path.length - 1)
      const w = (0.95 + t * 1.25) * (0.92 + 0.08 * Math.sin(t * Math.PI * 5 + 0.4))
      const th = w * 0.42
      for (let k = 0; k < RING; k++) {
        const a = (k / RING) * Math.PI * 2
        const across = Math.cos(a) * w,
          depth = Math.sin(a) * th
        positions.push(p.x + tx * across + ox * depth, p.y, p.z + tz * across + oz * depth)
      }
      if (i < path.length - 1)
        for (let k = 0; k < RING; k++) {
          const a = i * RING + k,
            b = i * RING + ((k + 1) % RING),
            c = a + RING,
            d = b + RING
          indices.push(a, c, b, b, c, d)
        }
    })
    // 山顶溪：贴着溪槽的一条水面，接到瀑布顶上——水有来处。
    const base = positions.length / 3
    const streamPoints = [...stream, path[0]!]
    streamPoints.forEach((p, i) => {
      const next = streamPoints[Math.min(i + 1, streamPoints.length - 1)]!,
        prev = streamPoints[Math.max(i - 1, 0)]!
      const dx = next.x - prev.x,
        dz = next.z - prev.z,
        l = Math.hypot(dx, dz) || 1
      const w = 0.7 + 0.3 * (i / streamPoints.length)
      const y = i === streamPoints.length - 1 ? p.y : goldenPeakHeight(p.x, p.z) + 0.18
      positions.push(p.x - (dz / l) * w, y, p.z + (dx / l) * w, p.x + (dz / l) * w, y, p.z - (dx / l) * w)
      if (i < streamPoints.length - 1) {
        const j = base + i * 2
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
    // 落水处的水花：水雾、水珠、水沫环（会动，见 goldenPeakWaterfallSpray）。
    spray = createWaterfallSpray(root, path.at(-1)!, LAKE_Y, 2.2)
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
          new THREE.Float32BufferAttribute(
            [x - 1.3, y, z, x + 1.3, y, z, nx - 1.3, ny, nz, nx + 1.3, ny, nz],
            3,
          ),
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
  consolidateGroups(root)
  return {
    root,
    update(elapsed: number) {
      clock.value = elapsed
      const daylight = readWorldAmbient(root.parent ?? root).daylight
      ctx.glow.emissiveIntensity = 0.12 + 1.1 * (1 - daylight)
      spray?.update(elapsed, daylight)
    },
    dispose() {
      spray?.dispose()
      ctx.dispose()
      root.clear()
    },
  }
}

/**
 * 把标了 `consolidate` 的建筑组里的实例化批次并回 `root`：同几何、同材质的实例按世界矩阵
 * 合成一个批次。共享实例化上下文是按父节点分批的，二十多栋房子各自一组时每栋要多出四五次
 * 绘制；合并后绘制次数不随房子数量增长。
 */
function consolidateGroups(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  const inverseRoot = root.matrixWorld.clone().invert()
  const buckets = new Map<
    string,
    { mesh: THREE.InstancedMesh; matrices: THREE.Matrix4[]; colors: THREE.Color[] }
  >()
  const groups = root.children.filter((child) => child.userData.consolidate)
  const instance = new THREE.Matrix4(),
    color = new THREE.Color()
  for (const group of groups) {
    group.traverse((object) => {
      const mesh = object as THREE.InstancedMesh
      if (!mesh.isInstancedMesh) return
      const key = `${mesh.geometry.uuid}:${(mesh.material as THREE.Material).uuid}`
      let bucket = buckets.get(key)
      if (!bucket) {
        bucket = { mesh, matrices: [], colors: [] }
        buckets.set(key, bucket)
      }
      const toRoot = inverseRoot.clone().multiply(mesh.matrixWorld)
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, instance)
        bucket.matrices.push(toRoot.clone().multiply(instance))
        if (mesh.instanceColor) mesh.getColorAt(i, color)
        else color.setRGB(1, 1, 1)
        bucket.colors.push(color.clone())
      }
    })
    group.traverse((object) => {
      if ((object as THREE.InstancedMesh).isInstancedMesh) (object as THREE.InstancedMesh).dispose()
    })
    group.removeFromParent()
  }
  for (const { mesh: sample, matrices, colors } of buckets.values()) {
    const merged = new THREE.InstancedMesh(sample.geometry, sample.material, matrices.length)
    matrices.forEach((m, i) => merged.setMatrixAt(i, m))
    colors.forEach((c, i) => merged.setColorAt(i, c))
    merged.castShadow = true
    merged.receiveShadow = true
    merged.computeBoundingSphere()
    root.add(merged)
  }
}

export { villageCoords }
