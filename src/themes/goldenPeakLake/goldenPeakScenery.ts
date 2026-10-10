import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LowPolyModelContext, type Vec3 } from '../shared/lowPolyModelContext'
import { seedUnit, wobble } from '../shared/proceduralMath'
import { readWorldAmbient } from '../shared/softMist'
import { gablePrism } from '../blackSandCoast/blackSandGeometry'
import { type AlpenglowUniforms, patchAlpenglow } from './goldenPeakAlpenglow'
import { FALL_X, TUNNEL, graniteLedgeSpots, tunnelFaceX, wallFaceZAt } from './goldenPeakWall'
import {
  GROUND_Y,
  RAIL_Y,
  STATION_TERRACE,
  HORN_SHOULDER,
  LAKE_Y,
  MASSIF,
  RIVERS,
  goldenPeakHeight,
  goldenPeakTerrainAt,
  massifFootZ,
  massifCrest,
  riverDistance,
} from './goldenPeakLakeTerrain'

export { RAIL_Y }
export const RAIL_POINTS: Vec3[] = [
  [-16, RAIL_Y, -92],
  [-2, RAIL_Y, -92],
  [24, RAIL_Y, -92],
  [35, RAIL_Y, -86],
  [43, RAIL_Y, -74],
  [50, RAIL_Y, -68],
]

/** Visual scenery only; passenger facilities are integrated through ThemePack in B1. */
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
  const rail = new THREE.CatmullRomCurve3(
    RAIL_POINTS.map((p) => new THREE.Vector3(...p)),
    false,
    'centripetal',
  )
  const railLength = rail.getLength()
  // The station is on the same raised contour as the bridge, connected by stairs to town.
  for (let i = 0; i < 76; i++) {
    const t = i / 75,
      p = rail.getPointAt(t),
      d = rail.getTangentAt(t),
      a = Math.atan2(d.x, d.z)
    if (p.x < -2) continue
    box(root, 0xa6a18c, [p.x, RAIL_Y - 0.7, p.z], [3.2, 0.9, railLength / 75 + 0.15], [0, a, 0])
    box(root, 0x675548, [p.x, RAIL_Y - 0.12, p.z], [2.3, 0.15, 0.22], [0, a, 0])
    for (const side of [-1, 1]) {
      const nx = d.z * side,
        nz = -d.x * side
      box(
        root,
        0x535456,
        [p.x + nx * 0.7, RAIL_Y + 0.02, p.z + nz * 0.7],
        [0.09, 0.14, railLength / 75 + 0.12],
        [0, a, 0],
      )
      if (i % 3 === 0)
        ctx.beam(
          root,
          [p.x + nx * 1.5, RAIL_Y, p.z + nz * 1.5],
          [p.x + nx * 1.5, RAIL_Y + 1, p.z + nz * 1.5],
          0.045,
          0x5f625b,
        )
      box(
        root,
        0x65685e,
        [p.x + nx * 1.5, RAIL_Y + 0.9, p.z + nz * 1.5],
        [0.07, 0.08, railLength / 75 + 0.2],
        [0, a, 0],
      )
    }
    if (p.x > 25 && i % 6 === 0) {
      const h = goldenPeakHeight(p.x, p.z)
      if (h < RAIL_Y - 1)
        box(root, stone, [p.x, (h + RAIL_Y - 1) / 2, p.z], [1.5, RAIL_Y - 1 - h, 2])
    }
  }
  // Portal on the east face, flush with the granite wall mesh (which cuts out the opening).
  const portal = new THREE.Group()
  portal.position.set(tunnelFaceX(RAIL_Y + 2.5) - 0.45, RAIL_Y, TUNNEL.z)
  portal.rotation.y = Math.PI / 2
  root.add(portal)
  const archRing = new THREE.Shape()
  archRing.moveTo(-2.25, 0)
  archRing.lineTo(-2.25, 2.5)
  archRing.absarc(0, 2.5, 2.25, Math.PI, 0, true)
  archRing.lineTo(2.25, 0)
  archRing.lineTo(1.65, 0)
  archRing.lineTo(1.65, 2.5)
  archRing.absarc(0, 2.5, 1.65, 0, Math.PI, false)
  archRing.lineTo(-1.65, 0)
  archRing.closePath()
  const portalGeo = ctx.geometry(
    new THREE.ExtrudeGeometry(archRing, { depth: 0.8, bevelEnabled: false, curveSegments: 14 }),
  )
  ctx.add(portal, portalGeo, 0xc3bda8, [0, 0, 0])
  // A dark interior/end cap gives depth behind the cut-out wall; it stops just inside the wall face.
  const faceX = tunnelFaceX(RAIL_Y + 2) - 0.3,
    innerLength = faceX + 15,
    innerX = (faceX - 15) / 2
  box(root, 0x151b1d, [-15, RAIL_Y + 2, -92], [0.3, 4.5, 3.4])
  box(root, 0x42423c, [innerX, RAIL_Y - 0.2, -92], [innerLength, 0.3, 3.3])
  for (const z of [-93.7, -90.3]) box(root, 0x45453d, [innerX, RAIL_Y + 1.5, z], [innerLength, 3, 0.15])
  box(root, 0x353b39, [innerX, RAIL_Y + 4.3, -92], [innerLength, 0.2, 3.5])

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
  chalet(48, -70, 1.15, 0, true)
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

  // Both cable routes use the same curve for wire geometry and cabin positions.
  const valley = new THREE.Vector3(51, RAIL_Y + 7, -70)
  const shoulder = new THREE.Vector3(
    HORN_SHOULDER.x,
    GROUND_Y + HORN_SHOULDER.height + 4,
    HORN_SHOULDER.z,
  )
  const sx = -22,
    sz = massifFootZ(sx) - MASSIF.faceDepth - 6
  const summit = new THREE.Vector3(sx, goldenPeakHeight(sx, sz) + 4, sz)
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
    const p = cableAt(valley, shoulder, t, 1.5),
      h = goldenPeakHeight(p.x, p.z)
    ctx.beam(root, [p.x - 0.8, h, p.z], [p.x - 0.4, p.y, p.z], 0.16, 0x727a75)
    ctx.beam(root, [p.x + 0.8, h, p.z], [p.x + 0.4, p.y, p.z], 0.16, 0x727a75)
    box(root, 0x616e67, [p.x, p.y, p.z], [3, 0.2, 0.4])
  }
  const cabinGroups: { group: THREE.Group; upper: boolean; phase: number }[] = []
  for (const [a, b, sag] of [
    [valley, shoulder, 1.5],
    [shoulder, summit, 7],
  ] as const)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 32; i++) {
        const p = cableAt(a, b, i / 32, sag),
          q = cableAt(a, b, (i + 1) / 32, sag)
        p.z += side * 0.45
        q.z += side * 0.45
        ctx.beam(root, p.toArray(), q.toArray(), 0.055, 0x353e41, trunk)
      }
    }
  function cabin(upper: boolean, phase: number) {
    const g = new THREE.Group()
    root.add(g)
    const size = upper ? 1.45 : 1
    box(g, 0xb83431, [0, -1.75, 0], [1.65 * size, 1.8 * size, 1.55 * size])
    box(g, 0x8fb4bc, [0, -1.35, 0], [1.68 * size, 0.8 * size, 1.58 * size])
    box(g, 0x484b47, [0, -0.68, 0], [1.85 * size, 0.18, 1.7 * size])
    ctx.beam(g, [0, 0, 0], [0, -0.7, 0], 0.06, 0x333b3c)
    cabinGroups.push({ group: g, upper, phase })
  }
  for (let i = 0; i < 6; i++) cabin(false, i / 6)
  cabin(true, 0)
  cabin(true, 0.5)

  const train: THREE.Group[] = []
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group()
    g.name = i ? '红色客车' : '红色机车'
    root.add(g)
    train.push(g)
    box(g, 0xb72d2b, [0, 1.1, 0], [2, 1.9, 4.5])
    box(g, 0xc9c5b6, [0, 2.13, 0], [2.1, 0.25, 4.7])
    box(g, 0x444a49, [0, 0.15, 0], [1.9, 0.35, 4.3])
    for (const side of [-1, 1])
      for (const z of [-1.3, -0.45, 0.45, 1.3])
        box(g, 0x91b4be, [side * 1.02, 1.55, z], [0.07, 0.7, 0.62])
    box(g, 0x95b7bf, [0, 1.5, 2.27], [1.5, 0.8, 0.05])
    for (const x of [-1, 1])
      for (const z of [-1.5, 1.5])
        ctx.add(g, trunk, 0x333937, [x, 0.08, z], [0.25, 0.18, 0.25], [0, 0, Math.PI / 2])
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
    rail,
    railLength,
    update(elapsed: number) {
      clock.value = elapsed
      ctx.glow.emissiveIntensity = 0.12 + 1.1 * (1 - readWorldAmbient(root.parent ?? root).daylight)
      const phase = ((elapsed + 12) % 44) / 44,
        progress = (1 - Math.cos(phase * Math.PI * 2)) * 0.5
      for (let i = 0; i < train.length; i++) {
        const t = THREE.MathUtils.clamp(progress - (i * 4.9) / railLength, 0, 1),
          p = rail.getPointAt(t),
          d = rail.getTangentAt(t)
        train[i]!.position.copy(p)
        train[i]!.rotation.y = Math.atan2(d.x, d.z)
        train[i]!.visible = p.x > -13 + i * 0.05
      }
      for (const { group, upper, phase: offset } of cabinGroups) {
        const cycle = (elapsed / (upper ? 36 : 28) + offset) % 1,
          t = upper
            ? (1 - Math.cos(cycle * Math.PI * 2)) * 0.5
            : cycle < 0.5
              ? cycle * 2
              : 2 - cycle * 2
        group.position.copy(
          cableAt(upper ? shoulder : valley, upper ? summit : shoulder, t, upper ? 7 : 1.5),
        )
        group.position.z += cycle < 0.5 ? 0.45 : -0.45
      }
    },
    dispose() {
      ctx.dispose()
      root.clear()
    },
  }
}
