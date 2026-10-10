import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LowPolyModelContext, type Vec3 } from '../shared/lowPolyModelContext'
import { seedUnit, wobble } from '../shared/proceduralMath'
import { readWorldAmbient } from '../shared/softMist'
import { gablePrism } from '../blackSandCoast/blackSandGeometry'
import { type AlpenglowUniforms, patchAlpenglow } from './goldenPeakAlpenglow'
import { FALL_X, graniteLedgeSpots, tunnelFaceX, wallFaceZAt } from './goldenPeakWall'
import {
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
  RAIL_Y,
  STATION_TERRACE,
  LAKE_Y,
  RIVERS,
  goldenPeakHeight,
  goldenPeakTerrainAt,
  massifCrest,
  riverDistance,
} from './goldenPeakLakeTerrain'

export { RAIL_Y }

/**
 * 布景：拱桥、轨道、隧道口、车站、索道钢缆与塔、小镇、针叶林、瀑布与河。
 * 会动的列车与索道车厢不在这里——它们是预置设施（`data/alpineTransit.ts` +
 * `alpineTransitModels.ts`），点了能选中、能跟随；这里只画它们走的那条线。
 */
export function createGoldenPeakScenery(glow: AlpenglowUniforms) {
  const root = new THREE.Group()
  root.name = '高山聚落、拱桥与针叶林'
  const ctx = new LowPolyModelContext(goldenPeakHeight)
  const gable = ctx.geometry(gablePrism())
  const cone = ctx.geometry(new THREE.ConeGeometry(1, 1, 7))
  const trunk = ctx.geometry(new THREE.CylinderGeometry(0.6, 1, 1, 5))
  const shape = new THREE.Shape()
  // Spandrel above a real semicircular arch; no black painted arch openings.
  shape.moveTo(-2.65, 0)
  shape.lineTo(-2.65, 4.8)
  shape.lineTo(2.65, 4.8)
  shape.lineTo(2.65, 0)
  shape.absarc(0, 0, 2.65, 0, Math.PI, false)
  shape.closePath()
  const arch = ctx.geometry(
    new THREE.ExtrudeGeometry(shape, { depth: 3.2, bevelEnabled: false, curveSegments: 12 }),
  )
  arch.translate(0, 0, -1.6)
  const box = (p: THREE.Object3D, c: number, pos: Vec3, size: Vec3, rot: Vec3 = [0, 0, 0]) =>
    ctx.add(p, ctx.box, c, pos, size, rot)
  const stone = 0xb1ab94,
    wood = 0x674737,
    roof = 0x484b50

  // Five open arches with piers rooted in the ravine.
  for (let i = 0; i < 5; i++) {
    const x = -0.8 + i * 5.3
    ctx.add(root, arch, stone, [x, 8.6, -92])
  }
  for (let i = 0; i <= 5; i++) {
    const x = -3.45 + i * 5.3,
      ground = goldenPeakHeight(x, -92)
    if (ground < 9) box(root, stone, [x, (ground + 8.9) / 2, -92], [1.1, 8.9 - ground, 3.4])
    box(root, 0xc3bca5, [x, 9, -92], [1.35, 0.25, 3.6])
  }
  // 轨道：沿共享线路 `RAIL_ROUTE`（列车也走这一条），只画两个隧道口之间露在外面的一段。
  const railStart = WEST_PORTAL_INDEX,
    railEnd = EAST_PORTAL_INDEX
  let sleeper = 0
  for (let i = railStart; i < railEnd; i++) {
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
    // 道床与两根钢轨按段铺，枕木按固定间距铺（段长不一，不按段数铺）。
    box(root, 0xa6a18c, [mx, RAIL_Y - 0.55, mz], [3.2, 0.7, length + 0.15], [0, heading, 0])
    for (const side of [-1, 1])
      box(root, 0x535456, [mx + nx * 0.7 * side, RAIL_Y + 0.02, mz + nz * 0.7 * side], [0.09, 0.14, length + 0.1], [0, heading, 0])
    for (let t = (sleeper % 1.1) / Math.max(length, 0.001); t < 1; t += 1.1 / length) {
      box(root, 0x675548, [a[0] + dx * t, RAIL_Y - 0.12, a[2] + dz * t], [2.3, 0.15, 0.22], [0, heading, 0])
    }
    sleeper += length
    // 拱桥上两侧护栏。
    if (a[0] < 25)
      for (const side of [-1, 1])
        box(root, 0x65685e, [mx + nx * 1.5 * side, RAIL_Y + 0.9, mz + nz * 1.5 * side], [0.07, 0.08, length + 0.12], [0, heading, 0])
  }
  // 月台：车站楼北侧、轨道南边一条抬高的石板，候车棚两根柱一片顶。
  const st = RAIL_ROUTE[STATION_INDEX]!
  box(root, 0xc9c1a8, [st[0], RAIL_Y + 0.25, st[2] + 2.6], [16, 0.5, 2.6])
  box(root, 0x8f8771, [st[0], RAIL_Y + 0.02, st[2] + 1.3], [16, 0.04, 0.15])
  for (const dx of [-5, 5]) box(root, wood, [st[0] + dx, RAIL_Y + 1.9, st[2] + 3.4], [0.25, 3.2, 0.25])
  box(root, roof, [st[0], RAIL_Y + 3.6, st[2] + 2.9], [12.5, 0.2, 2.6])

  // 两个隧道口：拱形门脸贴着山面，后面一截深色衬砌，止于门脸内侧。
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
    // 西口贴着巨墙墙体网格；东口在尖峰西南脚，贴着洞口点。
    const faceBack = tunnel.id === 'west' ? -3 - (tunnelFaceX(RAIL_Y + 2.5) - 0.45) : 0
    const px = tunnel.portal[0] - ix * faceBack,
      pz = tunnel.portal[1] - iz * faceBack
    const outward = Math.atan2(-ix, -iz)
    const portal = new THREE.Group()
    portal.position.set(px, TUNNEL_BOTTOM, pz)
    portal.rotation.y = outward
    root.add(portal)
    ctx.add(portal, portalGeo, 0xc3bda8, [0, 0, -0.4])
    // 衬砌：在洞口局部坐标里，往 -Z（山里）延伸。
    const depth = tunnel.depth
    box(portal, 0x151b1d, [0, 2.2, -depth], [3.4, 4.5, 0.3])
    box(portal, 0x42423c, [0, -0.05, -depth / 2], [3.3, 0.3, depth])
    for (const side of [-1, 1]) box(portal, 0x45453d, [side * 1.7, 1.75, -depth / 2], [0.15, 3, depth])
    box(portal, 0x353b39, [0, 4.55, -depth / 2], [3.5, 0.2, depth])
  }

  function chalet(x: number, z: number, scale = 1, rotation = 0, station = false) {
    const group = new THREE.Group()
    root.add(group)
    group.position.set(x, station ? RAIL_Y : goldenPeakHeight(x, z), z)
    group.rotation.y = rotation
    group.scale.setScalar(scale)
    box(group, 0xc4bc9d, [0, 0.18, 0], [7, 0.36, 6.4])
    box(group, 0xe6dfc7, [0, 1.25, 0], [6, 2.2, 5])
    box(group, wood, [0, 3.4, 0], [6, 2.1, 5])
    ctx.add(group, gable, wood, [0, 4.45, 0], [6, 1.7, 5])
    ctx.add(group, gable, roof, [0, 4.45, 0], [7.4, 1.9, 6.5])
    box(group, 0x756955, [2, 5.5, -0.7], [0.65, 2, 0.7])
    for (const sx of [-2, 0, 2])
      for (const y of [1.35, 3.55]) {
        box(group, 0x443c32, [sx, y, 2.52], [1.05, 1.2, 0.14])
        ctx.add(group, ctx.box, 0xffffff, [sx, y, 2.61], [0.73, 0.88, 0.05], [0, 0, 0], ctx.glow)
        box(group, wood, [sx, y, 2.66], [0.07, 0.95, 0.08])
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
  for (const [x, z, r] of [
    [32, -54, 0.05],
    [41, -57, -0.08],
    [50, -54, 0.03],
    [59, -57, 0],
    [67, -53, -0.1],
    [33, -41, 0.1],
    [42, -43, -0.1],
    [51, -40, 0.04],
    [59, -42, 0],
  ])
    chalet(x!, z!, 0.85, r!)
  // 车站台地是地形本身（`stationTerraceRelief`）；朝小镇一面砌挡土墙，一道石阶下到镇上。
  const terrace = STATION_TERRACE
  const wallZ = terrace.maxZ + 0.55,
    wallX = (terrace.minX + terrace.maxX) / 2,
    wallW = terrace.maxX - terrace.minX + 0.6
  box(root, 0xaaa38c, [wallX, (GROUND_Y + RAIL_Y) / 2 - 0.3, wallZ], [wallW, RAIL_Y - GROUND_Y + 0.6, 1.5])
  box(root, 0xc9c1a8, [wallX, RAIL_Y + 0.35, wallZ], [wallW + 0.3, 0.5, 1.8])
  for (let k = 0; k < 9; k++)
    box(root, 0x968f7a, [terrace.minX + 1 + k * 2.15, GROUND_Y + 1.6 + (k % 3) * 3.4, wallZ + 0.78], [1.7, 0.12, 0.08])
  chalet(STATION_BUILDING.x, STATION_BUILDING.z, 1.15, 0, true)
  const stairX = 45.5
  for (let i = 0; i < 24; i++)
    box(root, 0xbfb69c, [stairX, RAIL_Y - (i + 0.5) * 0.49, wallZ + 0.9 + i * 0.5], [2.4, 0.49, 0.55])
  for (const side of [-1, 1])
    ctx.beam(
      root,
      [stairX + side * 1.3, RAIL_Y + 0.9, wallZ + 0.9],
      [stairX + side * 1.3, GROUND_Y + 1.1, wallZ + 0.9 + 24 * 0.5],
      0.1,
      0x6b5d50,
    )
  const church = new THREE.Group()
  church.position.set(69, goldenPeakHeight(69, -37), -37)
  root.add(church)
  box(church, 0xe9e5d6, [0, 3, 0], [5, 6, 8])
  ctx.add(church, gable, roof, [0, 6, 0], [5.8, 2, 9], [0, Math.PI / 2, 0])
  box(church, 0xe9e5d6, [0, 5, 3.4], [2.8, 10, 2.8])
  ctx.add(church, cone, roof, [0, 12, 3.4], [2.2, 5, 2.2], [0, Math.PI / 4, 0])
  for (const x of [-2.55, 2.55])
    for (const z of [-2, 1]) box(church, 0x526975, [x, 3, z], [0.12, 1.8, 0.8])
  box(church, 0x453b30, [0, 1.2, 4.85], [1.1, 2.4, 0.12])
  box(church, 0x524c42, [0, 14.9, 3.4], [0.12, 1, 0.12])
  box(church, 0x524c42, [0, 15, 3.4], [0.65, 0.12, 0.12])

  for (const x of [33, 42, 51, 60, 69])
    for (let z = -49; z <= -33; z += 1) {
      box(root, 0xc8b993, [x, GROUND_Y + 0.08, z], [1.4, 0.12, 1.04])
    }
  for (let x = 30; x <= 72; x += 1)
    box(root, 0xc8b993, [x, GROUND_Y + 0.08, -49], [1.04, 0.12, 1.8])
  // Shore path and pier remain in town/background; no trees occupy buildable cells.
  for (let x = 28; x < 73; x += 1) {
    const z = -33 + 0.025 * (x - 45),
      h = goldenPeakHeight(x, z)
    box(root, 0xc5b48b, [x, h + 0.06, z], [1.04, 0.13, 2])
  }
  for (let x = 19; x < 29; x += 0.55) {
    box(root, 0xa28259, [x, 1.7, -35], [0.5, 0.2, 2.2])
    if (Math.round((x - 19) / 0.55) % 4 === 0)
      for (const z of [-36, -34]) box(root, wood, [x, 0.1, z], [0.2, 3.6, 0.2])
  }

  // Layered conifers: three offset crowns with trunks and irregular groups.
  const treeSpots: { x: number; z: number; radius: number }[] = []
  for (let i = 0; i < 14000; i++) {
    const x = -205 + seedUnit(i * 7 + 12) * 410,
      z = -245 + seedUnit(i * 7 + 13) * 445,
      h = goldenPeakHeight(x, z)
    if (
      h < GROUND_Y + 0.3 ||
      h > 69 ||
      riverDistance(x, z) < 4.5 ||
      (x > -18 && x < 76 && z > -108 && z < -25)
    )
      continue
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
    const slope = Math.max(
      Math.abs(goldenPeakHeight(x + 1, z) - h),
      Math.abs(goldenPeakHeight(x, z + 1) - h),
    )
    if (slope > 0.95 || wobble(x, z, 0.065) < -0.25 || seedUnit(i + 500) < 0.25) continue
    const height = 4 + seedUnit(i + 92) * 5.5
    treeSpots.push({ x, z, radius })
    ctx.add(root, trunk, 0x65523c, [x, h + height * 0.24, z], [0.22, height * 0.55, 0.22])
    for (let tier = 0; tier < 3; tier++)
      ctx.add(
        root,
        cone,
        tier === 2 ? 0x67884a : 0x3c6947,
        [x + 0.12 * tier, h + height * (0.4 + tier * 0.19), z],
        [radius * (1 - tier * 0.23), height * 0.63, radius * (1 - tier * 0.23)],
        [0, seedUnit(i + 31) * 6.28, 0],
      )
    if (i % 4 === 0)
      ctx.add(root, ctx.rock, 0x90907a, [x + radius * 0.7, h + 0.2, z], [1.1, 0.8, 0.9], [0, i, 0])
  }
  root.userData.treeSpots = treeSpots
  // 花岗岩墙的岩台上：一两棵小松，墙面因此有了尺度（概念图 02）。
  graniteLedgeSpots().forEach((p, k) => {
    for (let n = 0; n < 1 + (k % 2); n++) {
      const height = 3 + seedUnit(k * 5 + n) * 2.5,
        r = 0.9 + seedUnit(k * 5 + n + 2) * 0.5
      const x = p.x + (n ? 1.6 : 0) * (seedUnit(k + 77) - 0.5) * 2,
        z = p.z
      for (let tier = 0; tier < 3; tier++)
        ctx.add(
          root,
          cone,
          tier === 2 ? 0x67884a : 0x3c6947,
          [x, p.y + height * (0.32 + tier * 0.2), z],
          [r * (1 - tier * 0.23), height * 0.6, r * (1 - tier * 0.23)],
          [0, seedUnit(k + n) * 6.28, 0],
        )
    }
  })
  // Irregular shore/talus rocks sample the same terrain and avoid construction ground.
  for (let i = 0; i < 850; i++) {
    const x = -145 + seedUnit(i * 3 + 2000) * 245,
      z = -96 + seedUnit(i * 3 + 2001) * 80
    const h = goldenPeakHeight(x, z),
      s = 0.5 + seedUnit(i + 2400) * 1.6
    if (
      h < LAKE_Y - 0.5 ||
      h > 16 ||
      goldenPeakTerrainAt(x, z) !== 'background' ||
      (x > 25 && z > -76)
    )
      continue
    ctx.add(
      root,
      ctx.rock,
      i % 3 ? 0xa6a38c : 0x777d71,
      [x, h + s * 0.12, z],
      [s, s * 0.65, s * 0.8],
      [0, i * 0.8, 0],
    )
  }

  // 索道钢缆与塔（车厢是预置设施 `alpine-ropeway`，走同一组端点）。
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
    box(root, stone, [p.x, h + 0.3, p.z], [8, 0.6, 7])
    box(root, 0xd3c5a5, [p.x, p.y - 1.5, p.z], [6, 3, 4])
    ctx.add(root, gable, roof, [p.x, p.y, p.z], [7, 1.4, 5])
  }
  for (const t of [0.34, 0.67]) {
    const p = cableAt(valley, shoulder, t, ROPEWAY.gondolaSag),
      h = goldenPeakHeight(p.x, p.z)
    ctx.beam(root, [p.x - 0.8, h, p.z], [p.x - 0.4, p.y, p.z], 0.16, 0x727a75)
    ctx.beam(root, [p.x + 0.8, h, p.z], [p.x + 0.4, p.y, p.z], 0.16, 0x727a75)
    box(root, 0x616e67, [p.x, p.y, p.z], [3, 0.2, 0.4])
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
      for (let i = 0; i < 32; i++) {
        const p = cableAt(a, b, i / 32, sag).add(off),
          q = cableAt(a, b, (i + 1) / 32, sag).add(off)
        ctx.beam(root, p.toArray(), q.toArray(), 0.055, 0x353e41, trunk)
      }
    }
  }

  // Segmented waterfall and stream surfaces with shared moving streaks.
  const fallMat = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xd7ebec,
      transparent: true,
      opacity: 0.86,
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
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nflowP=position;',
      )
    shader.fragmentShader =
      'uniform float uFlowTime; varying vec3 flowP;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat flow=.5+.5*sin(flowP.x*13.+sin(flowP.y*.15+uFlowTime*2.)*.4); diffuseColor.rgb*=.92+.08*flow; diffuseColor.a*=.86+.14*flow;',
      )
  }
  // 火瀑：瀑布上半截落在日照线以上时被染橙（与墙同一条日照线）。
  const flowCompile = fallMat.onBeforeCompile.bind(fallMat)
  fallMat.onBeforeCompile = (shader, renderer) => {
    flowCompile(shader, renderer)
    patchAlpenglow(shader, glow, 'flowP.y')
  }
  fallMat.customProgramCacheKey = () => 'golden-fall-v3'
  const positions: number[] = [],
    indices: number[] = []
  // 瀑布是一条直落的带子，整条站在墙面最突出处之前（贴着墙面逐段走会在岩台处折出一个弯）。
  const fallX = FALL_X,
    crest = GROUND_Y + massifCrest(fallX) * 0.97
  let fallZ = -Infinity
  for (let y = 9.5; y <= crest; y += 1) fallZ = Math.max(fallZ, wallFaceZAt(y) + 0.9)
  for (let i = 0; i <= 24; i++) {
    const t = i / 24,
      y = THREE.MathUtils.lerp(crest, 9.5, t),
      z = fallZ + t * 0.8,
      width = 1.1 + t * 1.5
    positions.push(fallX - width, y, z, fallX + width, y, z)
    if (i < 24) {
      const j = i * 2
      indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3)
    }
  }
  const fg = ctx.geometry(new THREE.BufferGeometry())
  fg.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  fg.setIndex(indices)
  fg.computeVertexNormals()
  const fall = new THREE.Mesh(fg, fallMat)
  fall.name = '岩壁瀑布'
  fall.renderOrder = 4
  root.add(fall)
  const streamParts: THREE.BufferGeometry[] = []
  RIVERS.forEach((river, riverIndex) => {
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
        // 峡谷溪只画出谷口以下那段：再往上是陡的谷底，水带竖起来像第二条瀑布。
        if (riverIndex === 1 && (Math.max(y, ny) > GROUND_Y + 4 || Math.min(z, nz) < -98)) continue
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
  })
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
