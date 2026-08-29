import * as THREE from 'three'

import {
  AORAKI_RANGE,
  BRIDGE_CORRIDOR,
  CELL_SIZE,
  GLOWWORM_GROTTO,
  LAKE_TEKAPO,
  MAP_HEIGHT,
  MAP_WIDTH,
  MILFORD_FIORD,
  NORTH_ISLAND_SPANS,
  ROTORUA_POOLS,
  SOUTH_ISLAND_SPANS,
  cellCenter,
  classifyCell,
  expandSpans,
  isCoastalFringe,
  islandOutline,
  rectCenter,
  type RowSpan,
} from './newZealandTerrain'
import type { WorldDefinition, WorldRuntime } from '../types'

function createCanvas(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')
}

/**
 * Sheep-country paddocks.
 *
 * Enriched with vibrant sunlit pastures, golden hayfield drifts, and natural
 * drystone and hedgerow field boundaries that read clearly at any camera zoom.
 */
function createPastureTexture(): THREE.MeshStandardMaterial {
  const size = 256
  const g = createCanvas(size, size)
  if (!g) return new THREE.MeshStandardMaterial({ color: 0x82b86b, roughness: 0.94 })
  g.fillStyle = '#82b86b'
  g.fillRect(0, 0, size, size)

  // Golden and warm field drifts for rich pastoral contrast
  for (let index = 0; index < 12; index += 1) {
    g.fillStyle =
      index % 3 === 0
        ? 'rgba(218, 192, 110, 0.22)'
        : index % 3 === 1
          ? 'rgba(152, 202, 126, 0.24)'
          : 'rgba(96, 158, 80, 0.2)'
    g.beginPath()
    const rx = 32 + ((index * 37) % 42)
    const ry = 20 + ((index * 23) % 28)
    g.ellipse((index * 71) % size, (index * 113) % size, rx, ry, index * 0.85, 0, Math.PI * 2)
    g.fill()
  }

  // Paddock hedgerows & stone ditch boundaries
  for (let index = 0; index <= 4; index += 1) {
    const offset = (index % 2) * 18
    for (const [color, width, shift] of [
      ['rgba(50, 84, 40, 0.85)', 6, 0],
      ['rgba(168, 212, 138, 0.6)', 2, 4],
    ] as const) {
      g.strokeStyle = color
      g.lineWidth = width
      g.beginPath()
      g.moveTo(0, index * 64 + offset + shift)
      g.lineTo(size, index * 64 + offset - 12 + shift)
      g.stroke()
      g.beginPath()
      g.moveTo(index * 64 - offset + shift, 0)
      g.lineTo(index * 64 - offset + 14 + shift, size)
      g.stroke()
    }
  }

  // Subtle wildflower and clover micro-dots
  for (let index = 0; index < 180; index += 1) {
    g.fillStyle =
      index % 3 === 0
        ? 'rgba(255, 255, 245, 0.35)'
        : index % 3 === 1
          ? 'rgba(250, 215, 60, 0.3)'
          : 'rgba(56, 96, 48, 0.25)'
    g.fillRect((index * 53) % size, (index * 97) % size, 3, 2)
  }

  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1 / 70, 1 / 70)
  tex.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.94 })
}

/** North Island bush floor: darker, mottled, wetter rainforest floor with luminescent moss traces. */
function createFernFloorTexture(): THREE.MeshStandardMaterial {
  const size = 256
  const g = createCanvas(size, size)
  if (!g) return new THREE.MeshStandardMaterial({ color: 0x395f42, roughness: 0.96 })
  g.fillStyle = '#395f42'
  g.fillRect(0, 0, size, size)

  // Wet soil and bioluminescent moss variations
  for (let index = 0; index < 28; index += 1) {
    g.fillStyle =
      index % 3 === 0
        ? 'rgba(82, 154, 118, 0.28)'
        : index % 3 === 1
          ? 'rgba(42, 82, 52, 0.32)'
          : 'rgba(68, 126, 88, 0.22)'
    g.beginPath()
    const radius = 18 + ((index * 19) % 22)
    g.ellipse(
      (index * 61) % size,
      (index * 89) % size,
      radius,
      radius * 0.72,
      index * 0.5,
      0,
      Math.PI * 2,
    )
    g.fill()
  }

  // Winding root and fern frond vein patterns
  g.strokeStyle = 'rgba(28, 56, 36, 0.45)'
  g.lineWidth = 2
  for (let index = 0; index < 36; index += 1) {
    const x = (index * 71) % size
    const y = (index * 43) % size
    g.beginPath()
    g.arc(x, y, 10 + (index % 4) * 3.5, index, index + 2.5)
    g.stroke()
  }

  // Luminescent spore sparkles
  for (let index = 0; index < 120; index += 1) {
    g.fillStyle = index % 2 === 0 ? 'rgba(140, 245, 225, 0.24)' : 'rgba(90, 195, 160, 0.18)'
    g.fillRect((index * 47) % size, (index * 83) % size, 2, 2)
  }

  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1 / 60, 1 / 60)
  tex.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96 })
}

/** Pale shell sand for the beach ring that hides the grid staircase. */
function createBeachTexture(): THREE.MeshStandardMaterial {
  const size = 128
  const g = createCanvas(size, size)
  if (!g) return new THREE.MeshStandardMaterial({ color: 0xe6d9b8, roughness: 0.94 })
  g.fillStyle = '#e6d9b8'
  g.fillRect(0, 0, size, size)
  g.fillStyle = 'rgba(206, 190, 152, 0.5)'
  for (let index = 0; index < 40; index += 1) {
    g.beginPath()
    g.ellipse((index * 37) % size, (index * 59) % size, 14, 5, index * 0.6, 0, Math.PI * 2)
    g.fill()
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1 / 9, 1 / 9)
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.94 })
}

const materials = {
  pasture: createPastureTexture(),
  fernFloor: createFernFloorTexture(),
  beach: createBeachTexture(),
  ocean: new THREE.MeshStandardMaterial({
    color: 0x2f7d99,
    roughness: 0.24,
    metalness: 0.1,
    transparent: true,
    opacity: 0.92,
  }),
  shallows: new THREE.MeshStandardMaterial({
    color: 0x6fc0cc,
    roughness: 0.3,
    transparent: true,
    opacity: 0.78,
  }),
  /** Glacial flour is what makes Tekapo that opaque milky blue. */
  glacierLake: new THREE.MeshStandardMaterial({
    color: 0x53b8d4,
    roughness: 0.22,
    transparent: true,
    opacity: 0.9,
  }),
  fiordWater: new THREE.MeshStandardMaterial({
    color: 0x1f5f74,
    roughness: 0.18,
    transparent: true,
    opacity: 0.93,
  }),
  geothermal: new THREE.MeshStandardMaterial({
    color: 0x8fd8cf,
    roughness: 0.2,
    transparent: true,
    opacity: 0.88,
    emissive: 0x1d4f4a,
    emissiveIntensity: 0.3,
  }),
  steam: new THREE.MeshStandardMaterial({
    color: 0xf2f7f6,
    transparent: true,
    opacity: 0.3,
    roughness: 1,
  }),
  rock: new THREE.MeshStandardMaterial({ color: 0x7d7468, roughness: 0.95 }),
  darkRock: new THREE.MeshStandardMaterial({ color: 0x4c4a46, roughness: 0.96 }),
  scree: new THREE.MeshStandardMaterial({ color: 0x9a9082, roughness: 0.95 }),
  snow: new THREE.MeshStandardMaterial({ color: 0xf4f8fb, roughness: 0.7 }),
  tussock: new THREE.MeshStandardMaterial({ color: 0xbfa76a, roughness: 0.94 }),
  poplar: new THREE.MeshStandardMaterial({ color: 0x5f9145, roughness: 0.9 }),
  fern: new THREE.MeshStandardMaterial({ color: 0x3f7a45, roughness: 0.92 }),
  /** The silver fern's pale underside — New Zealand's own green. */
  silverFern: new THREE.MeshStandardMaterial({ color: 0xa9c6a0, roughness: 0.88 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.94 }),
  flax: new THREE.MeshStandardMaterial({ color: 0x4f7a52, roughness: 0.9 }),
  timber: new THREE.MeshStandardMaterial({ color: 0xa9793f, roughness: 0.88 }),
  paintedSteel: new THREE.MeshStandardMaterial({ color: 0xcf5a45, roughness: 0.6 }),
  cable: new THREE.MeshStandardMaterial({ color: 0x8e8f92, roughness: 0.5, metalness: 0.4 }),
  deck: new THREE.MeshStandardMaterial({ color: 0x8f8b83, roughness: 0.9 }),
  cityGlass: new THREE.MeshStandardMaterial({
    color: 0x9db6c4,
    roughness: 0.35,
    metalness: 0.25,
  }),
  cityWall: new THREE.MeshStandardMaterial({ color: 0xc4c8cb, roughness: 0.85 }),
  cityShadowWall: new THREE.MeshStandardMaterial({ color: 0x667078, roughness: 0.9 }),
  cityRoof: new THREE.MeshStandardMaterial({ color: 0x515860, roughness: 0.88 }),
  /** Opaque emissive bands keep the distant waterfront legible after dusk. */
  cityWindow: new THREE.MeshStandardMaterial({
    color: 0xffc66c,
    emissive: 0xd98232,
    emissiveIntensity: 0.38,
    roughness: 0.58,
  }),
  towerShaft: new THREE.MeshStandardMaterial({ color: 0xe4e7ea, roughness: 0.6 }),
  hull: new THREE.MeshStandardMaterial({ color: 0xf1f3f4, roughness: 0.7 }),
  hullBand: new THREE.MeshStandardMaterial({ color: 0x2f5f8a, roughness: 0.7 }),
  lampPost: new THREE.MeshStandardMaterial({ color: 0x3f4a4f, roughness: 0.8 }),
  lampGlow: new THREE.MeshStandardMaterial({
    color: 0xffe6a8,
    emissive: 0xffc860,
    emissiveIntensity: 0.9,
    roughness: 0.4,
  }),
  /** Waitomo's colony read through the cave mouth; brightened after dusk. */
  glowworm: new THREE.MeshStandardMaterial({
    color: 0x8ef0ff,
    emissive: 0x2fd8f0,
    emissiveIntensity: 1.1,
    roughness: 0.4,
  }),
  plaza: new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.92 }),
  trail: new THREE.MeshStandardMaterial({ color: 0xc2b189, roughness: 0.94 }),
  drystone: new THREE.MeshStandardMaterial({ color: 0x6e685f, roughness: 0.94 }),
  wildflowerWhite: new THREE.MeshStandardMaterial({ color: 0xfaf9f5, roughness: 0.9 }),
  wildflowerYellow: new THREE.MeshStandardMaterial({ color: 0xfad02c, roughness: 0.88 }),
  wildflowerPurple: new THREE.MeshStandardMaterial({ color: 0xb589d6, roughness: 0.9 }),
  streamWater: new THREE.MeshStandardMaterial({
    color: 0x56bcd4,
    roughness: 0.18,
    transparent: true,
    opacity: 0.88,
  }),
  streamCobble: new THREE.MeshStandardMaterial({ color: 0x8a8275, roughness: 0.92 }),
  streamCobbleDark: new THREE.MeshStandardMaterial({ color: 0x5a544b, roughness: 0.95 }),
  terraceRock: new THREE.MeshStandardMaterial({ color: 0x82786a, roughness: 0.95 }),
  silicaTerrace: new THREE.MeshStandardMaterial({ color: 0xd9e3db, roughness: 0.92 }),
  volcanicTerrace: new THREE.MeshStandardMaterial({ color: 0x4f473f, roughness: 0.96 }),
  lighthouseRed: new THREE.MeshStandardMaterial({ color: 0xba3c32, roughness: 0.65 }),
  lighthouseWhite: new THREE.MeshStandardMaterial({ color: 0xf5f3ee, roughness: 0.7 }),
  lighthouseBeam: new THREE.MeshStandardMaterial({
    color: 0xfff6c2,
    emissive: 0xffe680,
    emissiveIntensity: 1.1,
    transparent: true,
    opacity: 0.42,
    roughness: 0.2,
  }),
  seabirdWhite: new THREE.MeshStandardMaterial({ color: 0xf0f4f8, roughness: 0.8 }),
  seabirdWingTip: new THREE.MeshStandardMaterial({ color: 0x383e44, roughness: 0.85 }),
  seabirdBeak: new THREE.MeshStandardMaterial({ color: 0xeaa228, roughness: 0.7 }),
  foamWave: new THREE.MeshStandardMaterial({
    color: 0xf2faff,
    transparent: true,
    opacity: 0.65,
    roughness: 0.3,
  }),
  valleyMist: new THREE.MeshStandardMaterial({
    color: 0xebf5f7,
    transparent: true,
    opacity: 0.22,
    roughness: 1.0,
  }),
  bannerCloud: new THREE.MeshStandardMaterial({
    color: 0xf7fafc,
    transparent: true,
    opacity: 0.6,
    roughness: 0.9,
  }),
}

function register<T extends THREE.Object3D>(object: T, sceneElementId: string): T {
  object.userData.sceneElementId = sceneElementId
  return object
}

function enableShadows(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    if (child.userData.skipShadow) return
    child.castShadow = true
    child.receiveShadow = true
  })
}

/** Deterministic per-cell noise; scatter must survive a reload unchanged. */
function hashUnit(x: number, y: number, salt: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453
  return value - Math.floor(value)
}

/**
 * Flat plate matching an island's exact cell outline.
 *
 * Extruded from the same span table the grid uses, so the drawn shoreline lands
 * on the cell boundary the placement preview snaps to.
 */
function createLandPlate(
  spans: readonly RowSpan[],
  thickness: number,
  material: THREE.Material,
  topY: number,
): THREE.Mesh {
  const outline = islandOutline(spans)
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)))
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
  geometry.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = topY - thickness
  return mesh
}

/**
 * Land, then sand, then surf.
 *
 * Three copies of the same outline at 0/1/2 cells of expansion. The two-unit
 * staircase the grid forces on the coast ends up buried under the beach and the
 * shallows instead of being the island's silhouette.
 */
function createIslandShelf(
  spans: readonly RowSpan[],
  groundY: number,
  waterLevel: number,
  landMaterial: THREE.Material,
): THREE.Group {
  const group = new THREE.Group()
  const shallows = createLandPlate(
    expandSpans(spans, 2),
    0.6,
    materials.shallows,
    waterLevel + 0.06,
  )
  shallows.userData.skipShadow = true
  const beach = createLandPlate(expandSpans(spans, 1), 1.1, materials.beach, groundY - 0.06)
  const land = createLandPlate(spans, 1.4, landMaterial, groundY)
  land.receiveShadow = true
  group.add(shallows, beach, land)
  return group
}

/** Inset water body (lake, fiord, geothermal field) sunk into a land plate. */
function createInsetWater(
  cells: readonly { x: number; y: number }[],
  material: THREE.Material,
  surfaceY: number,
): THREE.Group {
  const group = new THREE.Group()
  const geometry = new THREE.BoxGeometry(2, 0.4, 2)
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(cells.length, 1))
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const scale = new THREE.Vector3(1.02, 1, 1.02)
  cells.forEach((cell, index) => {
    const center = cellCenter(cell.x, cell.y)
    matrix.compose(new THREE.Vector3(center.x, surfaceY, center.z), rotation, scale)
    mesh.setMatrixAt(index, matrix)
  })
  mesh.instanceMatrix.needsUpdate = true
  mesh.userData.skipShadow = true
  group.add(mesh)
  return group
}

function cellsOf(rect: { minX: number; maxX: number; minY: number; maxY: number }) {
  const cells: Array<{ x: number; y: number }> = []
  for (let y = rect.minY; y <= rect.maxY; y += 1) {
    for (let x = rect.minX; x <= rect.maxX; x += 1) {
      if (classifyCell(x, y) === 'water' || classifyCell(x, y) === 'protected') cells.push({ x, y })
    }
  }
  return cells
}

/**
 * The Southern Alps, running northeast to southwest as they do in life.
 *
 * Every peak sits on protected cells, so the range frames the park without
 * taking a single buildable cell away from it. Snow caps are separate cones
 * rather than a vertex-coloured band — at this poly count a hard snow line
 * reads better from the game camera than a gradient.
 */
function createSouthernAlps(
  groundY: number,
  center: { readonly x: number; readonly z: number },
): THREE.Group {
  const range = register(new THREE.Group(), 'southern-alps-ridge')
  range.name = '南阿尔卑斯山脊'
  // Offsets from the range's centre (which tracks `AORAKI_RANGE`, the actual
  // protected zone), not absolute world coordinates — a hardcoded absolute
  // list is what let this range and `AORAKI_RANGE` silently drift apart the
  // first time the map's dimensions changed.
  const peaks: ReadonlyArray<readonly [dx: number, dz: number, radius: number, height: number]> = [
    [-14, -14, 4.4, 9],
    [-10, -10, 5.6, 14],
    [-6.5, -6.5, 7.4, 22],
    [-3, -3, 6, 16],
    [0.5, 0, 5.2, 12.5],
    [4, 3, 4, 8.5],
    [-11.5, -3.5, 4.2, 7.5],
    [-5, 2.5, 4.6, 9.5],
  ]
  for (const [dx, dz, radius, height] of peaks) {
    const x = center.x + dx
    const z = center.z + dz
    const rock = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 6), materials.rock)
    rock.position.set(x, groundY + height / 2 - 0.4, z)
    rock.rotation.y = (dx + dz) * 0.21
    range.add(rock)
    // Snow only where a real range would hold it — the tall ones.
    if (height < 10) continue
    const capHeight = height * 0.36
    const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.42, capHeight, 6), materials.snow)
    cap.position.set(x, groundY + height - capHeight / 2 - 0.4, z)
    cap.rotation.y = rock.rotation.y
    range.add(cap)
  }
  // Scree fans spilling off the range onto the tussock flats.
  for (let index = 0; index < 7; index += 1) {
    const fan = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.4, 5), materials.scree)
    fan.position.set(center.x - 15 - index * 2.4, groundY + 0.3, center.z - 12 + index * 2.2)
    fan.rotation.y = index
    fan.scale.set(1, 1, 1.6)
    range.add(fan)
  }
  return range
}

/** Aoraki itself: the one peak tall enough to be the island's landmark. */
function createAoraki(groundY: number): THREE.Group {
  const group = new THREE.Group()
  group.name = '库克山'
  const height = 30
  const rock = new THREE.Mesh(new THREE.ConeGeometry(9.5, height, 7), materials.rock)
  rock.position.y = groundY + height / 2 - 0.4
  const cap = new THREE.Mesh(new THREE.ConeGeometry(4.6, height * 0.42, 7), materials.snow)
  cap.position.y = groundY + height - height * 0.21 - 0.4
  // A shoulder ridge keeps the silhouette from reading as a plain cone.
  const shoulder = new THREE.Mesh(new THREE.ConeGeometry(6, height * 0.62, 6), materials.rock)
  shoulder.position.set(5.5, groundY + height * 0.31 - 0.4, 3)
  shoulder.rotation.y = 0.6
  const shoulderCap = new THREE.Mesh(new THREE.ConeGeometry(2.6, height * 0.2, 6), materials.snow)
  shoulderCap.position.set(5.5, groundY + height * 0.62 - height * 0.1 - 0.4, 3)
  group.add(rock, cap, shoulder, shoulderCap)
  return group
}

/** Glacial lake plus the moraine shelf that dams it. */
function createLakeTekapo(groundY: number): THREE.Group {
  const lake = register(new THREE.Group(), 'lake-tekapo')
  lake.name = '蒂卡波湖'
  lake.add(createInsetWater(cellsOf(LAKE_TEKAPO), materials.glacierLake, groundY - 0.18))
  const center = rectCenter(LAKE_TEKAPO)
  for (let index = 0; index < 9; index += 1) {
    const boulder = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.5 + (index % 3) * 0.28, 0),
      materials.scree,
    )
    const angle = (index / 9) * Math.PI * 2
    boulder.position.set(
      center.x + Math.cos(angle) * 9.5,
      groundY + 0.2,
      center.z + Math.sin(angle) * 7,
    )
    lake.add(boulder)
  }
  return lake
}

/**
 * Milford-style inlet: a slot of dark water between two folded rock walls.
 *
 * Built from tilted, tapering slabs rather than boxes. The first pass used
 * three tall cuboids and read unmistakably as a derelict concrete building —
 * at this poly count a cliff needs a sloped face and a broken skyline, or the
 * eye files it as architecture.
 */
function createMilfordFiord(groundY: number): THREE.Group {
  const fiord = register(new THREE.Group(), 'milford-fiord')
  fiord.name = '米尔福德峡湾'
  fiord.add(createInsetWater(cellsOf(MILFORD_FIORD), materials.fiordWater, groundY - 0.35))
  const center = rectCenter(MILFORD_FIORD)
  // Two ridges flanking the channel, each a run of leaning buttresses whose
  // heights rise inland — the valley deepens as it cuts into the range.
  for (const side of [-1, 1] as const) {
    for (let index = 0; index < 5; index += 1) {
      const height = 5.5 + index * 1.9
      const width = 3.6 - index * 0.3
      const buttress = new THREE.Mesh(
        new THREE.CylinderGeometry(width * 0.42, width * 0.78, height, 5),
        materials.rock,
      )
      buttress.position.set(
        center.x - 4 + index * 2.5 + side * 0.6,
        groundY + height / 2 - 0.6,
        center.z + side * (4.4 + index * 0.35),
      )
      buttress.rotation.set(side * -0.16, index * 0.7, 0)
      fiord.add(buttress)
      // Bush clinging to the shoulder, the way Fiordland walls are green to
      // the waterline.
      const scrub = new THREE.Mesh(new THREE.IcosahedronGeometry(width * 0.4, 0), materials.fern)
      scrub.position.set(
        center.x - 4 + index * 2.5 + side * 0.6,
        groundY + height - 0.8,
        center.z + side * (4.4 + index * 0.35),
      )
      scrub.scale.y = 0.6
      fiord.add(scrub)
    }
  }
  // Head of the fiord, closing the inland end against the mountains.
  const head = new THREE.Mesh(new THREE.ConeGeometry(5.2, 13, 6), materials.rock)
  head.position.set(center.x + 6.5, groundY + 5.9, center.z)
  head.rotation.y = 0.4
  const headCap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4.2, 6), materials.snow)
  headCap.position.set(center.x + 6.5, groundY + 10.4, center.z)
  headCap.rotation.y = 0.4
  fiord.add(head, headCap)
  return fiord
}

/**
 * Rotorua's silica terraces. The steam is the point — it is the one piece of
 * this map that is visibly, continuously alive at any zoom level.
 */
function createRotoruaPools(groundY: number): { root: THREE.Group; steam: THREE.Mesh[] } {
  const pools = register(new THREE.Group(), 'rotorua-geothermal-pools')
  pools.name = '罗托鲁瓦地热池'
  pools.add(createInsetWater(cellsOf(ROTORUA_POOLS), materials.geothermal, groundY - 0.12))
  const center = rectCenter(ROTORUA_POOLS)
  // Sinter terraces stepping down toward the middle of the field.
  for (let index = 0; index < 4; index += 1) {
    const terrace = new THREE.Mesh(
      new THREE.CylinderGeometry(6.4 - index * 1.3, 7.2 - index * 1.3, 0.42, 9),
      materials.scree,
    )
    terrace.position.set(center.x, groundY + 0.1 + index * 0.34, center.z)
    pools.add(terrace)
  }
  const steam: THREE.Mesh[] = []
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2
    const plume = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 0), materials.steam)
    plume.position.set(
      center.x + Math.cos(angle) * 5,
      groundY + 2.4,
      center.z + Math.sin(angle) * 3.6,
    )
    plume.userData.skipShadow = true
    plume.userData.phase = index * 1.05
    plume.userData.baseY = plume.position.y
    steam.push(plume)
    pools.add(plume)
  }
  return { root: pools, steam }
}

/** Waitomo: a limestone bluff with a lit cave mouth cut into it. */
function createGlowwormGrotto(groundY: number): { root: THREE.Group; glow: THREE.Mesh } {
  const grotto = new THREE.Group()
  grotto.name = '怀托摩萤火虫洞'
  // A limestone outcrop of stacked, jostled blocks. A single tapering cylinder
  // — the first attempt — read as a grey dome sitting on the lawn; karst is
  // angular and broken, and the silhouette has to say so.
  const blocks: ReadonlyArray<readonly [x: number, y: number, z: number, r: number, h: number]> = [
    [-3.6, 2.6, -2.2, 4.6, 5.6],
    [2.8, 3.4, -3, 5.2, 7.2],
    [4.2, 2.2, 2.6, 4.2, 5],
    [-4.4, 1.9, 2.8, 3.8, 4.4],
    [0, 4.6, -0.4, 4.4, 9.6],
  ]
  for (const [x, y, z, radius, height] of blocks) {
    const block = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.82, radius, height, 6),
      materials.rock,
    )
    block.position.set(x, groundY + y, z)
    block.rotation.set(0.06, x * 0.4 + z, 0.05)
    grotto.add(block)
  }
  // The cave mouth: a dark arch cut into the seaward face.
  const mouth = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 3, 4.6, 10, 1, false, 0, Math.PI),
    materials.darkRock,
  )
  mouth.position.set(0, groundY + 2.2, 5.2)
  mouth.rotation.y = Math.PI
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.1, 2.2), materials.rock)
  lintel.position.set(0, groundY + 4.9, 5)
  lintel.rotation.z = 0.04
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1.7, 10, 8), materials.glowworm)
  glow.position.set(0, groundY + 2, 5.9)
  glow.userData.skipShadow = true
  grotto.add(lintel)
  // Bush crowding the bluff, the way Waitomo's entrances actually sit.
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 0), materials.fern)
    bush.position.set(Math.cos(angle) * 9.6, groundY + 1, Math.sin(angle) * 9.6)
    bush.scale.y = 0.8
    grotto.add(bush)
  }
  grotto.add(mouth, glow)
  return { root: grotto, glow }
}

/**
 * The bridge that makes the two islands one park.
 *
 * The deck sits flush with ground level over the corridor cells, so the roads
 * the player lays across it render on the deck and the pathfinder never has to
 * know the strait is there. Towers and cables are what sell it as a crossing
 * rather than a causeway. See M9 §2.2.
 */
function createCookStraitBridge(
  groundY: number,
  waterLevel: number,
  center: { readonly x: number; readonly z: number },
): THREE.Group {
  const bridge = register(new THREE.Group(), 'cook-strait-bridge')
  bridge.name = '跨海大桥'
  const deckLength = 24
  const cx = center.x
  const cz = center.z
  const nearTowerZ = cz + deckLength / 2 - 3.5
  const farTowerZ = cz - deckLength / 2 + 3.5
  const deck = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.7, deckLength), materials.deck)
  deck.position.set(cx, groundY - 0.5, cz)
  bridge.add(deck)

  for (const side of [-1, 1] as const) {
    const railing = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.9, deckLength),
      materials.paintedSteel,
    )
    railing.position.set(cx + side * 4.05, groundY + 0.3, cz)
    bridge.add(railing)
  }
  // Piers reaching down through the water to the seabed, spread along the
  // deck's length.
  for (let index = 0; index < 5; index += 1) {
    const pierZ = cz - deckLength / 2 + 2 + index * (deckLength - 4) * 0.25
    for (const side of [-1, 1] as const) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 5.4, 7), materials.deck)
      pier.position.set(cx + side * 3, waterLevel - 1.6, pierZ)
      bridge.add(pier)
    }
  }
  // Two portal towers with a cable fan — the silhouette that says "bridge".
  for (const towerZ of [nearTowerZ, farTowerZ]) {
    for (const side of [-1, 1] as const) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 11, 0.7), materials.paintedSteel)
      leg.position.set(cx + side * 3.9, groundY + 5.2, towerZ)
      bridge.add(leg)
    }
    const crossbeam = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.7, 0.7), materials.paintedSteel)
    crossbeam.position.set(cx, groundY + 9.6, towerZ)
    bridge.add(crossbeam)
    for (let index = 1; index <= 3; index += 1) {
      for (const side of [-1, 1] as const) {
        const reach = index * 1.5
        const cable = new THREE.Mesh(
          new THREE.CylinderGeometry(0.07, 0.07, Math.hypot(9.2, reach), 4),
          materials.cable,
        )
        cable.position.set(
          cx + side * 3.9,
          groundY + 5.2,
          towerZ + (towerZ === nearTowerZ ? -reach : reach),
        )
        cable.rotation.x = Math.atan2(reach, 9.2) * (towerZ === nearTowerZ ? 1 : -1)
        bridge.add(cable)
      }
    }
  }
  return bridge
}

interface Ferry {
  root: THREE.Group
  speed: number
  phase: number
  baseY: number
  z: number
  span: number
}

/** Interislander-style ferry working the strait, east to west and back. */
function createFerry(waterLevel: number, straitZ: number, span: number): Ferry {
  const root = register(new THREE.Group(), 'cook-strait-ferry')
  root.name = '海峡渡轮'
  const hull = new THREE.Mesh(new THREE.BoxGeometry(7.5, 1.5, 2.6), materials.hull)
  hull.position.y = 0.75
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.4, 4), materials.hull)
  bow.rotation.z = -Math.PI / 2
  bow.rotation.y = Math.PI / 4
  bow.position.set(4.4, 0.75, 0)
  const band = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.45, 2.7), materials.hullBand)
  band.position.y = 0.35
  const house = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.5, 2.1), materials.hull)
  house.position.set(-0.8, 2.2, 0)
  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.8, 1.7), materials.cityGlass)
  bridgeDeck.position.set(0.6, 3.3, 0)
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 1.4, 8), materials.hullBand)
  funnel.position.set(-1.9, 3.6, 0)
  root.add(hull, bow, band, house, bridgeDeck, funnel)
  root.position.y = waterLevel + 0.1
  return { root, speed: 2.4, phase: 0, baseY: waterLevel + 0.1, z: straitZ, span }
}

/**
 * Auckland across the water.
 *
 * A horizon band on the far background rows: close enough to name the city,
 * far enough that it never competes with the park for attention.
 */
function createAucklandSkyline(groundY: number, bandZ: number): THREE.Group {
  const skyline = register(new THREE.Group(), 'auckland-skyline')
  skyline.name = '奥克兰对岸天际线'
  // Green headland rather than a bare slab — the first pass used the building
  // material here and the far shore read as a concrete apron the city was
  // parked on. Widened to span the whole (now much wider) map, not just the
  // old small island's footprint.
  const shore = new THREE.Mesh(new THREE.BoxGeometry(190, 1.2, 16), materials.fernFloor)
  shore.position.set(0, groundY - 0.6, bandZ)
  shore.userData.skipShadow = true
  const quay = new THREE.Mesh(new THREE.BoxGeometry(190, 0.9, 2.4), materials.deck)
  quay.position.set(0, groundY - 0.5, bandZ + 7.6)
  quay.userData.skipShadow = true
  skyline.add(shore, quay)

  // The city is deliberately only a handful of shared low-poly forms. Three
  // depth bands, darker roofs and sparse warm bands are enough to make it read
  // as Auckland across the water without competing with buildable scenery.
  const blockGeometry = new THREE.BoxGeometry(1, 1, 1)
  const roofGeometry = new THREE.ConeGeometry(1, 1, 4)
  const windowGeometry = new THREE.BoxGeometry(1, 0.14, 0.08)
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  const position = new THREE.Vector3()

  const farBuildings = new THREE.InstancedMesh(blockGeometry, materials.cityShadowWall, 22)
  const midBuildings = new THREE.InstancedMesh(blockGeometry, materials.cityWall, 28)
  const harbourBuildings = new THREE.InstancedMesh(blockGeometry, materials.cityGlass, 18)
  const roofAccents = new THREE.InstancedMesh(roofGeometry, materials.cityRoof, 17)
  const warmWindowBands = new THREE.InstancedMesh(windowGeometry, materials.cityWindow, 102)
  for (const layer of [
    farBuildings,
    midBuildings,
    harbourBuildings,
    roofAccents,
    warmWindowBands,
  ]) {
    layer.userData.skipShadow = true
  }
  farBuildings.userData.skylineLayer = 'far-buildings'
  midBuildings.userData.skylineLayer = 'mid-buildings'
  harbourBuildings.userData.skylineLayer = 'harbour-buildings'
  roofAccents.userData.skylineLayer = 'roof-accents'
  warmWindowBands.userData.skylineLayer = 'warm-window-bands'

  type SkylineBuilding = {
    readonly x: number
    readonly height: number
    readonly width: number
    readonly depth: number
    readonly z: number
  }
  const buildings: SkylineBuilding[] = []
  const populateBand = (
    target: THREE.InstancedMesh,
    count: number,
    zOffset: number,
    minHeight: number,
    heightRange: number,
    seed: number,
  ) => {
    for (let index = 0; index < count; index += 1) {
      const x = -88 + index * (176 / (count - 1)) + (hashUnit(index, seed, 1) - 0.5) * 2.6
      const height = minHeight + hashUnit(index, seed, 2) * heightRange
      const width = 2.8 + hashUnit(index, seed, 3) * 3.1
      const depth = width * (0.72 + hashUnit(index, seed, 4) * 0.28)
      const z = bandZ + zOffset + hashUnit(index, seed, 5) * 1.6
      position.set(x, groundY + height / 2 - 0.2, z)
      scale.set(width, height, depth)
      matrix.compose(position, rotation, scale)
      target.setMatrixAt(index, matrix)
      buildings.push({ x, height, width, depth, z })
    }
    target.instanceMatrix.needsUpdate = true
  }
  populateBand(farBuildings, 22, -2.4, 3.8, 7.2, 31)
  populateBand(midBuildings, 28, 1.1, 5.2, 12.6, 47)
  populateBand(harbourBuildings, 18, 4.4, 3.4, 8.4, 61)

  let roofIndex = 0
  let windowIndex = 0
  for (let index = 0; index < buildings.length; index += 1) {
    const building = buildings[index]!
    if (index % 4 === 0) {
      position.set(building.x, groundY + building.height + 0.25, building.z)
      scale.set(building.width * 0.62, 0.9 + (index % 3) * 0.18, building.depth * 0.62)
      matrix.compose(position, rotation, scale)
      roofAccents.setMatrixAt(roofIndex, matrix)
      roofIndex += 1
    }
    // A few broad bands are more stable at camera distance than a literal
    // window grid, and remain opaque for the static background budget.
    if (index % 2 !== 0 || building.height < 7) continue
    for (let row = 1; row <= 3 && row * 2.4 < building.height; row += 1) {
      position.set(building.x, groundY + row * 2.4, building.z + building.depth / 2 + 0.06)
      scale.set(building.width * 0.68, 1, 1)
      matrix.compose(position, rotation, scale)
      warmWindowBands.setMatrixAt(windowIndex, matrix)
      windowIndex += 1
    }
  }
  roofAccents.count = roofIndex
  roofAccents.instanceMatrix.needsUpdate = true
  warmWindowBands.count = windowIndex
  warmWindowBands.instanceMatrix.needsUpdate = true
  skyline.add(farBuildings, midBuildings, harbourBuildings, roofAccents, warmWindowBands)
  // Harbour cranes: Auckland's waterfront reads wrong without them.
  for (const craneX of [-40, -6, 34, 62]) {
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 0.5), materials.paintedSteel)
    mast.position.set(craneX, groundY + 4.5, bandZ + 7.5)
    const jib = new THREE.Mesh(new THREE.BoxGeometry(9, 0.4, 0.4), materials.paintedSteel)
    jib.position.set(craneX + 3, groundY + 8.8, bandZ + 7.5)
    skyline.add(mast, jib)
  }
  return skyline
}

/** Sky Tower — the one silhouette that fixes the city as Auckland. */
function createSkyTower(groundY: number): THREE.Group {
  const tower = new THREE.Group()
  tower.name = '奥克兰天空塔'
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.8, 24, 10), materials.towerShaft)
  shaft.position.y = groundY + 12
  const pod = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.3, 3.2, 10), materials.cityGlass)
  pod.position.y = groundY + 22.5
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.5, 10), materials.towerShaft)
  collar.position.y = groundY + 24.4
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.5, 4.4, 8), materials.towerShaft)
  upper.position.y = groundY + 27
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.28, 9, 6), materials.towerShaft)
  mast.position.y = groundY + 33.5
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), materials.lampGlow)
  beacon.position.y = groundY + 38
  tower.add(shaft, pod, collar, upper, mast, beacon)
  return tower
}

type PlantKind = 'poplar' | 'cabbage-tree' | 'tree-fern' | 'flax' | 'tussock'

type PlantPlacement = readonly [x: number, z: number, scale: number, kind: PlantKind]

/**
 * Every background plant on both islands, as five instanced meshes.
 *
 * The shore ring alone is 228 cells; planted as individual groups that would
 * have been the most expensive thing in the scene. Five forms — windbreak
 * poplar, cabbage tree, tree fern, flax and tussock — cover the checklist's
 * three-silhouette requirement with room to spare, and the scale spread is what
 * gives the coast a layered edge instead of a hedge of clones.
 */
function createPlantField(plants: readonly PlantPlacement[], groundY: number): THREE.Group {
  const group = new THREE.Group()
  group.name = '植被'
  const of = (kind: PlantKind) => plants.filter(([, , , plantKind]) => plantKind === kind)
  const poplars = of('poplar')
  const cabbage = of('cabbage-tree')
  const ferns = of('tree-fern')
  const flaxes = of('flax')
  const tussocks = of('tussock')

  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const euler = new THREE.Euler()

  // Lombardy poplars: the tall thin windbreaks that line New Zealand paddocks.
  const poplarTrunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.16, 0.26, 1.6, 5),
    materials.trunk,
    Math.max(poplars.length, 1),
  )
  const poplarCrowns = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.95, 5.4, 6),
    materials.poplar,
    Math.max(poplars.length, 1),
  )
  poplars.forEach(([x, z, scale], index) => {
    const uniform = new THREE.Vector3(scale, scale, scale)
    rotation.identity()
    matrix.compose(new THREE.Vector3(x, groundY + 0.8 * scale, z), rotation, uniform)
    poplarTrunks.setMatrixAt(index, matrix)
    matrix.compose(new THREE.Vector3(x, groundY + 4.1 * scale, z), rotation, uniform)
    poplarCrowns.setMatrixAt(index, matrix)
  })

  // Cabbage trees: bare trunk, spiky head — unmistakably a NZ silhouette.
  const cabbageTrunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.3, 3.4, 5),
    materials.trunk,
    Math.max(cabbage.length, 1),
  )
  const cabbageHeads = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1.05, 0),
    materials.flax,
    Math.max(cabbage.length, 1),
  )
  cabbage.forEach(([x, z, scale], index) => {
    const uniform = new THREE.Vector3(scale, scale, scale)
    rotation.identity()
    matrix.compose(new THREE.Vector3(x, groundY + 1.7 * scale, z), rotation, uniform)
    cabbageTrunks.setMatrixAt(index, matrix)
    matrix.compose(
      new THREE.Vector3(x, groundY + 3.8 * scale, z),
      rotation,
      new THREE.Vector3(scale, scale * 0.75, scale),
    )
    cabbageHeads.setMatrixAt(index, matrix)
  })

  // Tree ferns: short trunk, wide radiating fronds, pale underside.
  const frondsPerFern = 6
  const fernTrunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.32, 2.6, 6),
    materials.trunk,
    Math.max(ferns.length, 1),
  )
  const fernFronds = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.42, 2.6, 4),
    materials.silverFern,
    Math.max(ferns.length * frondsPerFern, 1),
  )
  ferns.forEach(([x, z, scale], index) => {
    const uniform = new THREE.Vector3(scale, scale, scale)
    rotation.identity()
    matrix.compose(new THREE.Vector3(x, groundY + 1.3 * scale, z), rotation, uniform)
    fernTrunks.setMatrixAt(index, matrix)
    for (let frond = 0; frond < frondsPerFern; frond += 1) {
      const angle = (frond / frondsPerFern) * Math.PI * 2 + x * 0.1
      rotation.setFromEuler(euler.set(0, -angle, Math.PI / 2.4))
      matrix.compose(
        new THREE.Vector3(
          x + Math.cos(angle) * 0.85 * scale,
          groundY + 2.7 * scale,
          z + Math.sin(angle) * 0.85 * scale,
        ),
        rotation,
        uniform,
      )
      fernFronds.setMatrixAt(index * frondsPerFern + frond, matrix)
    }
  })

  const flaxBlades = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.5, 2.2, 4),
    materials.flax,
    Math.max(flaxes.length, 1),
  )
  flaxes.forEach(([x, z, scale], index) => {
    rotation.setFromEuler(euler.set(0, x * 0.3, 0))
    matrix.compose(
      new THREE.Vector3(x, groundY + 1.1 * scale, z),
      rotation,
      new THREE.Vector3(scale, scale, scale),
    )
    flaxBlades.setMatrixAt(index, matrix)
  })

  const tussockClumps = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.62, 0),
    materials.tussock,
    Math.max(tussocks.length, 1),
  )
  tussocks.forEach(([x, z, scale], index) => {
    rotation.identity()
    matrix.compose(
      new THREE.Vector3(x, groundY + 0.4 * scale, z),
      rotation,
      new THREE.Vector3(scale, scale * 0.7, scale),
    )
    tussockClumps.setMatrixAt(index, matrix)
  })

  for (const mesh of [
    poplarTrunks,
    poplarCrowns,
    cabbageTrunks,
    cabbageHeads,
    fernTrunks,
    fernFronds,
    flaxBlades,
    tussockClumps,
  ]) {
    mesh.instanceMatrix.needsUpdate = true
    group.add(mesh)
  }
  group.userData.isSwayGroup = true
  return group
}

/**
 * Scatters the shore ring and the protected zones with plants.
 *
 * Species are chosen by which island the cell is on — poplars and tussock for
 * the pastoral south, tree ferns and flax for the northern bush — so crossing
 * the strait is a visible change of country, not just a change of ground
 * colour.
 */
function collectPlantings(): PlantPlacement[] {
  const plants: PlantPlacement[] = []
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      const terrain = classifyCell(x, y)
      const fringe = isCoastalFringe(x, y)
      if (!fringe && terrain !== 'protected') continue
      const roll = hashUnit(x, y, 5)
      // Thinning the shore ring keeps the coast an edge rather than a wall.
      if (fringe && roll > 0.5) continue
      if (terrain === 'protected' && roll > 0.62) continue
      const north = y < 24
      const center = cellCenter(x, y)
      const jitterX = (hashUnit(x, y, 11) - 0.5) * 1.4
      const jitterZ = (hashUnit(x, y, 13) - 0.5) * 1.4
      const scale = 0.68 + hashUnit(x, y, 17) * 0.72
      const pick = hashUnit(x, y, 19)
      let kind: PlantKind
      if (north) kind = pick < 0.44 ? 'tree-fern' : pick < 0.76 ? 'flax' : 'cabbage-tree'
      else
        kind =
          pick < 0.32 ? 'poplar' : pick < 0.58 ? 'cabbage-tree' : pick < 0.82 ? 'tussock' : 'flax'
      plants.push([center.x + jitterX, center.z + jitterZ, scale, kind])
    }
  }
  return plants
}

/** Small rock islets in the open sea; New Zealand's coast is littered with them. */
function createOffshoreIslets(waterLevel: number): THREE.Group {
  const islets = new THREE.Group()
  islets.name = '近海礁岛'
  // Scattered along the whole length of the country, well clear of both
  // islands' widest bulges (see the profile tables in newZealandTerrain.ts) —
  // New Zealand's real coast is littered with these the entire way down.
  const spots: ReadonlyArray<readonly [number, number, number]> = [
    [-85, -160, 2.6],
    [90, -190, 2.1],
    [88, -60, 3],
    [-95, -20, 2.3],
    [78, 60, 1.6],
    [-88, 110, 1.9],
    [82, 180, 2.2],
    [-92, 200, 2.4],
    [70, 250, 1.8],
    [-80, -230, 2],
  ]
  for (const [x, z, radius] of spots) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 0), materials.rock)
    rock.position.set(x, waterLevel + radius * 0.35, z)
    rock.rotation.set(x * 0.1, z * 0.2, 0.12)
    rock.scale.y = 0.7
    const cap = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * 0.55, 0), materials.fern)
    cap.position.set(x, waterLevel + radius * 0.78, z)
    cap.scale.y = 0.6
    islets.add(rock, cap)
  }
  return islets
}

/** Entrance forecourt at the park gate, on the South Island. */
function createEntrancePlaza(groundY: number): THREE.Group {
  const entrance = register(new THREE.Group(), 'nz-park-entrance')
  entrance.name = '牧场入口广场'
  const anchor = cellCenter(47, 201)
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 0.24, 12), materials.plaza)
  plaza.position.set(anchor.x, groundY + 0.08, anchor.z + 1.5)
  entrance.add(plaza)
  // A farm gate rather than an arch — the park is a working station.
  for (const side of [-1, 1] as const) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.2, 0.7), materials.timber)
    post.position.set(anchor.x + side * 3.2, groundY + 2.1, anchor.z - 0.6)
    entrance.add(post)
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.8, 0.6), materials.timber)
  beam.position.set(anchor.x, groundY + 4.4, anchor.z - 0.6)
  const sign = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.1, 0.24), materials.paintedSteel)
  sign.position.set(anchor.x, groundY + 4.4, anchor.z - 0.9)
  entrance.add(beam, sign)
  return entrance
}

/** Gravel walking track from the park up toward the alps — the exploration route. */
function createAlpineTrail(groundY: number): THREE.Group {
  const trail = register(new THREE.Group(), 'alpine-discovery-trail')
  trail.name = '高山探索步道'
  const points: ReadonlyArray<readonly [number, number]> = [
    [3, 81],
    [-4, 92],
    [-10, 106],
    [-15, 121],
  ]
  for (let index = 0; index < points.length - 1; index += 1) {
    const [x1, z1] = points[index]!
    const [x2, z2] = points[index + 1]!
    const length = Math.hypot(x2 - x1, z2 - z1)
    const segment = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, length), materials.trail)
    segment.position.set((x1 + x2) / 2, groundY + 0.06, (z1 + z2) / 2)
    segment.rotation.y = Math.atan2(x2 - x1, z2 - z1)
    segment.userData.skipShadow = true
    trail.add(segment)
  }
  return trail
}

/** Lamps along the bridge approaches and the entrance walk. */
function createCoastalLighting(
  groundY: number,
  bridgeCenter: { readonly x: number; readonly z: number },
  entranceAnchor: { readonly x: number; readonly z: number },
): THREE.Group {
  const lighting = register(new THREE.Group(), 'nz-coastal-lighting')
  lighting.name = '海岸步道灯'
  const spots: ReadonlyArray<readonly [number, number]> = [
    [bridgeCenter.x - 5.4, bridgeCenter.z - 8.5],
    [bridgeCenter.x + 5.4, bridgeCenter.z - 8.5],
    [bridgeCenter.x - 5.4, bridgeCenter.z + 8.5],
    [bridgeCenter.x + 5.4, bridgeCenter.z + 8.5],
    [entranceAnchor.x - 4.5, entranceAnchor.z + 6],
    [entranceAnchor.x + 6.5, entranceAnchor.z + 6],
  ]
  for (const [x, z] of spots) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 3.6, 6), materials.lampPost)
    post.position.set(x, groundY + 1.8, z)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), materials.lampGlow)
    head.position.set(x, groundY + 3.8, z)
    head.userData.skipShadow = true
    lighting.add(post, head)
  }
  return lighting
}

/**
 * Stepped alpine foothills and plateau terraces stepping down from the Alps.
 * Gives vertical relief and layered contours to the vast South Island pasture.
 */
function createSouthIslandTerraces(groundY: number): THREE.Group {
  const group = register(new THREE.Group(), 'south-island-terraces')
  group.name = '南岛高山台地'

  // Terrace definition: [x, z, width, depth, heightOffset, rotY]
  const terraces: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    [-18, 95, 26, 36, 0.55, 0.06],
    [12, 130, 22, 34, 0.42, -0.05],
    [-8, 180, 24, 32, 0.48, 0.08],
    [4, 225, 20, 28, 0.36, -0.04],
  ]

  for (const [x, z, width, depth, height, rot] of terraces) {
    const terraceGroup = new THREE.Group()
    terraceGroup.position.set(x, 0, z)
    terraceGroup.rotation.y = rot

    // Base rock cliff
    const cliff = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), materials.terraceRock)
    cliff.position.y = groundY + height / 2 - 0.02
    terraceGroup.add(cliff)

    // Top grass cap with slight overhang
    const topCap = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.6, 0.16, depth + 0.6),
      materials.pasture,
    )
    topCap.position.y = groundY + height + 0.06
    topCap.receiveShadow = true
    terraceGroup.add(topCap)

    // Low-poly scree slope / rock boulders at terrace edges
    for (let i = 0; i < 4; i += 1) {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.6 + (i % 2) * 0.35, 0),
        materials.scree,
      )
      const side = (i % 2 === 0 ? 1 : -1) * (width / 2 + 0.3)
      rock.position.set(side, groundY + height * 0.4, (i - 1.5) * (depth / 3.5))
      rock.rotation.set(i * 0.4, i * 0.8, i * 0.2)
      terraceGroup.add(rock)
    }

    group.add(terraceGroup)
  }

  return group
}

/**
 * Cook Strait Lighthouse — a red-and-white banded beacon on a rocky reef,
 * acting as a visual stepping stone between North and South Islands.
 */
function createCookStraitLighthouse(waterLevel: number): { root: THREE.Group; beam: THREE.Group } {
  const root = register(new THREE.Group(), 'cook-strait-lighthouse')
  root.name = '库克海峡灯塔'
  const lx = 24
  const lz = -24
  root.position.set(lx, 0, lz)

  // Hexagonal volcanic islet reef
  const reef = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.8, 3.2, 8), materials.darkRock)
  reef.position.y = waterLevel + 1.2
  root.add(reef)

  // Wooden maintenance jetty
  const jetty = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.5, 7.5), materials.timber)
  jetty.position.set(3.8, waterLevel + 1.8, 2.5)
  jetty.rotation.y = -0.3
  root.add(jetty)

  // Keepers cottage (low-poly white stone cottage with slate roof)
  const cottage = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.8), materials.cityWall)
  cottage.position.set(-2.2, waterLevel + 3.8, -1.2)
  const cottageRoof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.4, 4), materials.cityRoof)
  cottageRoof.position.set(-2.2, waterLevel + 5.5, -1.2)
  cottageRoof.rotation.y = Math.PI / 4
  root.add(cottage, cottageRoof)

  // Lighthouse base foundation
  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.4, 1.8, 12), materials.rock)
  base.position.y = waterLevel + 3.6
  root.add(base)

  // 4-tier red & white banded conic tower
  const tiers: ReadonlyArray<
    readonly [rTop: number, rBot: number, height: number, mat: THREE.Material]
  > = [
    [2.3, 2.8, 3.2, materials.lighthouseWhite],
    [1.9, 2.3, 3.2, materials.lighthouseRed],
    [1.5, 1.9, 3.2, materials.lighthouseWhite],
    [1.2, 1.5, 2.6, materials.lighthouseRed],
  ]
  let currentY = waterLevel + 4.5
  for (const [rTop, rBot, height, mat] of tiers) {
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, height, 12), mat)
    tier.position.y = currentY + height / 2
    root.add(tier)
    currentY += height
  }

  // Gallery platform (black iron)
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.35, 12), materials.darkRock)
  gallery.position.y = currentY + 0.18
  const railing = new THREE.Mesh(
    new THREE.CylinderGeometry(1.95, 1.95, 0.6, 12, 1, true),
    materials.paintedSteel,
  )
  railing.position.y = currentY + 0.55
  root.add(gallery, railing)

  // Lantern room (glass & glowing core)
  const lanternGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 1.5, 10),
    materials.cityGlass,
  )
  lanternGlass.position.y = currentY + 1.1
  const lanternGlow = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 6), materials.lampGlow)
  lanternGlow.position.y = currentY + 1.1
  lanternGlow.userData.skipShadow = true
  root.add(lanternGlass, lanternGlow)

  // Dome roof & spire
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.25, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    materials.lighthouseRed,
  )
  dome.position.y = currentY + 1.85
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 2.2, 5), materials.cable)
  spire.position.y = currentY + 3.0
  root.add(dome, spire)

  // Rotating light beam
  const beamGroup = new THREE.Group()
  beamGroup.position.set(0, currentY + 1.1, 0)
  for (const side of [-1, 1] as const) {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(3.6, 26, 8), materials.lighthouseBeam)
    beam.rotation.z = side * (Math.PI / 2)
    beam.position.x = side * 13
    beam.userData.skipShadow = true
    beamGroup.add(beam)
  }
  root.add(beamGroup)

  return { root, beam: beamGroup }
}

/**
 * Braided glacial meltwater stream flowing from the Southern Alps down to the eastern coast.
 * Adds winding hydrological rhythm and distinct cobble banks across South Island.
 */
function createGlacialStream(groundY: number): THREE.Group {
  const stream = register(new THREE.Group(), 'glacial-meltwater-stream')
  stream.name = '冰川融水溪流'

  // Stream centerline points from Tekapo down toward Canterbury bight
  const streamWaypoints: ReadonlyArray<readonly [number, number, number]> = [
    [22, 162, 2.6],
    [28, 178, 2.8],
    [25, 196, 3.2],
    [34, 214, 3.0],
    [32, 232, 3.4],
    [38, 252, 3.6],
    [42, 272, 4.0],
  ]

  const cobbleCount = 64
  const cobbleGeo = new THREE.DodecahedronGeometry(0.35, 0)
  const cobbleMesh = new THREE.InstancedMesh(cobbleGeo, materials.streamCobble, cobbleCount)
  const darkCobbleMesh = new THREE.InstancedMesh(cobbleGeo, materials.streamCobbleDark, cobbleCount)
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const euler = new THREE.Euler()

  for (let i = 0; i < streamWaypoints.length - 1; i += 1) {
    const [x1, z1, w1] = streamWaypoints[i]!
    const [x2, z2, w2] = streamWaypoints[i + 1]!
    const midX = (x1 + x2) / 2
    const midZ = (z1 + z2) / 2
    const len = Math.hypot(x2 - x1, z2 - z1)
    const angle = Math.atan2(x2 - x1, z2 - z1)
    const avgW = (w1 + w2) / 2

    // Shallow sunken water channel
    const waterSegment = new THREE.Mesh(
      new THREE.BoxGeometry(avgW, 0.22, len + 0.4),
      materials.streamWater,
    )
    waterSegment.position.set(midX, groundY - 0.06, midZ)
    waterSegment.rotation.y = angle
    waterSegment.userData.skipShadow = true
    stream.add(waterSegment)

    // Sandy gravel bed under and around water
    const bedSegment = new THREE.Mesh(
      new THREE.BoxGeometry(avgW + 1.6, 0.26, len + 0.5),
      materials.beach,
    )
    bedSegment.position.set(midX, groundY - 0.14, midZ)
    bedSegment.rotation.y = angle
    bedSegment.userData.skipShadow = true
    stream.add(bedSegment)
  }

  // Populate river pebbles on banks
  for (let i = 0; i < cobbleCount; i += 1) {
    const segIdx = i % (streamWaypoints.length - 1)
    const [x1, z1, w1] = streamWaypoints[segIdx]!
    const [x2, z2] = streamWaypoints[segIdx + 1]!
    const t = hashUnit(i, 3, 7)
    const cx = x1 + (x2 - x1) * t
    const cz = z1 + (z2 - z1) * t
    const side = (hashUnit(i, 7, 11) > 0.5 ? 1 : -1) * (w1 * 0.5 + 0.4 + hashUnit(i, 13, 17) * 1.2)
    const normalX = -(z2 - z1) / Math.hypot(x2 - x1, z2 - z1)
    const normalZ = (x2 - x1) / Math.hypot(x2 - x1, z2 - z1)
    const px = cx + normalX * side
    const pz = cz + normalZ * side
    const scaleVal = 0.5 + hashUnit(i, 19, 23) * 0.9

    euler.set(hashUnit(i, 2, 5) * 3, hashUnit(i, 4, 9) * 3, hashUnit(i, 6, 11) * 3)
    rotation.setFromEuler(euler)
    matrix.compose(
      new THREE.Vector3(px, groundY + 0.12 * scaleVal, pz),
      rotation,
      new THREE.Vector3(scaleVal, scaleVal * 0.65, scaleVal),
    )
    if (i % 2 === 0) cobbleMesh.setMatrixAt(i, matrix)
    else darkCobbleMesh.setMatrixAt(i, matrix)
  }
  cobbleMesh.instanceMatrix.needsUpdate = true
  darkCobbleMesh.instanceMatrix.needsUpdate = true
  stream.add(cobbleMesh, darkCobbleMesh)

  // Low-poly rustic timber footbridges crossing the stream
  const bridgeSpots: ReadonlyArray<readonly [number, number, number]> = [
    [26, 187, 0.25],
    [33, 223, -0.3],
  ]
  for (const [bx, bz, rot] of bridgeSpots) {
    const bridge = new THREE.Group()
    bridge.position.set(bx, groundY + 0.12, bz)
    bridge.rotation.y = rot
    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.22, 1.8), materials.timber)
    bridge.add(deck)
    for (const side of [-1, 1] as const) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.45, 0.15), materials.timber)
      rail.position.set(0, 0.45, side * 0.8)
      bridge.add(rail)
    }
    stream.add(bridge)
  }

  return stream
}

/**
 * Pastoral drystone walls and colourful wildflower patches framing paddocks.
 */
function createPastureDrystoneWalls(groundY: number): THREE.Group {
  const group = register(new THREE.Group(), 'pasture-drystone-walls')
  group.name = '牧场干砌石墙与草甸'

  // Drystone wall segments: [x, z, length, rotY]
  const wallDefs: ReadonlyArray<readonly [number, number, number, number]> = [
    [-6, 88, 6.5, 0.08],
    [-6, 96, 6.0, 1.54],
    [14, 82, 7.2, 0.12],
    [28, 88, 6.5, -0.06],
    [8, 115, 8.0, 0.02],
    [18, 126, 7.4, 1.48],
    [32, 132, 6.8, -0.12],
    [6, 150, 7.5, 0.04],
    [22, 162, 8.0, 0.1],
    [36, 158, 6.2, 1.52],
  ]

  for (const [x, z, len, rot] of wallDefs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 0.82, 0.42), materials.drystone)
    wall.position.set(x, groundY + 0.41, z)
    wall.rotation.y = rot
    group.add(wall)
  }

  // Wildflower instanced patches: 3 species (white clover, yellow gorse, purple gentian)
  const patchCount = 36
  const flowerGeo = new THREE.IcosahedronGeometry(0.35, 0)
  const whiteFlowers = new THREE.InstancedMesh(flowerGeo, materials.wildflowerWhite, patchCount)
  const yellowFlowers = new THREE.InstancedMesh(flowerGeo, materials.wildflowerYellow, patchCount)
  const purpleFlowers = new THREE.InstancedMesh(flowerGeo, materials.wildflowerPurple, patchCount)
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()

  for (let i = 0; i < patchCount; i += 1) {
    const wx = -10 + hashUnit(i, 11, 2) * 48
    const wz = 80 + hashUnit(i, 13, 5) * 120
    const scaleVal = 0.6 + hashUnit(i, 17, 7) * 0.7
    rotation.identity()
    matrix.compose(
      new THREE.Vector3(wx, groundY + 0.18 * scaleVal, wz),
      rotation,
      new THREE.Vector3(scaleVal, scaleVal * 0.5, scaleVal),
    )
    whiteFlowers.setMatrixAt(i, matrix)

    const yx = -10 + hashUnit(i, 19, 3) * 48
    const yz = 80 + hashUnit(i, 23, 6) * 120
    matrix.compose(
      new THREE.Vector3(yx, groundY + 0.18 * scaleVal, yz),
      rotation,
      new THREE.Vector3(scaleVal, scaleVal * 0.5, scaleVal),
    )
    yellowFlowers.setMatrixAt(i, matrix)

    const px = -10 + hashUnit(i, 29, 4) * 48
    const pz = 80 + hashUnit(i, 31, 8) * 120
    matrix.compose(
      new THREE.Vector3(px, groundY + 0.18 * scaleVal, pz),
      rotation,
      new THREE.Vector3(scaleVal, scaleVal * 0.5, scaleVal),
    )
    purpleFlowers.setMatrixAt(i, matrix)
  }

  whiteFlowers.instanceMatrix.needsUpdate = true
  yellowFlowers.instanceMatrix.needsUpdate = true
  purpleFlowers.instanceMatrix.needsUpdate = true
  group.add(whiteFlowers, yellowFlowers, purpleFlowers)

  return group
}

interface BirdInstance {
  root: THREE.Group
  leftWing: THREE.Mesh
  rightWing: THREE.Mesh
  centerX: number
  centerZ: number
  baseY: number
  radiusX: number
  radiusZ: number
  speed: number
  phase: number
}

/**
 * Coastal seabirds and soaring alpine albatrosses providing high-altitude motion and scale reference.
 */
function createSeabirdsFlock(): { root: THREE.Group; update: (elapsed: number) => void } {
  const root = register(new THREE.Group(), 'coastal-seabirds-flock')
  root.name = '海峡飞鸟群'

  const birds: BirdInstance[] = []

  // Bird configurations: 2 flocks (Cook Strait & Southern Alps)
  const configs: ReadonlyArray<{
    count: number
    cx: number
    cz: number
    alt: number
    rx: number
    rz: number
    speed: number
  }> = [
    // Cook Strait maritime flock
    { count: 5, cx: 4, cz: -24, alt: 32, rx: 28, rz: 20, speed: 0.35 },
    // Southern Alps soaring flock
    { count: 4, cx: -15, cz: 120, alt: 38, rx: 32, rz: 26, speed: 0.28 },
  ]

  for (const cfg of configs) {
    for (let i = 0; i < cfg.count; i += 1) {
      const bird = new THREE.Group()
      bird.userData.skipShadow = true

      // Body
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.2, 5), materials.seabirdWhite)
      body.rotation.x = Math.PI / 2
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 5, 4), materials.seabirdWhite)
      head.position.set(0, 0.05, 0.65)
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.35, 4), materials.seabirdBeak)
      beak.rotation.x = Math.PI / 2
      beak.position.set(0, 0.02, 0.95)
      bird.add(body, head, beak)

      // Wings
      const leftWing = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.03, 0.35),
        materials.seabirdWhite,
      )
      leftWing.position.set(-0.75, 0.05, 0.1)
      const leftTip = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.035, 0.3),
        materials.seabirdWingTip,
      )
      leftTip.position.set(-1.25, 0.05, 0.1)

      const rightWing = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.03, 0.35),
        materials.seabirdWhite,
      )
      rightWing.position.set(0.75, 0.05, 0.1)
      const rightTip = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.035, 0.3),
        materials.seabirdWingTip,
      )
      rightTip.position.set(1.25, 0.05, 0.1)

      bird.add(leftWing, leftTip, rightWing, rightTip)
      root.add(bird)

      birds.push({
        root: bird,
        leftWing,
        rightWing,
        centerX: cfg.cx,
        centerZ: cfg.cz,
        baseY: cfg.alt,
        radiusX: cfg.rx + (i - cfg.count / 2) * 3,
        radiusZ: cfg.rz + (i - cfg.count / 2) * 2.5,
        speed: cfg.speed + (i % 3) * 0.04,
        phase: (i / cfg.count) * Math.PI * 2,
      })
    }
  }

  return {
    root,
    update(elapsed: number) {
      for (const b of birds) {
        const t = elapsed * b.speed + b.phase
        const x = b.centerX + Math.cos(t) * b.radiusX
        const z = b.centerZ + Math.sin(t) * b.radiusZ
        const dx = -Math.sin(t) * b.radiusX
        const dz = Math.cos(t) * b.radiusZ
        const y = b.baseY + Math.sin(t * 2.5) * 1.2

        b.root.position.set(x, y, z)
        b.root.rotation.y = Math.atan2(dx, dz)
        b.root.rotation.z = Math.sin(t * 2.5) * 0.15

        // Flapping / soaring wing animation
        const flap = Math.sin(elapsed * 4.5 + b.phase * 2) * 0.22
        b.leftWing.rotation.z = flap
        b.rightWing.rotation.z = -flap
      }
    },
  }
}

/**
 * Canopy valley mist, alpine banner clouds, and dynamic shoreline foam waves.
 */
function createAtmosphereClouds(groundY: number): {
  root: THREE.Group
  update: (elapsed: number) => void
} {
  const root = register(new THREE.Group(), 'canopy-valley-mist')
  root.name = '雨林流岚与雪峰旗云'

  // 1. Mount Cook Banner Clouds (trailing lenticular clouds off the high peak)
  const bannerClouds: THREE.Mesh[] = []
  const bannerSpots: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-18, 122, groundY + 26, 14, 5],
    [-22, 126, groundY + 27.5, 18, 6.5],
    [-27, 131, groundY + 29, 12, 4.5],
  ]
  for (const [bx, bz, by, sx, sz] of bannerSpots) {
    const cloud = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), materials.bannerCloud)
    cloud.scale.set(sx, 1.8, sz)
    cloud.position.set(bx, by, bz)
    cloud.userData.skipShadow = true
    cloud.userData.baseX = bx
    cloud.userData.phase = bx * 0.3
    bannerClouds.push(cloud)
    root.add(cloud)
  }

  // 2. North Island Rainforest Valley Mist
  const mistVolumes: THREE.Mesh[] = []
  const mistSpots: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-10, -170, groundY + 5.5, 32, 22],
    [14, -135, groundY + 5.0, 28, 20],
    [-22, -100, groundY + 6.0, 34, 24],
    [10, -65, groundY + 5.2, 30, 22],
  ]
  for (const [mx, mz, my, sx, sz] of mistSpots) {
    const mist = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8), materials.valleyMist)
    mist.scale.set(sx, 2.5, sz)
    mist.position.set(mx, my, mz)
    mist.userData.skipShadow = true
    mist.userData.baseZ = mz
    mist.userData.phase = mx * 0.2
    mistVolumes.push(mist)
    root.add(mist)
  }

  // 3. Dynamic Shoreline Foam Ripples
  const foamRipples: THREE.Mesh[] = []
  const foamSpots: ReadonlyArray<readonly [number, number, number]> = [
    [-3, -32, 6.5],
    [-3, -16, 6.5],
    [24, -24, 7.5],
    [-28, 60, 6.0],
    [38, 140, 6.5],
    [28, 260, 5.5],
  ]
  for (const [fx, fz, r] of foamSpots) {
    const foam = new THREE.Mesh(new THREE.RingGeometry(r - 0.8, r, 16), materials.foamWave)
    foam.rotation.x = -Math.PI / 2
    foam.position.set(fx, groundY - 0.52, fz)
    foam.userData.skipShadow = true
    foam.userData.phase = fx * 0.4 + fz * 0.2
    foamRipples.push(foam)
    root.add(foam)
  }

  return {
    root,
    update(elapsed: number) {
      // Banner cloud soft breathing
      for (const bc of bannerClouds) {
        const drift = Math.sin(elapsed * 0.35 + (bc.userData.phase as number)) * 0.8
        bc.position.x = (bc.userData.baseX as number) + drift
      }
      // Rainforest mist gentle drift
      for (const m of mistVolumes) {
        const driftZ = Math.sin(elapsed * 0.25 + (m.userData.phase as number)) * 3.5
        m.position.z = (m.userData.baseZ as number) + driftZ
      }
      // Shoreline foam wave expansion
      for (const f of foamRipples) {
        const wave = Math.sin(elapsed * 1.2 + (f.userData.phase as number))
        const pulse = 0.95 + wave * 0.15
        f.scale.set(pulse, pulse, 1)
        materials.foamWave.opacity = 0.45 + wave * 0.2
      }
    },
  }
}

export function createNewZealandWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'New Zealand Theme World'
  const groundY = definition.environment.groundSurfaceY
  const waterLevel = definition.environment.waterLevel

  // Open ocean running well past the map on every side: a sea that stops at the
  // map edge reads as a swimming pool, one that runs to the fog reads as the
  // Tasman.
  const ocean = register(new THREE.Group(), 'cook-strait')
  ocean.name = '库克海峡与外海'
  const mapHalfWidth = (MAP_WIDTH * CELL_SIZE) / 2
  const mapHalfDepth = (MAP_HEIGHT * CELL_SIZE) / 2
  const seaMargin = 200
  const seaHalfExtent = Math.max(mapHalfWidth, mapHalfDepth, definition.camera.boundary) + seaMargin
  const openSea = new THREE.Mesh(
    new THREE.BoxGeometry(seaHalfExtent * 2, 0.6, seaHalfExtent * 2),
    materials.ocean,
  )
  openSea.position.set(0, waterLevel, 0)
  openSea.userData.skipShadow = true
  openSea.receiveShadow = true
  ocean.add(openSea)

  const southIsland = register(
    createIslandShelf(SOUTH_ISLAND_SPANS, groundY, waterLevel, materials.pasture),
    'south-island-pasture',
  )
  southIsland.name = '南岛牧场草甸'
  const northIsland = register(
    createIslandShelf(NORTH_ISLAND_SPANS, groundY, waterLevel, materials.fernFloor),
    'north-island-fern-forest',
  )
  northIsland.name = '北岛银蕨森林'

  // The corridor cells are land on the grid but sea to the eye; a slab under
  // the deck keeps roads laid across the bridge from floating over open water.
  const bridgeCenter = rectCenter(BRIDGE_CORRIDOR)
  const bridgeCorridorFill = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.4, 24), materials.deck)
  bridgeCorridorFill.position.set(bridgeCenter.x, groundY - 0.7, bridgeCenter.z)

  // Aoraki and Southern Alps
  const aorakiCenter = rectCenter(AORAKI_RANGE)
  const alps = createSouthernAlps(groundY, aorakiCenter)
  const aoraki = createAoraki(groundY)
  aoraki.position.set(aorakiCenter.x - 2, 0, aorakiCenter.z)
  register(aoraki, 'aoraki-mount-cook')

  const terraces = createSouthIslandTerraces(groundY)
  const lighthouse = createCookStraitLighthouse(waterLevel)
  const stream = createGlacialStream(groundY)
  const drystoneWalls = createPastureDrystoneWalls(groundY)
  const seabirds = createSeabirdsFlock()
  const atmosphere = createAtmosphereClouds(groundY)

  const lake = createLakeTekapo(groundY)
  const fiord = createMilfordFiord(groundY)
  const rotorua = createRotoruaPools(groundY)

  const grottoCenter = rectCenter(GLOWWORM_GROTTO)
  const grotto = createGlowwormGrotto(groundY)
  grotto.root.position.set(grottoCenter.x, 0, grottoCenter.z)
  register(grotto.root, 'waitomo-glowworm-grotto')

  const skylineBandZ = -297
  const skyline = createAucklandSkyline(groundY, skylineBandZ)
  const skyTower = createSkyTower(groundY)
  skyTower.position.set(0, 0, skylineBandZ + 3)
  register(skyTower, 'auckland-sky-tower')

  const bridge = createCookStraitBridge(groundY, waterLevel, bridgeCenter)
  const ferry = createFerry(waterLevel, bridgeCenter.z, 150)
  const plants = createPlantField(collectPlantings(), groundY)
  const islets = createOffshoreIslets(waterLevel)
  const entranceAnchor = cellCenter(47, 201)
  const entrance = createEntrancePlaza(groundY)
  const trail = createAlpineTrail(groundY)
  const lighting = createCoastalLighting(groundY, bridgeCenter, entranceAnchor)

  root.add(
    ocean,
    southIsland,
    northIsland,
    bridgeCorridorFill,
    islets,
    alps,
    aoraki,
    terraces,
    lighthouse.root,
    stream,
    drystoneWalls,
    lake,
    fiord,
    rotorua.root,
    grotto.root,
    skyline,
    skyTower,
    bridge,
    ferry.root,
    plants,
    entrance,
    trail,
    lighting,
    seabirds.root,
    atmosphere.root,
  )
  enableShadows(root)

  const seasonalMaterials: readonly THREE.MeshStandardMaterial[] = [
    materials.pasture,
    materials.fernFloor,
    materials.poplar,
    materials.fern,
    materials.silverFern,
    materials.tussock,
    materials.wildflowerWhite,
    materials.wildflowerYellow,
    materials.wildflowerPurple,
  ]

  return {
    root,
    seasonalMaterials,
    update(elapsedGameSeconds) {
      const swell = Math.sin(elapsedGameSeconds * 0.45) * 0.05
      materials.ocean.opacity = 0.9 + swell
      materials.shallows.opacity = 0.76 + swell
      materials.glacierLake.opacity = 0.88 - swell
      materials.fiordWater.opacity = 0.92 + swell * 0.5
      materials.streamWater.opacity = 0.85 + swell * 0.5

      // Lighthouse revolving beam
      lighthouse.beam.rotation.y = elapsedGameSeconds * 0.85
      materials.lighthouseBeam.opacity = 0.38 + Math.sin(elapsedGameSeconds * 1.5) * 0.08

      // Seabirds flight animation
      seabirds.update(elapsedGameSeconds)

      // Atmosphere clouds and foam waves animation
      atmosphere.update(elapsedGameSeconds)

      // Ferry transit animation
      const span = ferry.span
      const travel = THREE.MathUtils.euclideanModulo(elapsedGameSeconds * ferry.speed, span * 2)
      const outbound = travel < span
      ferry.root.position.x = outbound ? travel - span / 2 : span * 1.5 - travel
      ferry.root.position.z = ferry.z
      ferry.root.rotation.y = outbound ? 0 : Math.PI
      ferry.root.position.y = ferry.baseY + Math.sin(elapsedGameSeconds * 1.1) * 0.06

      // Rotorua steam plumes
      for (const plume of rotorua.steam) {
        const phase = elapsedGameSeconds * 0.5 + (plume.userData.phase as number)
        const rise = THREE.MathUtils.euclideanModulo(phase, 4) / 4
        plume.position.y = (plume.userData.baseY as number) + rise * 3.4
        const puff = 0.6 + rise * 1.1
        plume.scale.setScalar(puff)
      }
      materials.steam.opacity = 0.34 + Math.sin(elapsedGameSeconds * 0.8) * 0.08

      // Waitomo glowworm colony breathing
      materials.glowworm.emissiveIntensity = 1.05 + Math.sin(elapsedGameSeconds * 0.7) * 0.35
      grotto.glow.scale.setScalar(1 + Math.sin(elapsedGameSeconds * 0.7) * 0.06)
    },
    dispose() {
      root.removeFromParent()
      root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose()
          if (!Object.values(materials).includes(child.material as never)) {
            const childMaterials = Array.isArray(child.material) ? child.material : [child.material]
            childMaterials.forEach((material) => material.dispose())
          }
        }
      })
      Object.values(materials).forEach((material) => material.dispose())
    },
  }
}
