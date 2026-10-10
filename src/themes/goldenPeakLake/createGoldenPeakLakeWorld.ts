import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import {
  GROUND_Y,
  HORN_SHOULDER,
  LAKE_Y,
  MASSIF,
  TALUS,
  goldenPeakHeight,
  hornRelief,
  massifCrest,
  massifFootZ,
  massifRelief,
  rimRelief,
  spurRelief,
  talusRelief,
} from './goldenPeakLakeTerrain'

/**
 * 金峰镜湖的世界（G0 灰模）：一份采样地形 + 一张湖面 + 灰色占位块。
 *
 * G0 只回答构图问题——两座峰在开场一屏里够不够大、谷底和湖的比例、可建区在哪、
 * 环绕一周时峰的背面和地图边缘像不像样。所以地形只上分区底色，不做质感；拱桥、
 * 小镇、索道、火车、瀑布都是**纯色方块与线**，只为看尺度，S1～S4 逐个换成真东西。
 */

function sampleAxis(): number[] {
  const fine: number[] = []
  for (let v = -180; v <= 180; v += 1.5) fine.push(v)
  const outer: number[] = []
  for (let v = 186; v <= 300; v += 6) outer.push(v)
  return [-860, -560, -420, ...outer.map((v) => -v).reverse(), ...fine, ...outer, 420, 560, 860]
}

const COLOURS = {
  meadow: new THREE.Color(0x86b552),
  forest: new THREE.Color(0x355a35),
  granite: new THREE.Color(0xb9b4aa),
  graniteTop: new THREE.Color(0x9fa294),
  talus: new THREE.Color(0x8f8b84),
  hornRock: new THREE.Color(0x5f5c5a),
  snow: new THREE.Color(0xf4f6f8),
  shore: new THREE.Color(0x9b8f74),
  bed: new THREE.Color(0x4f5a4c),
}

/** 地表坡度（高度梯度的模长）。 */
function slopeAt(x: number, z: number): number {
  const e = 0.75
  const gx = (goldenPeakHeight(x + e, z) - goldenPeakHeight(x - e, z)) / (2 * e)
  const gz = (goldenPeakHeight(x, z + e) - goldenPeakHeight(x, z - e)) / (2 * e)
  return Math.hypot(gx, gz)
}

/** 分区底色：哪个地貌件最高就归谁，再按坡度分岩面与林坡。 */
function terrainColour(target: THREE.Color, x: number, z: number, h: number): THREE.Color {
  if (h < GROUND_Y - 0.05) {
    // 湖岸与河床：水面以上是卵石滩，以下压暗（湖面是半透明的）。
    return target.copy(COLOURS.shore).lerp(COLOURS.bed, THREE.MathUtils.smoothstep(LAKE_Y - h, 0, 1.5))
  }
  const massif = massifRelief(x, z),
    talus = talusRelief(x, z),
    horn = hornRelief(x, z),
    spur = spurRelief(x, z),
    rim = rimRelief(x, z)
  const top = Math.max(massif, talus, horn, spur, rim)
  if (top < 0.25) return target.copy(COLOURS.meadow)
  const slope = slopeAt(x, z)
  if (top === horn) {
    // 尖峰：缓的棱面、凹槽积雪，陡面露岩；雪线以下是林坡。
    const snowy = THREE.MathUtils.smoothstep(horn, 34, 46) * (1 - THREE.MathUtils.smoothstep(slope, 1.15, 1.6))
    const rocky = THREE.MathUtils.smoothstep(horn, 14, 24)
    target.copy(COLOURS.forest).lerp(COLOURS.hornRock, rocky)
    return target.lerp(COLOURS.snow, snowy)
  }
  if (top === massif) {
    // 巨墙：墙面花岗岩；穹顶是花岗岩上的稀疏松林，背坡往下越来越绿。
    const steep = THREE.MathUtils.smoothstep(slope, 0.9, 2.2)
    target.copy(COLOURS.forest).lerp(COLOURS.graniteTop, 0.22 * THREE.MathUtils.smoothstep(massif, 34, 56))
    return target.lerp(COLOURS.granite, steep)
  }
  if (top === talus) {
    // 碎石坡：上半截灰碎石，下半截被森林吃掉。
    return target.copy(COLOURS.forest).lerp(COLOURS.talus, THREE.MathUtils.smoothstep(talus, 3, 6.5))
  }
  // 支脊与四周的森林坡；坡脚一圈过渡回草甸。
  return target.copy(COLOURS.meadow).lerp(COLOURS.forest, THREE.MathUtils.smoothstep(top, 0.3, 2.5))
}

function createTerrain() {
  const axis = sampleAxis()
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  for (const z of axis)
    for (const x of axis) {
      const h = goldenPeakHeight(x, z)
      positions.push(x, h, z)
      terrainColour(colour, x, z, h)
      colors.push(colour.r, colour.g, colour.b)
    }
  const n = axis.length
  for (let row = 0; row < n - 1; row++)
    for (let col = 0; col < n - 1; col++) {
      const a = row * n + col,
        b = a + 1,
        c = a + n,
        d = c + 1
      if ((row + col) % 2) indices.push(a, c, d, a, d, b)
      else indices.push(a, c, b, b, c, d)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = '金峰镜湖 · 谷底、巨墙、尖峰与森林坡'
  mesh.userData.sceneElementId = 'golden-peak-terrain'
  return { mesh, geometry, material }
}

/** 湖面：一张铺满全图的半透明水面，只在湖和谷底河道里露出来。 */
function createLake() {
  const geometry = new THREE.PlaneGeometry(1720, 1720)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    color: 0x3c8f92,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    roughness: 0.2,
    metalness: 0.05,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = LAKE_Y
  mesh.renderOrder = 3
  mesh.name = '湖面'
  mesh.userData.sceneElementId = 'golden-peak-water'
  return { mesh, geometry, material }
}

type Vec3 = readonly [number, number, number]

/** G0 占位：纯色方块与线，只看尺度与构图。 */
function createPlaceholders() {
  const group = new THREE.Group()
  group.name = 'G0 占位（拱桥、小镇、索道、火车、瀑布）'
  const geometries: THREE.BufferGeometry[] = []
  const materials = new Map<number, THREE.MeshStandardMaterial>()
  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const roof = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1)
  roof.rotateY(Math.PI / 4)
  geometries.push(unitBox, roof)
  const paint = (hex: number) => {
    let m = materials.get(hex)
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85 })
      materials.set(hex, m)
    }
    return m
  }
  const ground = (x: number, z: number) => goldenPeakHeight(x, z)
  const box = (hex: number, centre: Vec3, size: Vec3, rotationY = 0) => {
    const mesh = new THREE.Mesh(unitBox, paint(hex))
    mesh.position.set(...centre)
    mesh.scale.set(...size)
    mesh.rotation.y = rotationY
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  /** 两点之间的一根方梁（缆索、轨道坡道）。 */
  const beam = (hex: number, a: Vec3, b: Vec3, thickness: number) => {
    const from = new THREE.Vector3(...a),
      to = new THREE.Vector3(...b)
    const mesh = new THREE.Mesh(unitBox, paint(hex))
    mesh.position.copy(from).add(to).multiplyScalar(0.5)
    mesh.scale.set(thickness, thickness, from.distanceTo(to))
    mesh.lookAt(to)
    mesh.castShadow = true
    group.add(mesh)
    return mesh
  }

  // 拱桥：峡谷口，东头架在支脊上，西头扎进巨墙东端的隧道口。
  const STONE = 0x9c9488
  const deckY = 13.5,
    bridgeZ = -92
  box(STONE, [9.5, deckY, bridgeZ], [30, 1.3, 3.4])
  for (const px of [-1, 4.5, 10, 15.5, 21]) {
    const base = ground(px, bridgeZ)
    box(STONE, [px, (base + deckY) / 2, bridgeZ], [1.8, deckY - base, 3])
  }
  box(0x1a1a1c, [-5.4, deckY + 2.4, bridgeZ], [1.2, 5.2, 4.2])
  // 火车：车站 → 沿支脊坡道 → 上桥。
  const station: Vec3 = [42, GROUND_Y + 2.5, -66]
  box(0xd9cdb6, station, [12, 5, 6], -0.5)
  beam(0x6b5d50, [36, GROUND_Y + 0.6, -70], [25, deckY + 0.6, bridgeZ], 1.6)
  box(0xc62b28, [12, deckY + 1.8, bridgeZ], [11, 2.2, 2.3])

  // 小镇：湖东岸两排木屋 + 尖顶小教堂。
  for (const [x, z, r] of [
    [32, -54, 0.1],
    [40, -56, -0.1],
    [48, -54, 0.15],
    [56, -57, 0],
    [64, -54, -0.1],
    [34, -42, 0.05],
    [42, -44, -0.15],
    [50, -41, 0.1],
    [58, -43, 0],
  ] as const) {
    const y = ground(x, z)
    box(0x6b4a33, [x, y + 1.9, z], [6, 3.8, 5], r)
    const cap = new THREE.Mesh(roof, paint(0x4a4a50))
    cap.position.set(x, y + 5.1, z)
    cap.scale.set(8.2, 2.6, 7)
    cap.rotation.y = r
    group.add(cap)
  }
  const churchY = ground(67, -37)
  box(0xf1eee6, [67, churchY + 3.5, -37], [5, 7, 9])
  const spire = new THREE.Mesh(roof, paint(0x4a4a50))
  spire.position.set(67, churchY + 13, -40.5)
  spire.scale.set(3, 9, 3)
  group.add(spire)
  box(0xf1eee6, [67, churchY + 5.5, -40.5], [3, 11, 3])

  // 索道第一段：车站 → 尖峰西棱肩部（两座塔）；第二段：肩部 → 巨墙顶，跨峡谷不立塔。
  const CABLE = 0x2b2b2b,
    CABIN = 0xd2231e
  const valley: Vec3 = [46, GROUND_Y + 8, -68]
  const shoulder: Vec3 = [HORN_SHOULDER.x, GROUND_Y + HORN_SHOULDER.height + 3, HORN_SHOULDER.z]
  box(0xd9cdb6, [shoulder[0], shoulder[1] - 1, shoulder[2]], [7, 4, 6])
  const wallTopX = -22,
    wallTopZ = massifFootZ(wallTopX) - MASSIF.faceDepth - 6
  const summit: Vec3 = [wallTopX, ground(wallTopX, wallTopZ) + 3, wallTopZ]
  box(0xd9cdb6, [summit[0], summit[1] - 1, summit[2]], [8, 4, 7])
  const lerp3 = (a: Vec3, b: Vec3, t: number, sag = 0): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
    a[2] + (b[2] - a[2]) * t,
  ]
  for (const t of [0.34, 0.67]) {
    const top = lerp3(valley, shoulder, t)
    const base = ground(top[0], top[2])
    box(0x777777, [top[0], (base + top[1]) / 2, top[2]], [0.8, top[1] - base, 0.8])
  }
  beam(CABLE, valley, shoulder, 0.35)
  for (const t of [0.2, 0.55, 0.85]) {
    const p = lerp3(valley, shoulder, t)
    box(CABIN, [p[0], p[1] - 1.6, p[2]], [1.8, 1.8, 1.8])
  }
  const SAG = 7
  let previous = shoulder
  for (let i = 1; i <= 10; i++) {
    const next = lerp3(shoulder, summit, i / 10, SAG)
    beam(CABLE, previous, next, 0.35)
    previous = next
  }
  const cabin = lerp3(shoulder, summit, 0.42, SAG)
  box(CABIN, [cabin[0], cabin[1] - 2.2, cabin[2]], [3.6, 2.6, 2.6])

  // 瀑布：巨墙东段墙面上一条白带，上窄下宽，离墙面一点。
  const fallX = -30
  const foot = massifFootZ(fallX)
  const crest = GROUND_Y + massifCrest(fallX) * 0.93
  const talusTop = GROUND_Y + TALUS.height * 0.9
  const ribbon = new THREE.BufferGeometry()
  const off = 0.9
  ribbon.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        fallX - 1.2, crest, foot - MASSIF.faceDepth * 0.8 + off,
        fallX + 1.2, crest, foot - MASSIF.faceDepth * 0.8 + off,
        fallX - 2.6, talusTop, foot + off,
        fallX + 2.6, talusTop, foot + off,
      ],
      3,
    ),
  )
  ribbon.setIndex([0, 2, 1, 1, 2, 3])
  ribbon.computeVertexNormals()
  geometries.push(ribbon)
  const water = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide })
  const fall = new THREE.Mesh(ribbon, water)
  fall.name = '瀑布（占位）'
  group.add(fall)
  return {
    group,
    dispose() {
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      water.dispose()
    },
  }
}

export function createGoldenPeakLakeWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '金峰镜湖'
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  for (const part of [createTerrain(), createLake()]) {
    root.add(part.mesh)
    geometries.push(part.geometry)
    materials.push(part.material)
  }
  const placeholders = createPlaceholders()
  root.add(placeholders.group)
  for (const id of ['golden-peak-wall', 'golden-peak-horn']) {
    const anchor = new THREE.Group()
    anchor.name = id === 'golden-peak-wall' ? '花岗岩巨墙' : '尖峰'
    placeLandmark(anchor, definition, id)
    root.add(anchor)
  }

  let disposed = false
  return {
    root,
    update() {},
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      placeholders.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
