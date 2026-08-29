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
 * The hedgerows live in the texture rather than in geometry on purpose: every
 * green cell of this island is buildable, so a hedge modelled as meshes would
 * be standing exactly where the player wants to drop a roller coaster. Painted
 * into the ground it reads as farmland from the game camera and costs nothing
 * to build over.
 */
function createPastureTexture(): THREE.MeshStandardMaterial {
  const size = 256
  const g = createCanvas(size, size)
  if (!g) return new THREE.MeshStandardMaterial({ color: 0x7fb069, roughness: 0.95 })
  g.fillStyle = '#7fb069'
  g.fillRect(0, 0, size, size)
  // Broad tonal drifts stop the green reading as a billiard cloth. Kept
  // subtle and varied in size on purpose: at the scale New Zealand's islands
  // ended up at, this texture repeats dozens of times across a single
  // camera view, and a bold, regularly-spaced ellipse reads as an obvious
  // polka-dot lattice once several tiles are visible at once — a problem the
  // four smaller, tighter-cropped cities never had room to expose.
  for (let index = 0; index < 11; index += 1) {
    g.fillStyle = index % 2 === 0 ? 'rgba(146, 190, 122, 0.22)' : 'rgba(104, 156, 88, 0.2)'
    g.beginPath()
    const rx = 30 + ((index * 37) % 40)
    const ry = 18 + ((index * 23) % 26)
    g.ellipse((index * 71) % size, (index * 113) % size, rx, ry, index * 0.9, 0, Math.PI * 2)
    g.fill()
  }
  // Paddock hedgerows, offset per band so the field is not a perfect lattice.
  // These were nearly invisible at the game's camera distance on the first
  // pass — a thin 55%-alpha line over a busy green averages out to nothing
  // once the texture is minified. A dark hedge with a sunlit edge beside it
  // survives the downscale, which is what makes the island read as farmland
  // rather than as a lawn.
  for (let index = 0; index <= 4; index += 1) {
    const offset = (index % 2) * 18
    for (const [color, width, shift] of [
      ['rgba(58, 92, 48, 0.85)', 6, 0],
      ['rgba(154, 198, 128, 0.5)', 2, 4],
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
  g.fillStyle = 'rgba(62, 100, 54, 0.22)'
  for (let index = 0; index < 160; index += 1) {
    g.fillRect((index * 53) % size, (index * 97) % size, 3, 2)
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  // `ExtrudeGeometry` emits UVs in world units, not normalised 0..1, so repeat
  // here is "tiles per world unit" — the reciprocal of a paddock block's size.
  // The usual small integers tiled this hundreds of times per cell and averaged
  // the whole island to flat green. Sized well above a single paddock (~70
  // units) so a wide, zoomed-out view of the island shows only a few repeats
  // rather than a visible grid of them.
  tex.repeat.set(1 / 70, 1 / 70)
  tex.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })
}

/** North Island bush floor: darker, mottled, wetter than the pasture. */
function createFernFloorTexture(): THREE.MeshStandardMaterial {
  const size = 256
  const g = createCanvas(size, size)
  if (!g) return new THREE.MeshStandardMaterial({ color: 0x4e7d4c, roughness: 0.96 })
  g.fillStyle = '#4e7d4c'
  g.fillRect(0, 0, size, size)
  // Kept subtle for the same reason as the pasture's tonal drifts — see the
  // note in `createPastureTexture`.
  for (let index = 0; index < 26; index += 1) {
    g.fillStyle = index % 3 === 0 ? 'rgba(96, 142, 88, 0.28)' : 'rgba(52, 92, 60, 0.24)'
    g.beginPath()
    const radius = 16 + ((index * 19) % 20)
    g.ellipse(
      (index * 61) % size,
      (index * 89) % size,
      radius,
      radius * 0.7,
      index * 0.5,
      0,
      Math.PI * 2,
    )
    g.fill()
  }
  g.strokeStyle = 'rgba(38, 70, 46, 0.4)'
  g.lineWidth = 2
  for (let index = 0; index < 34; index += 1) {
    const x = (index * 71) % size
    const y = (index * 43) % size
    g.beginPath()
    g.arc(x, y, 9 + (index % 4) * 3, index, index + 2.4)
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  // World-unit UVs; see the note in `createPastureTexture`.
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
  // World-unit UVs; see the note in `createPastureTexture`.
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

export function createNewZealandWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'New Zealand Theme World'
  const groundY = definition.environment.groundSurfaceY
  const waterLevel = definition.environment.waterLevel

  // Open ocean running well past the map on every side: a sea that stops at the
  // map edge reads as a swimming pool, one that runs to the fog reads as the
  // Tasman.
  //
  // Sized off the map's own footprint and the camera's pan boundary rather
  // than a literal — a fixed number here is exactly how this drifted out of
  // sync the last time the map's length grew: `MAP_HEIGHT` and
  // `camera.boundary` both moved on, and this plate silently didn't, leaving
  // a stretch of both islands' far ends sitting past the water's edge with
  // nothing behind the coast but the raw scene background colour. Deriving it
  // keeps the plate honest the next time either number changes.
  const ocean = register(new THREE.Group(), 'cook-strait')
  ocean.name = '库克海峡与外海'
  const mapHalfWidth = (MAP_WIDTH * CELL_SIZE) / 2
  const mapHalfDepth = (MAP_HEIGHT * CELL_SIZE) / 2
  const seaMargin = 200
  const seaHalfExtent =
    Math.max(mapHalfWidth, mapHalfDepth, definition.camera.boundary) + seaMargin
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

  // `AORAKI_RANGE` is the actual protected zone the grid carves out; deriving
  // the mountain's world position from it (rather than a second, independent
  // hand-picked rect) is what keeps the peak sitting on its own no-build zone
  // instead of drifting off it the next time the map's dimensions change.
  const aorakiCenter = rectCenter(AORAKI_RANGE)
  const alps = createSouthernAlps(groundY, aorakiCenter)
  const aoraki = createAoraki(groundY)
  aoraki.position.set(aorakiCenter.x - 2, 0, aorakiCenter.z)
  register(aoraki, 'aoraki-mount-cook')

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
  // Wide enough to cross the full width of the (now much wider) map, so the
  // ferry's back-and-forth run reads as working the whole visible strait.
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
  )
  enableShadows(root)

  const seasonalMaterials: readonly THREE.MeshStandardMaterial[] = [
    materials.pasture,
    materials.fernFloor,
    materials.poplar,
    materials.fern,
    materials.silverFern,
    materials.tussock,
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

      // The ferry runs the strait on a loop, turning to face its heading at
      // each end rather than sliding backwards.
      const span = ferry.span
      const travel = THREE.MathUtils.euclideanModulo(elapsedGameSeconds * ferry.speed, span * 2)
      const outbound = travel < span
      ferry.root.position.x = outbound ? travel - span / 2 : span * 1.5 - travel
      ferry.root.position.z = ferry.z
      ferry.root.rotation.y = outbound ? 0 : Math.PI
      ferry.root.position.y = ferry.baseY + Math.sin(elapsedGameSeconds * 1.1) * 0.06

      for (const plume of rotorua.steam) {
        const phase = elapsedGameSeconds * 0.5 + (plume.userData.phase as number)
        const rise = THREE.MathUtils.euclideanModulo(phase, 4) / 4
        plume.position.y = (plume.userData.baseY as number) + rise * 3.4
        const puff = 0.6 + rise * 1.1
        plume.scale.setScalar(puff)
      }
      materials.steam.opacity = 0.34 + Math.sin(elapsedGameSeconds * 0.8) * 0.08

      // Waitomo's colony breathes rather than blinks; a hard flicker would read
      // as a broken light instead of a living cave.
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
