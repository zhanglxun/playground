import * as THREE from 'three'

import {
  AUCKLAND_HARBOUR,
  BRIDGE_CORRIDOR,
  CELL_SIZE,
  GLOWWORM_GROTTO,
  HILL_FIELDS,
  MAP_HEIGHT,
  MAP_WIDTH,
  MILFORD_FIORD,
  NORTH_ISLAND_SPANS,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  ROTORUA_POOLS,
  SOUTH_ISLAND_SPANS,
  STRAIT_ROWS,
  cellCenter,
  classifyCell,
  expandSpans,
  hillHeightAt,
  isCoastalFringe,
  isHillCountry,
  isNorthIslandLand,
  isSouthIslandLand,
  islandOutline,
  rectCenter,
  type RowSpan,
} from './newZealandTerrain'
import { LAKES, buildLakeOutline, lakeOutline, type LakeOutline } from './newZealandLakes'
import { AORAKI_SUMMIT, rangeHeightAt } from './newZealandRange'
import { createRangeMesh } from './newZealandRangeMesh'
import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { createLighthouseBeam } from '../shared/lighthouseBeam'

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
 * Everything here is a soft blob. An earlier pass baked field boundaries into
 * this canvas as straight strokes, which at `repeat 1/56` came back out as a
 * dark green line every fourteen world units — the whole island read as if it
 * had been ruled into squares. Boundaries are three-dimensional now (see
 * `createPastureDrystoneWalls`); the texture's only job is to keep large flat
 * areas from looking like painted card, so it carries nothing with an edge.
 */
function createPastureTexture(): THREE.MeshStandardMaterial {
  const size = 512
  const g = createCanvas(size, size)
  if (!g)
    return new THREE.MeshStandardMaterial({ color: 0x86bd6d, roughness: 0.94, flatShading: true })
  g.fillStyle = '#86bd6d'
  g.fillRect(0, 0, size, size)

  // Broad sunlit and shaded drifts. Wrapped copies at ±size keep the blobs that
  // straddle an edge continuous across the tile seam.
  const drift = (x: number, y: number, rx: number, ry: number, rot: number, fill: string) => {
    g.fillStyle = fill
    for (const offsetX of [-size, 0, size]) {
      for (const offsetY of [-size, 0, size]) {
        g.beginPath()
        g.ellipse(x + offsetX, y + offsetY, rx, ry, rot, 0, Math.PI * 2)
        g.fill()
      }
    }
  }
  for (let index = 0; index < 26; index += 1) {
    const tone =
      index % 4 === 0
        ? 'rgba(214, 196, 122, 0.16)'
        : index % 4 === 1
          ? 'rgba(160, 208, 132, 0.18)'
          : index % 4 === 2
            ? 'rgba(104, 164, 86, 0.16)'
            : 'rgba(198, 216, 150, 0.12)'
    drift(
      (index * 137) % size,
      (index * 211) % size,
      46 + ((index * 31) % 62),
      30 + ((index * 47) % 48),
      index * 0.79,
      tone,
    )
  }

  // Fine clover and buttercup speckle, the only high-frequency detail.
  for (let index = 0; index < 520; index += 1) {
    g.fillStyle =
      index % 4 === 0
        ? 'rgba(255, 255, 246, 0.3)'
        : index % 4 === 1
          ? 'rgba(250, 219, 92, 0.26)'
          : 'rgba(72, 118, 62, 0.2)'
    g.fillRect((index * 71) % size, (index * 149) % size, 3, 2)
  }

  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1 / 56, 1 / 56)
  tex.anisotropy = 8
  // Flat shading is what turns the rolling downs into readable low-poly facets;
  // the flat island plate is coplanar, so it costs that nothing.
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.94, flatShading: true })
}

/**
 * North Island bush floor.
 *
 * Lifted well off the near-black green the first pass used: under this theme's
 * fog and at the distance the whole island is usually viewed from, `#395f42`
 * collapsed into an unreadable dark mass. Same rule as the pasture — no strokes,
 * no arcs, nothing that survives tiling as a visible pattern.
 */
function createFernFloorTexture(): THREE.MeshStandardMaterial {
  const size = 512
  const g = createCanvas(size, size)
  if (!g)
    return new THREE.MeshStandardMaterial({ color: 0x4f8b57, roughness: 0.96, flatShading: true })
  g.fillStyle = '#4f8b57'
  g.fillRect(0, 0, size, size)

  const blob = (x: number, y: number, rx: number, ry: number, rot: number, fill: string) => {
    g.fillStyle = fill
    for (const offsetX of [-size, 0, size]) {
      for (const offsetY of [-size, 0, size]) {
        g.beginPath()
        g.ellipse(x + offsetX, y + offsetY, rx, ry, rot, 0, Math.PI * 2)
        g.fill()
      }
    }
  }
  // Canopy shadow and moss, in that order — the darks go down first so the
  // mossy lights read as sun reaching the forest floor through a gap.
  for (let index = 0; index < 30; index += 1) {
    blob(
      (index * 113) % size,
      (index * 179) % size,
      40 + ((index * 29) % 54),
      28 + ((index * 41) % 42),
      index * 0.61,
      index % 2 === 0 ? 'rgba(56, 100, 68, 0.24)' : 'rgba(70, 116, 78, 0.2)',
    )
  }
  for (let index = 0; index < 22; index += 1) {
    blob(
      (index * 197) % size,
      (index * 89) % size,
      26 + ((index * 37) % 38),
      20 + ((index * 23) % 30),
      index * 0.43,
      index % 2 === 0 ? 'rgba(126, 176, 122, 0.18)' : 'rgba(96, 152, 106, 0.16)',
    )
  }

  // Glow-worm country: a faint cool speckle, kept low enough to read as damp
  // moss rather than as a starfield.
  for (let index = 0; index < 340; index += 1) {
    g.fillStyle = index % 2 === 0 ? 'rgba(158, 235, 205, 0.16)' : 'rgba(104, 176, 140, 0.14)'
    g.fillRect((index * 97) % size, (index * 61) % size, 2, 2)
  }

  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1 / 52, 1 / 52)
  tex.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, flatShading: true })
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
  silverFern: new THREE.MeshStandardMaterial({ color: 0x7ba173, roughness: 0.88 }),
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
  // Weathered schist, not slate. At 0x6e685f the walls came out as near-black
  // bars lying on bright pasture and read as fallen logs, not field boundaries.
  drystone: new THREE.MeshStandardMaterial({ color: 0xa79f90, roughness: 0.95 }),
  wildflowerWhite: new THREE.MeshStandardMaterial({ color: 0xfaf9f5, roughness: 0.9 }),
  wildflowerYellow: new THREE.MeshStandardMaterial({ color: 0xfad02c, roughness: 0.88 }),
  wildflowerPurple: new THREE.MeshStandardMaterial({ color: 0xa892c6, roughness: 0.9 }),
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
    opacity: 0.34,
    depthWrite: false,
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
  // Both cloud materials skip depth writes: overlapping puffs are the whole
  // technique, and with depth writes on they carve visible arcs out of each
  // other instead of merging.
  valleyMist: new THREE.MeshStandardMaterial({
    color: 0xeef7f8,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    roughness: 1.0,
  }),
  bannerCloud: new THREE.MeshStandardMaterial({
    color: 0xfbfdfe,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    roughness: 0.9,
  }),
}

/**
 * Downs get their own copies of the two ground materials, differing only in
 * `vertexColors`.
 *
 * The relief needed a second cue. Under this theme's very strong hemisphere
 * light, an eight-unit hill seen from the game's fixed high isometric camera
 * produced almost no shading difference between crest and hollow — the hills
 * were unmistakable from a low angle and nearly invisible from the one angle
 * the player actually has. Tinting each facet by its own height and slope makes
 * the shape legible from directly above, where lighting alone cannot.
 *
 * They share the parent's texture object, so the grass tiles across the join
 * between hill and plain with no visible seam.
 */
const FACET_LIGHT = new THREE.Vector3(-0.45, 0.72, 0.53).normalize()

function withVertexColors(source: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const material = source.clone()
  material.vertexColors = true
  material.needsUpdate = true
  return material
}

const downsMaterials = {
  pasture: withVertexColors(materials.pasture),
  fernFloor: withVertexColors(materials.fernFloor),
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

/**
 * The meltwater system's centrelines, as `[x, z, width]` control points.
 *
 * At module scope because the scatter needs them too: planting and wildflowers
 * are seeded from cell noise that knows nothing about the river, so without a
 * shared definition the first pass grew conifers out of the middle of it.
 *
 * The feeder leaves the range's south-eastern foot — under the Alps' scree
 * fans, which is where an outwash river actually emerges — and runs into
 * Tekapo's western shore; the outflow braids east to the Canterbury bight,
 * routed east of the southern hill field so the downs never bury it. Widths are
 * generous for a stream, and deliberately so: on an island 300 cells long, a
 * channel modelled at a realistic three metres across covers about four pixels
 * when the camera frames the whole South Island.
 */
const STREAM_RUNS: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  // Pukaki's outflow down to Tekapo's western tip.
  [
    [19, 146, 3.0],
    [18.5, 150, 3.4],
    [19, 154, 3.8],
  ],
  // Tekapo's outflow braiding east to the Canterbury bight.
  [
    [61, 160, 4.6],
    [65, 162, 5.4],
    [69, 164, 6.4],
    [73, 166, 7.4],
  ],
]

/** Within the river corridor, gravel banks included — nothing scattered stands here. */
function isNearStream(worldX: number, worldZ: number): boolean {
  for (const run of STREAM_RUNS) {
    for (let index = 0; index < run.length - 1; index += 1) {
      const [x1, z1, w1] = run[index]!
      const [x2, z2, w2] = run[index + 1]!
      const dx = x2 - x1
      const dz = z2 - z1
      const t = THREE.MathUtils.clamp(
        ((worldX - x1) * dx + (worldZ - z1) * dz) / (dx * dx + dz * dz),
        0,
        1,
      )
      const distance = Math.hypot(worldX - (x1 + dx * t), worldZ - (z1 + dz * t))
      if (distance < (w1 + (w2 - w1) * t) * 1.15 + 1.4) return true
    }
  }
  return false
}

/** Is a world-space point over either island? Scatter has to be told; a random
 * point in a rectangle drawn round a 1:4 island is usually sea. */
function isOnLand(worldX: number, worldZ: number): boolean {
  const cellX = Math.round((worldX - ORIGIN_WORLD_X) / CELL_SIZE - 0.5)
  const cellY = Math.round((worldZ - ORIGIN_WORLD_Z) / CELL_SIZE - 0.5)
  return isNorthIslandLand(cellX, cellY) || isSouthIslandLand(cellX, cellY)
}

function worldToCell(worldX: number, worldZ: number): { x: number; y: number } {
  return {
    x: Math.floor((worldX - ORIGIN_WORLD_X) / CELL_SIZE),
    y: Math.floor((worldZ - ORIGIN_WORLD_Z) / CELL_SIZE),
  }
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

/**
 * Centre height for inland water boxes (0.4 tall, so the top sits 0.1 above the
 * land plate). The island plate is one opaque slab with no holes, so water whose
 * top sat below `groundSurfaceY` — the fiord was 0.15 under — was simply buried;
 * 0.02 above, as Tekapo was, is close enough to z-fight when zoomed out.
 */
const INLAND_WATER_Y = (groundY: number): number => groundY - 0.1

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
 * The Southern Alps: one displaced, vertex-coloured surface derived from the
 * ridge height field in `newZealandRange.ts` — the same function that decides
 * which cells are protected, where plants may stand and where the banner cloud
 * anchors, so the mountain and everything around it cannot drift apart.
 */
function createSouthernAlps(groundY: number): THREE.Group {
  const range = register(new THREE.Group(), 'southern-alps-ridge')
  range.name = '南阿尔卑斯山脊'
  range.add(createRangeMesh(groundY).mesh)
  return range
}

/**
 * Aoraki's summit spire: the one pointed crown on the ridge, seated on the height
 * field's highest point. The surface below it supplies the mass; this is the
 * horn that makes it Cloud Piercer rather than a big hill.
 */
function createAoraki(groundY: number): THREE.Group {
  const group = new THREE.Group()
  group.name = '库克山'
  const spireHeight = 9
  const base = groundY + AORAKI_SUMMIT.height - 1.2
  const rock = new THREE.Mesh(new THREE.ConeGeometry(4.2, spireHeight, 5), materials.rock)
  rock.position.y = base + spireHeight / 2
  rock.rotation.y = 0.5
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.3, spireHeight * 0.55, 5), materials.snow)
  cap.position.y = base + spireHeight * 0.725
  cap.rotation.y = 0.5
  group.add(rock, cap)
  return group
}

/** Materials for the inland lakes: a gravel shore ring, and shallow and deep water per lake. */
const lakeMaterials = {
  shore: new THREE.MeshStandardMaterial({ color: 0xcfc6ae, roughness: 0.95 }),
  glacialDeep: new THREE.MeshStandardMaterial({
    color: 0x3aa3c6,
    roughness: 0.2,
    transparent: true,
    opacity: 0.92,
  }),
  wanakaShallow: new THREE.MeshStandardMaterial({
    color: 0x6cb9d6,
    roughness: 0.22,
    transparent: true,
    opacity: 0.9,
  }),
  wanakaDeep: new THREE.MeshStandardMaterial({
    color: 0x2f82ae,
    roughness: 0.18,
    transparent: true,
    opacity: 0.94,
  }),
  wakatipuShallow: new THREE.MeshStandardMaterial({
    color: 0x5aa7cd,
    roughness: 0.22,
    transparent: true,
    opacity: 0.9,
  }),
  wakatipuDeep: new THREE.MeshStandardMaterial({
    color: 0x276a92,
    roughness: 0.18,
    transparent: true,
    opacity: 0.94,
  }),
}

/** Flat mesh in the shape of a lake outline, lifted `lift` above the land plate. */
function createLakeSurface(
  outline: LakeOutline,
  material: THREE.Material,
  y: number,
  receiveShadow = true,
): THREE.Mesh {
  // Same convention as the island plate: shape in (x, −z), then laid flat.
  const shape = new THREE.Shape(outline.points.map(([x, z]) => new THREE.Vector2(x, -z)))
  const geometry = new THREE.ShapeGeometry(shape)
  geometry.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = y
  mesh.userData.skipShadow = true
  mesh.receiveShadow = receiveShadow
  return mesh
}

/**
 * The South Island's four lakes, each a smooth outline (see `newZealandLakes.ts`):
 * a pale gravel ring, a shallow shelf, and a darker deep core inset from it.
 *
 * Heights step by 0.06 above the land plate — well clear of the depth precision a
 * 0.02 lift lost to, and the reason the old Tekapo could flicker when zoomed out.
 */
function createLakes(groundY: number): THREE.Group[] {
  const looks: Record<string, { shallow: THREE.Material; deep: THREE.Material }> = {
    'lake-pukaki': { shallow: materials.glacierLake, deep: lakeMaterials.glacialDeep },
    'lake-tekapo': { shallow: materials.glacierLake, deep: lakeMaterials.glacialDeep },
    'lake-wanaka': { shallow: lakeMaterials.wanakaShallow, deep: lakeMaterials.wanakaDeep },
    'lake-wakatipu': { shallow: lakeMaterials.wakatipuShallow, deep: lakeMaterials.wakatipuDeep },
  }
  return LAKES.map((lake) => {
    const group = register(new THREE.Group(), lake.id)
    group.name = lake.name
    const look = looks[lake.id]!
    group.add(
      createLakeSurface(buildLakeOutline(lake, 1, 1.7), lakeMaterials.shore, groundY + 0.04, false),
      createLakeSurface(lakeOutline(lake), look.shallow, groundY + 0.1),
      createLakeSurface(buildLakeOutline(lake, 0.55), look.deep, groundY + 0.16),
    )
    // A scatter of shore boulders, on the ring rather than in the water.
    const ring = buildLakeOutline(lake, 1, 1.2)
    for (let index = 0; index < 8; index += 1) {
      const point = ring.points[Math.floor((index / 8) * ring.points.length)]!
      const boulder = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.45 + (index % 3) * 0.24, 0),
        materials.scree,
      )
      boulder.position.set(point[0], groundY + 0.25, point[1])
      boulder.rotation.set(index, index * 2, 0)
      group.add(boulder)
    }
    return group
  })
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
  fiord.add(createInsetWater(cellsOf(MILFORD_FIORD), materials.fiordWater, INLAND_WATER_Y(groundY)))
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
  pools.add(createInsetWater(cellsOf(ROTORUA_POOLS), materials.geothermal, INLAND_WATER_Y(groundY)))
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
 * Auckland's harbour quarter, on the North Island's west coast.
 *
 * A quay, two cranes and eleven low blocks in three ranks stepping back from the
 * water, with the Sky Tower behind them. Everything stays inside the
 * `AUCKLAND_HARBOUR` protected cells: an earlier version was a 190-unit strip of
 * sixty-eight towers on a plate floating in the sea, which read as a row of
 * houses attached to nothing.
 */
function createAucklandSkyline(groundY: number): THREE.Group {
  const skyline = register(new THREE.Group(), 'auckland-skyline')
  skyline.name = '奥克兰港湾区'
  const centre = rectCenter(AUCKLAND_HARBOUR)
  // Rank offsets from the rect centre (x runs inland from the quay, which stands at about −6.3), the block
  // count per rank, and the height range. Harbour glass at the front, taller
  // office blocks behind.
  const ranks: ReadonlyArray<
    readonly [layer: string, dx: number, count: number, minHeight: number, range: number]
  > = [
    ['harbour-buildings', -4, 4, 2.6, 1.8],
    ['mid-buildings', -1.6, 4, 4, 3.6],
    ['far-buildings', 0.8, 3, 5.4, 3.6],
  ]

  const quay = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 12), materials.deck)
  quay.position.set(centre.x - 6.3, groundY + 0.02, centre.z)
  quay.userData.skipShadow = true
  skyline.add(quay)

  const blockGeometry = new THREE.BoxGeometry(1, 1, 1)
  const roofGeometry = new THREE.ConeGeometry(1, 1, 4)
  const windowGeometry = new THREE.BoxGeometry(1, 0.14, 0.08)
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  const position = new THREE.Vector3()

  const layerMaterial: Record<string, THREE.Material> = {
    'harbour-buildings': materials.cityGlass,
    'mid-buildings': materials.cityWall,
    'far-buildings': materials.cityShadowWall,
  }
  const total = ranks.reduce((sum, [, , count]) => sum + count, 0)
  const layers = new Map<string, THREE.InstancedMesh>()
  const layerFill = new Map<string, number>()
  for (const [layer, , count] of ranks) {
    const mesh = new THREE.InstancedMesh(blockGeometry, layerMaterial[layer]!, count)
    mesh.userData.skylineLayer = layer
    mesh.userData.skipShadow = true
    layers.set(layer, mesh)
    layerFill.set(layer, 0)
  }
  const roofAccents = new THREE.InstancedMesh(roofGeometry, materials.cityRoof, total)
  const warmWindowBands = new THREE.InstancedMesh(windowGeometry, materials.cityWindow, total * 3)
  roofAccents.userData.skylineLayer = 'roof-accents'
  warmWindowBands.userData.skylineLayer = 'warm-window-bands'
  roofAccents.userData.skipShadow = true
  warmWindowBands.userData.skipShadow = true

  let roofIndex = 0
  let windowIndex = 0
  let serial = 0
  for (const [layer, dx, count, minHeight, range] of ranks) {
    const mesh = layers.get(layer)!
    for (let index = 0; index < count; index += 1) {
      serial += 1
      // Spread each rank along the quay; a jitter keeps the rank from reading as
      // a picket fence.
      const z =
        centre.z + ((index + 0.5) / count - 0.5) * 10.4 + (hashUnit(serial, 3, 1) - 0.5) * 0.5
      const x = centre.x + dx + (hashUnit(serial, 5, 2) - 0.5) * 0.4
      const height = minHeight + hashUnit(serial, 7, 3) * range
      const width = 1.9 + hashUnit(serial, 11, 4) * 0.4
      const depth = 1.9 + hashUnit(serial, 13, 5) * 0.3
      position.set(x, groundY + height / 2 - 0.05, z)
      scale.set(width, height, depth)
      matrix.compose(position, rotation, scale)
      mesh.setMatrixAt(layerFill.get(layer)!, matrix)
      layerFill.set(layer, layerFill.get(layer)! + 1)
      if (serial % 3 === 0) {
        position.set(x, groundY + height + 0.2, z)
        scale.set(width * 0.6, 0.8, depth * 0.6)
        matrix.compose(position, rotation, scale)
        roofAccents.setMatrixAt(roofIndex, matrix)
        roofIndex += 1
      }
      // Warm bands on the taller blocks only, on the face the camera sees.
      if (layer === 'harbour-buildings') continue
      for (let row = 1; row <= 2 && row * 2.2 < height; row += 1) {
        position.set(x, groundY + row * 2.2, z + depth / 2 + 0.06)
        scale.set(width * 0.68, 1, 1)
        matrix.compose(position, rotation, scale)
        warmWindowBands.setMatrixAt(windowIndex, matrix)
        windowIndex += 1
      }
    }
    mesh.instanceMatrix.needsUpdate = true
    skyline.add(mesh)
  }
  roofAccents.count = roofIndex
  roofAccents.instanceMatrix.needsUpdate = true
  warmWindowBands.count = windowIndex
  warmWindowBands.instanceMatrix.needsUpdate = true
  skyline.add(roofAccents, warmWindowBands)

  // Harbour cranes on the quay: Auckland's waterfront reads wrong without them.
  for (const craneZ of [-3.4, 3.4]) {
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 0.4), materials.paintedSteel)
    mast.position.set(centre.x - 6.3, groundY + 3, centre.z + craneZ)
    const jib = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 0.3), materials.paintedSteel)
    jib.position.set(centre.x - 4.8, groundY + 5.8, centre.z + craneZ)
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
  // Plants stand on the terrain, not on the flat plate the terrain rises out
  // of. Anything on a hill field would otherwise sink to its crown.
  const baseY = (x: number, z: number) => groundY + hillHeightAt(x, z) + rangeHeightAt(x, z)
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
    matrix.compose(new THREE.Vector3(x, baseY(x, z) + 0.8 * scale, z), rotation, uniform)
    poplarTrunks.setMatrixAt(index, matrix)
    matrix.compose(new THREE.Vector3(x, baseY(x, z) + 4.1 * scale, z), rotation, uniform)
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
    matrix.compose(new THREE.Vector3(x, baseY(x, z) + 1.7 * scale, z), rotation, uniform)
    cabbageTrunks.setMatrixAt(index, matrix)
    matrix.compose(
      new THREE.Vector3(x, baseY(x, z) + 3.8 * scale, z),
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
    matrix.compose(new THREE.Vector3(x, baseY(x, z) + 1.3 * scale, z), rotation, uniform)
    fernTrunks.setMatrixAt(index, matrix)
    for (let frond = 0; frond < frondsPerFern; frond += 1) {
      const angle = (frond / frondsPerFern) * Math.PI * 2 + x * 0.1
      rotation.setFromEuler(euler.set(0, -angle, Math.PI / 2.4))
      matrix.compose(
        new THREE.Vector3(
          x + Math.cos(angle) * 0.85 * scale,
          baseY(x, z) + 2.7 * scale,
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
      new THREE.Vector3(x, baseY(x, z) + 1.1 * scale, z),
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
      new THREE.Vector3(x, baseY(x, z) + 0.4 * scale, z),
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
function cellInRect(
  rect: { minX: number; maxX: number; minY: number; maxY: number },
  x: number,
  y: number,
): boolean {
  return x >= rect.minX && x <= rect.maxX && y >= rect.minY && y <= rect.maxY
}

function collectPlantings(): PlantPlacement[] {
  const plants: PlantPlacement[] = []
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      const terrain = classifyCell(x, y)
      const fringe = isCoastalFringe(x, y)
      const hill = isHillCountry(x, y)
      if (!fringe && !hill && terrain !== 'protected') continue
      const roll = hashUnit(x, y, 5)
      // Thinning the shore ring keeps the coast an edge rather than a wall.
      if (fringe && roll > 0.5) continue
      if (terrain === 'protected' && roll > 0.62) continue
      // Protected cells include the geothermal pools themselves, and the harbour
      // quarter is a town: neither is somewhere a tree can stand.
      if (
        terrain === 'protected' &&
        (cellInRect(ROTORUA_POOLS, x, y) || cellInRect(AUCKLAND_HARBOUR, x, y))
      )
        continue
      // The downs carry more than the shore ring but stay well short of closed
      // canopy: hill country in New Zealand is grass with stands of trees in the
      // gullies, and burying the relief under foliage wastes it.
      if (hill && !fringe && roll > 0.34) continue
      // Which island the cell is on, as the comment above has always claimed.
      // This read `y < 24` before, so everything below the Northland peninsula —
      // four fifths of the North Island's shore — was planted with South Island
      // poplars and tussock, and the two halves failed to read as different
      // countries at all.
      const north = isNorthIslandLand(x, y)
      const center = cellCenter(x, y)
      if (isNearStream(center.x, center.z)) continue
      // Trees stand on the ground the mountain leaves them: none on the bare rock
      // and snow, and the height they stand at includes the slope they are on.
      if (rangeHeightAt(center.x, center.z) > 12) continue
      const jitterX = (hashUnit(x, y, 11) - 0.5) * 1.4
      const jitterZ = (hashUnit(x, y, 13) - 0.5) * 1.4
      // Scaled up by roughly half. These sizes were carried over from the 50×50
      // city maps; on a 72×300 grid viewed from a camera that has to frame a
      // whole island, the old 0.68–1.4 range put every tree under a pixel.
      const scale = 0.98 + hashUnit(x, y, 17) * 1.0
      const pick = hashUnit(x, y, 19)
      let kind: PlantKind
      // Fewer tree ferns than the shore ring wanted. Once the species split was
      // fixed the whole North Island was planted at the old fringe ratio, and a
      // pale radial frond crown repeated that densely reads as a field of
      // asterisks from above rather than as bush.
      if (north) kind = pick < 0.2 ? 'tree-fern' : pick < 0.62 ? 'flax' : 'cabbage-tree'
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
 * Rolling downs — the map's actual three-dimensional terrain.
 *
 * The previous pass drew four `BoxGeometry` plateaus lifted 0.36–0.55 units.
 * Two things went wrong with that. A box face carries UVs 0→1, so the pasture
 * texture's `repeat` of 1/56 sampled roughly one per cent of the canvas and the
 * caps came out as flat blocks of solid colour; and half a unit of lift on a
 * 26×36 slab projects to about two pixels from the game camera, so what the
 * player saw was a coloured rectangle lying on the grass, not a terrace.
 *
 * This builds real relief instead: one flat-shaded displaced surface per hill
 * field, sampled from `hillHeightAt` — a wide dome with three octaves of knolls
 * riding on it, so the ground rises and falls in continuous rounded hummocks
 * the way sheep country does, rather than stepping.
 *
 * Two details make it sit on the island seamlessly:
 * - UVs are world-space `(x, -z)`, matching what `ExtrudeGeometry` generates for
 *   the island plate, so the grass tiles straight across the join.
 * - The skirt is pushed *below* `groundSurfaceY` where the dome has died out, so
 *   the mesh dives under the opaque plate instead of ending coplanar with it.
 *   Nothing to z-fight, and no rim to catch a highlight.
 */
function createRollingDowns(groundY: number): THREE.Group {
  const group = register(new THREE.Group(), 'rolling-downs')
  group.name = '南北岛丘陵地'

  /** One world-space vertex height, with the buried skirt already applied. */
  const surfaceY = (x: number, z: number): number => {
    const height = hillHeightAt(x, z)
    // Deep enough to clear the beach ring as well as the grass plate: the beach
    // sits a further 0.06 down and the shallows lower again, and a skirt that
    // only tucked under the grass surfaced as a flat slab wherever a field's
    // footprint reached the coast.
    const skirt = 0.9 * Math.max(0, 1 - height / 0.6)
    return groundY + height - skirt
  }

  for (const field of HILL_FIELDS) {
    // One vertex per cell. Coarser than it could be, on purpose: the facets are
    // the style, and a denser mesh only makes the hills look smooth and plastic.
    const margin = 2
    const min = cellCenter(field.cx - field.rx - margin, field.cy - field.ry - margin)
    const max = cellCenter(field.cx + field.rx + margin, field.cy + field.ry + margin)
    const columns = Math.round((max.x - min.x) / CELL_SIZE)
    const rows = Math.round((max.z - min.z) / CELL_SIZE)

    const positions: number[] = []
    const uvs: number[] = []
    const colors: number[] = []
    const pushVertex = (x: number, z: number) => {
      positions.push(x, surfaceY(x, z), z)
      // Matches `ExtrudeGeometry`'s world UV generator on the island plate.
      uvs.push(x, -z)
    }
    /**
     * One tint for all three corners of a triangle, so the tint steps facet by
     * facet exactly as the flat-shaded lighting does.
     *
     * This is doing lighting's job because lighting cannot do it here. The
     * theme's hemisphere light is deliberately strong — it is what keeps the
     * low-poly props bright and cheerful — and it also flattens a hillside to
     * within a few per cent of the plain beside it. Seen from a low angle the
     * downs were obvious; seen from the game's fixed high isometric camera,
     * which is the only angle that matters, they vanished. So each facet is
     * shaded against a fixed light direction and bleached toward dry tussock at
     * the crest, giving every hill a lit face and a shaded face from above.
     *
     * The tint fades to pure white as the height goes to zero. That is what
     * keeps the skirt from showing as a ring of discoloured grass where the
     * downs meet the untinted island plate.
     */
    const pushFace = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => {
      const height = (hillHeightAt(ax, az) + hillHeightAt(bx, bz) + hillHeightAt(cx, cz)) / 3
      const a = new THREE.Vector3(ax, surfaceY(ax, az), az)
      const normal = new THREE.Vector3(bx, surfaceY(bx, bz), bz)
        .sub(a)
        .cross(new THREE.Vector3(cx, surfaceY(cx, cz), cz).sub(a))
        .normalize()
      // `FACET_LIGHT · up` is 0.72, so flat ground lands on a shade of exactly
      // 1 and only real slope moves the tint off white.
      const shade = THREE.MathUtils.clamp(1 + (normal.dot(FACET_LIGHT) - 0.72) * 1.5, 0.55, 1.3)
      const crest = Math.min(1, height / field.peak)
      const tint = new THREE.Color(1, 1, 1)
        .lerp(new THREE.Color(1.14, 1.06, 0.82), crest * 0.8)
        .multiplyScalar(shade)
        .lerp(new THREE.Color(1, 1, 1), 1 - Math.min(1, height / 1.5))
      for (let corner = 0; corner < 3; corner += 1) colors.push(tint.r, tint.g, tint.b)
    }

    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const x0 = min.x + column * CELL_SIZE
        const x1 = x0 + CELL_SIZE
        const z0 = min.z + row * CELL_SIZE
        const z1 = z0 + CELL_SIZE
        // A field's bounding box overhangs the coast wherever the field sits
        // near a shore, and out there the skirt has no plate above it to hide
        // under — it showed as a flat slab of grass floating on the sea, with
        // the bounding box's straight edge for a shoreline. Quads that touch no
        // land and carry no height simply are not emitted.
        const cellX = field.cx - field.rx - margin + column
        const cellY = field.cy - field.ry - margin + row
        const onLand = [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ].some(
          ([offsetX, offsetY]) =>
            isNorthIslandLand(cellX + offsetX!, cellY + offsetY!) ||
            isSouthIslandLand(cellX + offsetX!, cellY + offsetY!),
        )
        if (!onLand) continue
        // Alternating the quad's diagonal stops the facets from all leaning the
        // same way, which would read as corduroy across a whole hillside.
        const triangles: ReadonlyArray<
          readonly [readonly [number, number], readonly [number, number], readonly [number, number]]
        > =
          (row + column) % 2 === 0
            ? [
                [
                  [x0, z0],
                  [x0, z1],
                  [x1, z1],
                ],
                [
                  [x0, z0],
                  [x1, z1],
                  [x1, z0],
                ],
              ]
            : [
                [
                  [x0, z0],
                  [x0, z1],
                  [x1, z0],
                ],
                [
                  [x0, z1],
                  [x1, z1],
                  [x1, z0],
                ],
              ]
        for (const [[ax, az], [bx, bz], [cx, cz]] of triangles) {
          pushVertex(ax, az)
          pushVertex(bx, bz)
          pushVertex(cx, cz)
          pushFace(ax, az, bx, bz, cx, cz)
        }
      }
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    // Non-indexed, so this hands every triangle its own face normal.
    geometry.computeVertexNormals()

    const onNorthIsland = field.cy <= STRAIT_ROWS.minY
    const mesh = new THREE.Mesh(
      geometry,
      onNorthIsland ? downsMaterials.fernFloor : downsMaterials.pasture,
    )
    mesh.receiveShadow = true
    mesh.castShadow = true
    group.add(mesh)
  }

  return group
}

/**
 * Boulders and bluffs breaking out of the hill crests.
 *
 * A displaced surface on its own still reads as a bedsheet; a few outcrops
 * catching a hard shadow are what tell the eye it is looking at rock and soil.
 */
function createDownsOutcrops(groundY: number): THREE.Group {
  const group = new THREE.Group()
  group.name = '丘陵露岩'
  const geometry = new THREE.DodecahedronGeometry(1, 0)
  const placements: Array<{ x: number; z: number; scale: number; spin: number }> = []

  for (const [index, field] of HILL_FIELDS.entries()) {
    for (let step = 0; step < 7; step += 1) {
      const angle = hashUnit(index, step, 3) * Math.PI * 2
      const radius = 0.28 + hashUnit(index, step, 11) * 0.5
      const cell = cellCenter(
        field.cx + Math.cos(angle) * field.rx * radius,
        field.cy + Math.sin(angle) * field.ry * radius,
      )
      if (!isOnLand(cell.x, cell.z)) continue
      placements.push({
        x: cell.x,
        z: cell.z,
        scale: 0.9 + hashUnit(index, step, 17) * 1.5,
        spin: hashUnit(index, step, 23) * Math.PI,
      })
    }
  }

  const mesh = new THREE.InstancedMesh(geometry, materials.scree, placements.length)
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const euler = new THREE.Euler()
  placements.forEach((spot, index) => {
    rotation.setFromEuler(euler.set(spot.spin * 0.3, spot.spin, spot.spin * 0.2))
    matrix.compose(
      new THREE.Vector3(spot.x, groundY + hillHeightAt(spot.x, spot.z) + spot.scale * 0.35, spot.z),
      rotation,
      new THREE.Vector3(spot.scale, spot.scale * 0.62, spot.scale),
    )
    mesh.setMatrixAt(index, matrix)
  })
  mesh.instanceMatrix.needsUpdate = true
  group.add(mesh)
  return group
}

/**
 * Cook Strait Lighthouse — a red-and-white banded beacon on a rocky reef,
 * acting as a visual stepping stone between North and South Islands.
 */
function createCookStraitLighthouse(
  waterLevel: number,
  definition: Readonly<WorldDefinition>,
): { root: THREE.Group; beam: THREE.Group } {
  const root = placeLandmark(new THREE.Group(), definition, 'cook-strait-lighthouse')
  root.name = '库克海峡灯塔'
  // Placed off the shipping lane, deliberately — the coordinate lives in the
  // theme's `world.landmarks`. The first placement put the reef at z = -24,
  // which is exactly `BRIDGE_CORRIDOR`'s centre line — the same z the ferry
  // runs along — so the ferry sailed through the rocks twice a crossing. A
  // beacon belongs beside a channel marking it, not standing in it.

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

  // Rotating light beam via the shared builder (see
  // `themes/shared/lighthouseBeam.ts`) — its length is clamped against
  // `originHeight`/`groundY`/`tiltRadians` so it can be given a generous
  // reach without reintroducing the bug a hand-tuned 26-unit cone once hit
  // here: swung flat through the air, it intersected the sea surface along
  // its whole length, so what the camera actually saw was a solid green
  // wedge lying on the water rather than a shaft of light.
  const beamOriginHeight = currentY + 1.4
  const beamGroup = createLighthouseBeam({
    material: materials.lighthouseBeam,
    length: 40,
    farRadius: 2.2,
    originHeight: beamOriginHeight,
    groundY: waterLevel,
    tiltRadians: 0.07,
    doubleSided: true,
    radialSegments: 7,
  })
  beamGroup.position.set(0, beamOriginHeight, 0)
  root.add(beamGroup)

  return { root, beam: beamGroup }
}

/**
 * Glacial meltwater, from the ice to the sea.
 *
 * Two things were wrong before. The channel started at Lake Tekapo's shore with
 * nothing upstream of it, so a "glacial meltwater stream" appeared to well up
 * out of a paddock; and it was seven separate `BoxGeometry` segments butted end
 * to end, which visibly stepped at every bend. It also ran straight through what
 * is now hill country.
 *
 * Now it is one hydrological chain the eye can follow: an outwash channel off
 * the Aoraki range feeding Tekapo, and Tekapo's outflow braiding east to the
 * coast. Both runs are ribbons swept along a Catmull-Rom curve, so the banks
 * stay continuous through the meanders.
 */
function createGlacialStream(groundY: number): THREE.Group {
  const stream = register(new THREE.Group(), 'glacial-meltwater-stream')
  stream.name = '冰川融水溪流'

  /**
   * Sweeps a flat ribbon along a curve.
   *
   * Widths are per control point and interpolated along the run — a meltwater
   * channel starts as a rill at the ice and is a braided riverbed by the coast,
   * and a constant-width ribbon reads as a canal.
   */
  const ribbon = (
    points: ReadonlyArray<readonly [number, number, number]>,
    material: THREE.Material,
    widthScale: number,
    y: number,
  ): THREE.Mesh => {
    const curve = new THREE.CatmullRomCurve3(
      points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      false,
      'catmullrom',
      0.5,
    )
    const steps = points.length * 9
    const positions: number[] = []
    const uvs: number[] = []
    let previous: { left: THREE.Vector3; right: THREE.Vector3 } | null = null

    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps
      const point = curve.getPointAt(t)
      const tangent = curve.getTangentAt(t)
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      // Width tracks the same parameter the curve does, so it widens smoothly
      // rather than jumping at each control point.
      const span = (points.length - 1) * t
      const index = Math.min(points.length - 2, Math.floor(span))
      const local = span - index
      const half =
        (points[index]![2] + (points[index + 1]![2] - points[index]![2]) * local) * widthScale * 0.5
      const left = point.clone().addScaledVector(normal, half)
      const right = point.clone().addScaledVector(normal, -half)
      if (previous) {
        // Wound so the face normal points up. The first pass emitted these the
        // other way round, which put every triangle's normal under the ground —
        // back-face culling then removed the entire river from a scene viewed,
        // as this one always is, from above.
        for (const vertex of [previous.left, left, previous.right, previous.right, left, right]) {
          positions.push(vertex.x, y, vertex.z)
          uvs.push(vertex.x * 0.12, vertex.z * 0.12)
        }
      }
      previous = { left, right }
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.userData.skipShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  for (const run of STREAM_RUNS) {
    // Gravel first and wider: the pale braided bed either side is most of what
    // makes a thin blue line read as a river rather than a painted stripe.
    stream.add(ribbon(run, materials.beach, 1.9, groundY + 0.02))
    stream.add(ribbon(run, materials.streamWater, 1, groundY + 0.045))
  }

  // Cobbles along the banks.
  const cobbleGeo = new THREE.DodecahedronGeometry(0.42, 0)
  const bankSpots: Array<{ x: number; z: number; scale: number; salt: number }> = []
  for (const run of STREAM_RUNS) {
    for (let i = 0; i < 40; i += 1) {
      const segIdx = i % (run.length - 1)
      const [x1, z1, w1] = run[segIdx]!
      const [x2, z2] = run[segIdx + 1]!
      const t = hashUnit(i, segIdx, 7)
      const length = Math.hypot(x2 - x1, z2 - z1)
      const normalX = -(z2 - z1) / length
      const normalZ = (x2 - x1) / length
      const side =
        (hashUnit(i, segIdx, 11) > 0.5 ? 1 : -1) * (w1 * 1.1 + hashUnit(i, segIdx, 13) * 2.4)
      bankSpots.push({
        x: x1 + (x2 - x1) * t + normalX * side,
        z: z1 + (z2 - z1) * t + normalZ * side,
        scale: 0.55 + hashUnit(i, segIdx, 19) * 1.05,
        salt: i + segIdx,
      })
    }
  }
  const cobbleMesh = new THREE.InstancedMesh(cobbleGeo, materials.streamCobble, bankSpots.length)
  const darkCobbleMesh = new THREE.InstancedMesh(
    cobbleGeo,
    materials.streamCobbleDark,
    bankSpots.length,
  )
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0)
  bankSpots.forEach((spot, index) => {
    euler.set(
      hashUnit(spot.salt, 2, 5) * 3,
      hashUnit(spot.salt, 4, 9) * 3,
      hashUnit(spot.salt, 6, 11) * 3,
    )
    rotation.setFromEuler(euler)
    matrix.compose(
      new THREE.Vector3(spot.x, groundY + 0.14 * spot.scale, spot.z),
      rotation,
      new THREE.Vector3(spot.scale, spot.scale * 0.62, spot.scale),
    )
    // Each instance exists in both meshes; the one that should not draw it is
    // collapsed to zero scale rather than left at the identity matrix, which is
    // what would otherwise stack a boulder on the map origin.
    cobbleMesh.setMatrixAt(index, index % 2 === 0 ? matrix : hidden)
    darkCobbleMesh.setMatrixAt(index, index % 2 === 0 ? hidden : matrix)
  })
  cobbleMesh.instanceMatrix.needsUpdate = true
  darkCobbleMesh.instanceMatrix.needsUpdate = true
  stream.add(cobbleMesh, darkCobbleMesh)

  // Rustic timber footbridges over the two crossings.
  const bridgeSpots: ReadonlyArray<readonly [number, number, number]> = [
    [19, 150, 0],
    [66, 162, 1.3],
  ]
  for (const [bx, bz, rot] of bridgeSpots) {
    const bridge = new THREE.Group()
    bridge.position.set(bx, groundY + 0.16, bz)
    bridge.rotation.y = rot
    const deck = new THREE.Mesh(new THREE.BoxGeometry(9, 0.26, 2.2), materials.timber)
    bridge.add(deck)
    for (const side of [-1, 1] as const) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(9, 0.55, 0.18), materials.timber)
      rail.position.set(0, 0.5, side * 1)
      bridge.add(rail)
      for (const end of [-1, 1] as const) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.75, 0.24), materials.timber)
        post.position.set(end * 4.2, 0.35, side * 1)
        bridge.add(post)
      }
    }
    stream.add(bridge)
  }

  return stream
}

/**
 * Drystone walls and wildflower meadows across the pasture.
 *
 * The walls are the field boundaries that used to be painted into the pasture
 * texture as straight strokes. As geometry they cast a shadow, follow the
 * ground over the downs, and stop where a real wall stops — which is the whole
 * difference between a boundary and a grid line.
 *
 * The flowers grew by a factor of nine in volume. At `IcosahedronGeometry(0.35)`
 * scaled to half height they were three-centimetre specks on a 600-unit map:
 * present in the code, invisible on screen. They are clumps now, and there are
 * three times as many.
 */
function createPastureDrystoneWalls(groundY: number): THREE.Group {
  const group = register(new THREE.Group(), 'pasture-drystone-walls')
  group.name = '牧场干砌石墙与草甸'

  // Drystone wall segments: [x, z, length, rotY]. Longer runs than the first
  // pass used — a 6-unit stub in open country reads as debris, not a boundary.
  const wallDefs: ReadonlyArray<readonly [number, number, number, number]> = [
    [-6, 88, 17, 0.08],
    [-6, 96, 14, 1.54],
    [14, 82, 19, 0.12],
    [28, 88, 15, -0.06],
    [8, 115, 21, 0.02],
    [18, 126, 17, 1.48],
    [32, 132, 16, -0.12],
    [6, 150, 18, 0.04],
    [24, 196, 20, 0.1],
    [40, 204, 15, 1.52],
    [-16, 74, 16, 1.5],
    [46, 118, 18, 0.06],
    [-2, 216, 17, 1.46],
    [34, 236, 14, 0.09],
  ]

  for (const [x, z, len, rot] of wallDefs) {
    // Built from short courses rather than one long box so the wall steps over
    // the ground it crosses instead of guillotining through a rise.
    const courses = Math.max(2, Math.round(len / 3.5))
    for (let course = 0; course < courses; course += 1) {
      const offset = (course - (courses - 1) / 2) * (len / courses)
      const cx = x + Math.cos(rot) * offset
      const cz = z - Math.sin(rot) * offset
      // Walls are authored as a centre and a bearing, so a long run near the
      // coast can put its far courses out past the shoreline.
      if (!isOnLand(cx, cz) || isNearStream(cx, cz)) continue
      // A wall on a buildable cell is a permanent obstacle the player can neither
      // remove nor build around — the hand-placed runs used to cut straight
      // through the preset park. Field boundaries belong on scenery ground only.
      const wallCell = worldToCell(cx, cz)
      if (classifyCell(wallCell.x, wallCell.y) === 'buildable') continue
      // Courses vary in height so the top of the wall is a broken line. A run
      // of identical boxes reads as a milled plank lying in the grass.
      const height = 0.86 + hashUnit(course, len, 7) * 0.32
      const stone = new THREE.Mesh(
        new THREE.BoxGeometry(len / courses + 0.12, height, 0.62),
        materials.drystone,
      )
      stone.position.set(cx, groundY + hillHeightAt(cx, cz) + height / 2, cz)
      stone.rotation.y = rot + (hashUnit(course, len, 3) - 0.5) * 0.05
      group.add(stone)
    }
  }

  // Wildflower meadows: 3 species (white clover, yellow gorse, purple gentian).
  //
  // Sown in patches rather than sprinkled evenly. Uniform scatter over the whole
  // island — which is what a flat `hashUnit` across the full extent gives — put
  // a flower every few metres everywhere and read as confetti dropped on the
  // map. Meadows are patchy in life, and patchiness is also what leaves clean
  // green in between for the relief to show through.
  const meadowCount = 22
  const perMeadow = 9
  const flowerGeo = new THREE.IcosahedronGeometry(0.62, 0)
  const species: ReadonlyArray<readonly [THREE.Material, number]> = [
    [materials.wildflowerWhite, 11],
    [materials.wildflowerYellow, 19],
    [materials.wildflowerPurple, 29],
  ]
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const euler = new THREE.Euler()

  for (const [material, salt] of species) {
    const mesh = new THREE.InstancedMesh(flowerGeo, material, meadowCount * perMeadow)
    let index = 0
    for (let meadow = 0; meadow < meadowCount; meadow += 1) {
      const centreX = -34 + hashUnit(meadow, salt, 2) * 80
      const centreZ = 30 + hashUnit(meadow, salt, 5) * 240
      // Random points in a rectangle over a long thin island land in the sea
      // about as often as they land on grass.
      if (!isOnLand(centreX, centreZ) || isNearStream(centreX, centreZ)) continue
      const spread = 3.5 + hashUnit(meadow, salt, 23) * 5
      for (let flower = 0; flower < perMeadow; flower += 1) {
        const angle = hashUnit(meadow, flower + salt, 31) * Math.PI * 2
        const radius = Math.sqrt(hashUnit(meadow, flower + salt, 37)) * spread
        const x = centreX + Math.cos(angle) * radius
        const z = centreZ + Math.sin(angle) * radius
        if (!isOnLand(x, z) || isNearStream(x, z)) continue
        const scale = 0.7 + hashUnit(meadow, flower + salt, 7) * 0.7
        rotation.setFromEuler(euler.set(0, hashUnit(meadow, flower, 13) * Math.PI, 0))
        matrix.compose(
          new THREE.Vector3(x, groundY + hillHeightAt(x, z) + 0.26 * scale, z),
          rotation,
          new THREE.Vector3(scale, scale * 0.6, scale),
        )
        mesh.setMatrixAt(index, matrix)
        index += 1
      }
    }
    mesh.instanceMatrix.needsUpdate = true
    group.add(mesh)
  }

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
    { count: 3, cx: 4, cz: -24, alt: 34, rx: 30, rz: 22, speed: 0.3 },
    // Southern Alps soaring flock
    { count: 2, cx: -15, cz: 120, alt: 40, rx: 34, rz: 27, speed: 0.24 },
  ]

  for (const cfg of configs) {
    for (let i = 0; i < cfg.count; i += 1) {
      const bird = new THREE.Group()
      bird.userData.skipShadow = true
      // A wandering albatross has a three-metre span and these birds fly 35
      // units up over a 600-unit map. At the modelled size their wings were
      // sub-pixel, so the flock read as drifting dust; nine specks also said
      // "flock of gulls" where a handful of large, slow silhouettes says
      // "albatross" and gives the empty sky a sense of scale.
      bird.scale.setScalar(2.7)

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
 * Aoraki's banner cloud, two pockets of bush mist, and shoreline foam.
 *
 * All three were rebuilt for the same reason: a single stretched primitive
 * never reads as vapour. The banner cloud was one `SphereGeometry` scaled to
 * 14 × 1.8 × 5 — a lit, opaque, hard-edged lens hanging off the peak — and the
 * bush mist was four `CylinderGeometry(…, 8)` blown up to 64 × 44 world units,
 * which is to say four translucent octagonal slabs lying flat on the North
 * Island. They were the largest objects on that half of the map.
 *
 * Cloud is now what cloud actually is at this poly count: a cluster of small
 * overlapping spheres. Enough of them overlap that no single silhouette is
 * legible, they are faint enough to sit behind the terrain colour rather than
 * wash it out, and `depthWrite: false` keeps the overlaps from cutting each
 * other into visible arcs.
 *
 * The mist is also drastically smaller and confined to the two places that
 * motivate it — the glow-worm cave mouth and the geothermal basin. Valley fog
 * is a local effect; spread over a whole island it just reads as a dirty lens.
 */
function createAtmosphereClouds(groundY: number): {
  root: THREE.Group
  update: (elapsed: number) => void
} {
  const root = register(new THREE.Group(), 'canopy-valley-mist')
  root.name = '雨林流岚与雪峰旗云'

  interface Puff {
    mesh: THREE.Mesh
    baseX: number
    baseY: number
    baseZ: number
    drift: number
    phase: number
    bob: number
  }
  const puffs: Puff[] = []

  const cloudPuff = (
    x: number,
    y: number,
    z: number,
    radius: number,
    material: THREE.Material,
    drift: number,
    bob: number,
  ) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 7, 5), material)
    mesh.position.set(x, y, z)
    // Slightly squashed: cloud sits, it does not float as a ball.
    mesh.scale.set(1, 0.62, 1)
    mesh.rotation.y = x * 0.3 + z * 0.2
    mesh.userData.skipShadow = true
    root.add(mesh)
    puffs.push({ mesh, baseX: x, baseY: y, baseZ: z, drift, phase: x * 0.21 + z * 0.13, bob })
  }

  // 1. Aoraki banner cloud — the plume the wind tears off the summit, so it
  //    starts at the peak and thins downwind rather than floating alongside.
  const summitX = AORAKI_SUMMIT.x - 2
  const summitZ = AORAKI_SUMMIT.z
  const summitY = groundY + AORAKI_SUMMIT.height + 6
  for (let index = 0; index < 9; index += 1) {
    const trail = index / 8
    cloudPuff(
      summitX + 3 + trail * 26 + Math.sin(index * 1.7) * 1.6,
      summitY + trail * 3.4 + Math.sin(index * 2.3) * 0.9,
      summitZ + trail * 9 + Math.cos(index * 1.9) * 2.2,
      4.6 - trail * 2.6,
      materials.bannerCloud,
      1.5 + trail * 1.6,
      0.35,
    )
  }

  // 2. Bush mist, only where the ground makes it: over the glow-worm cave mouth
  //    and rising off the geothermal basin.
  for (const [center, count, spread] of [
    [rectCenter(GLOWWORM_GROTTO), 7, 9],
    [rectCenter(ROTORUA_POOLS), 6, 8],
  ] as const) {
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + center.x * 0.1
      cloudPuff(
        center.x + Math.cos(angle) * spread * (0.5 + hashUnit(index, 3, 29)),
        groundY + 2.6 + hashUnit(index, 5, 31) * 2.4,
        center.z + Math.sin(angle) * spread * (0.5 + hashUnit(index, 7, 37)),
        3.4 + hashUnit(index, 11, 41) * 2.2,
        materials.valleyMist,
        0.9,
        0.5,
      )
    }
  }

  // 3. Shoreline foam rings.
  //
  // Anchored to the actual span table rather than to hand-typed coordinates.
  // Typed positions drifted off the coast as the island profile was tuned, and
  // a ring of surf breaking in open water a hundred units from any land is
  // worse than no surf at all.
  const foamRipples: THREE.Mesh[] = []
  const foamSpots: Array<readonly [number, number, number]> = []
  for (const [spans, rows] of [
    [SOUTH_ISLAND_SPANS, [152, 186, 214, 250, 272]],
    [NORTH_ISLAND_SPANS, [26, 58, 86, 112]],
  ] as const) {
    for (const [index, row] of rows.entries()) {
      const span = spans.find(({ y }) => y === row)
      if (!span) continue
      // Alternate coasts so the surf does not all break down one side.
      const cell = index % 2 === 0 ? span.maxX + 2 : span.minX - 2
      const centre = cellCenter(cell, row)
      foamSpots.push([centre.x, centre.z, 5.5 + (index % 3)])
    }
  }
  for (const [fx, fz, r] of foamSpots) {
    const foam = new THREE.Mesh(new THREE.RingGeometry(r - 0.8, r, 18), materials.foamWave)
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
      for (const puff of puffs) {
        puff.mesh.position.x = puff.baseX + Math.sin(elapsed * 0.22 + puff.phase) * puff.drift
        puff.mesh.position.z = puff.baseZ + Math.cos(elapsed * 0.17 + puff.phase) * puff.drift * 0.6
        puff.mesh.position.y = puff.baseY + Math.sin(elapsed * 0.4 + puff.phase) * puff.bob
      }
      // Per-ring scale, one shared opacity. Writing `materials.foamWave.opacity`
      // inside the ring loop — as the first pass did — meant the last ring's
      // phase overwrote every other ring's, so the per-ring phases did nothing.
      for (const foam of foamRipples) {
        const pulse = 0.95 + Math.sin(elapsed * 1.2 + (foam.userData.phase as number)) * 0.15
        foam.scale.set(pulse, pulse, 1)
      }
      materials.foamWave.opacity = 0.5 + Math.sin(elapsed * 1.2) * 0.14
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
  const alps = createSouthernAlps(groundY)
  const aoraki = placeLandmark(createAoraki(groundY), definition, 'aoraki-mount-cook')

  const downs = createRollingDowns(groundY)
  const outcrops = createDownsOutcrops(groundY)
  const lighthouse = createCookStraitLighthouse(waterLevel, definition)
  const stream = createGlacialStream(groundY)
  const drystoneWalls = createPastureDrystoneWalls(groundY)
  const seabirds = createSeabirdsFlock()
  const atmosphere = createAtmosphereClouds(groundY)

  const lakes = createLakes(groundY)
  const fiord = createMilfordFiord(groundY)
  const rotorua = createRotoruaPools(groundY)

  const grotto = createGlowwormGrotto(groundY)
  placeLandmark(grotto.root, definition, 'waitomo-glowworm-grotto')

  const skyline = createAucklandSkyline(groundY)
  const skyTower = placeLandmark(createSkyTower(groundY), definition, 'auckland-sky-tower')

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
    downs,
    outcrops,
    lighthouse.root,
    stream,
    drystoneWalls,
    ...lakes,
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
    downsMaterials.pasture,
    downsMaterials.fernFloor,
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
          if (
            !Object.values(materials).includes(child.material as never) &&
            !Object.values(downsMaterials).includes(child.material as never)
          ) {
            const childMaterials = Array.isArray(child.material) ? child.material : [child.material]
            childMaterials.forEach((material) => material.dispose())
          }
        }
      })
      Object.values(materials).forEach((material) => material.dispose())
      Object.values(downsMaterials).forEach((material) => material.dispose())
    },
  }
}
