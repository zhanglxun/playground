import type { GridCoordinate } from '../../domain/world/MapGrid'

/**
 * Shared source of truth for the two islands.
 *
 * Every other New Zealand module derives from this one: the theme pack turns
 * these cells into `terrainOverrides`, and the world factory extrudes the very
 * same spans into coastlines. Hand-copying coordinates between the grid and the
 * scene is how a shoreline ends up drawn two cells away from where the player
 * can actually build, so neither side is allowed its own numbers.
 *
 * The coastline itself is generated from a compact width/offset profile per
 * island (see `NORTH_ISLAND_PROFILE` / `SOUTH_ISLAND_PROFILE`) rather than
 * hand-typed row by row — at ~250 rows tall, typing each row's min/max column
 * by hand is how a coastline silently drifts crooked over an afternoon of
 * edits. A dozen control points, interpolated and given a small deterministic
 * wobble for bays, stays legible and still reads as a real coastline rather
 * than a smooth balloon.
 */

export const MAP_WIDTH = 72
export const MAP_HEIGHT = 300
export const CELL_SIZE = 2
export const ORIGIN_WORLD_X = -72
export const ORIGIN_WORLD_Z = -300

/** Matches `MapGrid.gridToWorld`; the scene must agree with the grid exactly. */
export function cellCenter(x: number, y: number): { x: number; z: number } {
  return {
    x: ORIGIN_WORLD_X + (x + 0.5) * CELL_SIZE,
    z: ORIGIN_WORLD_Z + (y + 0.5) * CELL_SIZE,
  }
}

/** Inclusive column range occupied by an island on one grid row. */
export interface RowSpan {
  y: number
  minX: number
  maxX: number
}

/** One control point in an island's width/offset profile. */
interface ProfilePoint {
  /** Row index. */
  y: number
  /** Half-width in cells at this row. */
  halfWidth: number
  /** Centreline offset in cells from the map's horizontal centre — positive
   * moves the island east, letting the coastline curve rather than run
   * perfectly straight north-south. */
  offsetX: number
}

function interpolateProfile(
  points: readonly ProfilePoint[],
  y: number,
): { halfWidth: number; offsetX: number } {
  const first = points[0]!
  const last = points[points.length - 1]!
  if (y <= first.y) return { halfWidth: first.halfWidth, offsetX: first.offsetX }
  if (y >= last.y) return { halfWidth: last.halfWidth, offsetX: last.offsetX }
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index]!
    const b = points[index + 1]!
    if (y < a.y || y > b.y) continue
    const t = (y - a.y) / (b.y - a.y)
    // Smoothstep rather than linear: control points read as gentle headlands
    // and bays instead of sharp kinks in the coast.
    const s = t * t * (3 - 2 * t)
    return {
      halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * s,
      offsetX: a.offsetX + (b.offsetX - a.offsetX) * s,
    }
  }
  return { halfWidth: last.halfWidth, offsetX: last.offsetX }
}

/** Small deterministic per-row wobble so the coast reads as jagged bays and
 * headlands rather than a smooth balloon. Two incommensurate frequencies keep
 * it from ever repeating into a visible ripple pattern. */
function coastWobble(y: number, salt: number): number {
  return Math.sin(y * 0.71 + salt) * 0.7 + Math.sin(y * 0.29 + salt * 2.3) * 1.5
}

function generateIslandSpans(
  points: readonly ProfilePoint[],
  centerX: number,
  salt: number,
): RowSpan[] {
  const minY = points[0]!.y
  const maxY = points[points.length - 1]!.y
  const spans: RowSpan[] = []
  for (let y = minY; y <= maxY; y += 1) {
    const { halfWidth, offsetX } = interpolateProfile(points, y)
    const hw = Math.max(2, halfWidth + coastWobble(y, salt) * 0.6)
    const center = centerX + offsetX
    const minX = Math.max(0, Math.round(center - hw))
    const maxX = Math.min(MAP_WIDTH - 1, Math.round(center + hw))
    spans.push({ y, minX, maxX })
  }
  return spans
}

const MAP_CENTER_X = MAP_WIDTH / 2

/**
 * North Island profile, tip to tip: a thin Northland peninsula tapering in
 * from the north, widening through the Waikato/Bay of Plenty belly (the
 * island's widest reach), then narrowing again through Hawke's Bay toward a
 * thin Wellington neck at the strait. Deliberately the smaller of the two
 * islands — it is the late-game half the player reaches by bridging the
 * strait, so it should read as "more land waiting over there", not as a
 * second identical park.
 */
const NORTH_ISLAND_PROFILE: readonly ProfilePoint[] = [
  { y: 8, halfWidth: 4, offsetX: -4 },
  { y: 20, halfWidth: 6, offsetX: 2 },
  { y: 34, halfWidth: 11, offsetX: 5 },
  { y: 50, halfWidth: 18, offsetX: 0 },
  { y: 66, halfWidth: 24, offsetX: -3 },
  { y: 80, halfWidth: 27, offsetX: 3 },
  { y: 96, halfWidth: 23, offsetX: 5 },
  { y: 110, halfWidth: 17, offsetX: 0 },
  { y: 122, halfWidth: 10, offsetX: -4 },
  { y: 132, halfWidth: 6, offsetX: -2 },
]

/**
 * South Island profile: Marlborough Sounds at the strait, bulging out east
 * for the Canterbury Plains, narrowing through the Southern Alps spine, then
 * a Fiordland taper — indented and pushed east as the west coast is eaten
 * into — down to a narrow southern tip. Carries the entrance and the preset
 * park, so it gets the widest belly of buildable land.
 */
const SOUTH_ISLAND_PROFILE: readonly ProfilePoint[] = [
  { y: 143, halfWidth: 9, offsetX: 4 },
  { y: 158, halfWidth: 14, offsetX: 2 },
  { y: 172, halfWidth: 21, offsetX: 6 },
  { y: 188, halfWidth: 25, offsetX: 8 },
  { y: 206, halfWidth: 22, offsetX: 6 },
  { y: 224, halfWidth: 17, offsetX: 4 },
  { y: 242, halfWidth: 13, offsetX: 5 },
  { y: 260, halfWidth: 9, offsetX: 3 },
  { y: 278, halfWidth: 5, offsetX: 2 },
  { y: 292, halfWidth: 2, offsetX: 1 },
]

export const NORTH_ISLAND_SPANS: readonly RowSpan[] = generateIslandSpans(
  NORTH_ISLAND_PROFILE,
  MAP_CENTER_X,
  1,
)

export const SOUTH_ISLAND_SPANS: readonly RowSpan[] = generateIslandSpans(
  SOUTH_ISLAND_PROFILE,
  MAP_CENTER_X,
  7,
)

/**
 * The bridge corridor across Cook Strait.
 *
 * `CellTerrain` has no walkable-water state and roads cannot be laid on
 * `water`, so a strait that cut clean across the map would strand the North
 * Island behind a wall the player could never route visitors through. These
 * columns stay land; the world factory drapes a bridge deck over them, so
 * what the player sees and builds on is a bridge, and pathfinding never learns
 * about the compromise. See M9 §2.2 方案 A.
 */
export const BRIDGE_CORRIDOR = { minX: 32, maxX: 36, minY: 133, maxY: 142 } as const

/** Cells the strait would otherwise flood, kept as land for the bridge deck. */
export const STRAIT_ROWS = { minY: 133, maxY: 142 } as const

export interface CellRect {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/** Aoraki / Mount Cook and the Southern Alps ridge, on the South Island's
 * western spine. */
export const AORAKI_RANGE: CellRect = { minX: 20, maxX: 36, minY: 202, maxY: 218 }
/** Rotorua's geothermal terraces — a season-responsive scene element, central
 * North Island. */
export const ROTORUA_POOLS: CellRect = { minX: 40, maxX: 49, minY: 74, maxY: 82 }
/** Waitomo grotto — home of the glowworm colony and the North Island dig
 * site, west-central North Island. */
export const GLOWWORM_GROTTO: CellRect = { minX: 16, maxX: 25, minY: 58, maxY: 68 }
/**
 * Auckland's harbour quarter: a handful of low buildings and the Sky Tower on the
 * North Island's west coast.
 *
 * It used to be a 190-unit strip of towers on a plate floating in the sea north of
 * the island — a row of houses attached to nothing. It now sits on real land, as
 * protected cells (scenery, never a building site), a few cells in from the
 * shore so the quay can stand on the water's edge. Deliberately small: the island
 * has no room for a city, only for a city's signature.
 */
export const AUCKLAND_HARBOUR: CellRect = { minX: 22, maxX: 28, minY: 44, maxY: 50 }
/** Lake Tekapo — dark-sky country inland of the Alps, and the South Island
 * exploration site. */
export const LAKE_TEKAPO: CellRect = { minX: 42, maxX: 51, minY: 222, maxY: 230 }
/**
 * A Milford-style fiord biting into the west coast below the Alps.
 *
 * Kept deliberately narrow. A wide rectangle of water walled in on three sides
 * reads as a quarry pit; a slot barely a few cells across, opening to the open
 * sea at the island's edge, is what makes it read as a drowned valley.
 */
export const MILFORD_FIORD: CellRect = { minX: 27, maxX: 32, minY: 242, maxY: 256 }

function rectContains(rect: CellRect, x: number, y: number): boolean {
  return x >= rect.minX && x <= rect.maxX && y >= rect.minY && y <= rect.maxY
}

function spanContains(spans: readonly RowSpan[], x: number, y: number): boolean {
  const row = spans.find((span) => span.y === y)
  return row !== undefined && x >= row.minX && x <= row.maxX
}

export function isBridgeCorridor(x: number, y: number): boolean {
  return rectContains(BRIDGE_CORRIDOR, x, y)
}

export function isNorthIslandLand(x: number, y: number): boolean {
  return spanContains(NORTH_ISLAND_SPANS, x, y)
}

export function isSouthIslandLand(x: number, y: number): boolean {
  return spanContains(SOUTH_ISLAND_SPANS, x, y)
}

/**
 * Rolling hill country — the reason this map stopped reading as a table top.
 *
 * The islands' interiors were a single flat plate: every buildable cell sat at
 * exactly `groundSurfaceY`, so New Zealand's defining landform — soft, endless,
 * rounded green downs — could not exist. Real vertex relief under buildable
 * cells is not an option: `BuildPreviewController`, `RoadDrawController` and
 * every placed-object renderer anchor to that one constant height, so a hill
 * under a ride would leave the ride hanging in the air.
 *
 * So the relief goes where nothing is ever placed. These fields are carved out
 * of the buildable interior and classified `background`, exactly as the Aoraki
 * range and the Rotorua basin already are; the world factory then draws real
 * displaced, flat-shaded terrain on them. The park keeps a flat playfield, and
 * the country around it finally has shape.
 *
 * Fields are ellipses in cell space, not rectangles — a rectangular hill reads
 * as a plinth from the game camera no matter how it is shaded.
 */
export interface HillField {
  /** Centre, in cell coordinates. */
  cx: number
  cy: number
  /** Radii in cells. */
  rx: number
  ry: number
  /** Crest height above `groundSurfaceY`, in world units. */
  peak: number
  /**
   * Knoll frequency. Tuned against the field's own size: at 0.12 a single
   * wavelength was wider than the whole field, so what came out was one smooth
   * swell instead of hill country. Around 0.3 puts two or three summits across
   * a field, which is what makes the ground read as rolling.
   */
  grain: number
}

/**
 * Placed to fill the empty middle distance, never to squeeze the park.
 *
 * Deliberately clear of: the preset park and its road loop (x 37–65, y 188–201),
 * the entrance stem, the paddock the e2e spec fences (x 34–38, y 162–166), the
 * bridge corridor, and every existing protected zone and inland water body.
 */
export const HILL_FIELDS: readonly HillField[] = [
  // — South Island —
  /** Marlborough downs, first thing seen looking north from the park. */
  { cx: 38, cy: 152, rx: 8, ry: 6, peak: 10.5, grain: 0.3 },
  /** Canterbury foothills east of the park, catching the afternoon sun. */
  { cx: 55, cy: 174, rx: 7, ry: 7, peak: 8.8, grain: 0.32 },
  /** West coast downs, stepping up toward the Alps. */
  { cx: 24, cy: 177, rx: 7, ry: 9, peak: 12.0, grain: 0.27 },
  /** Southern uplands between Tekapo and the fiord. */
  { cx: 44, cy: 247, rx: 7, ry: 8, peak: 11.0, grain: 0.29 },
  /** Catlins knolls on the narrow southern tail. */
  { cx: 38, cy: 272, rx: 6, ry: 7, peak: 11.5, grain: 0.34 },

  // — North Island —
  /** Northland ridges on the thin northern peninsula. */
  { cx: 40, cy: 30, rx: 6, ry: 9, peak: 9.6, grain: 0.33 },
  /** Kaimai range, screening the geothermal basin from the coast. */
  { cx: 51, cy: 57, rx: 8, ry: 9, peak: 8.2, grain: 0.28 },
  /** Waikato downs — the island's wide green belly. */
  { cx: 27, cy: 93, rx: 9, ry: 11, peak: 10.2, grain: 0.26 },
  /** Taranaki shoulder on the south-west shore. */
  { cx: 22, cy: 112, rx: 6, ry: 7, peak: 9.0, grain: 0.31 },
]

/** Normalised elliptical distance from a field's centre, in cell space. */
function fieldDistance(field: HillField, x: number, y: number): number {
  const dx = (x - field.cx) / field.rx
  const dy = (y - field.cy) / field.ry
  return Math.hypot(dx, dy)
}

/**
 * Cells inside a hill field.
 *
 * The boundary carries a small deterministic wobble so the downs meet the flat
 * pasture along a ragged natural line rather than a drawn ellipse.
 */
export function isHillCountry(x: number, y: number): boolean {
  if (!isNorthIslandLand(x, y) && !isSouthIslandLand(x, y)) return false
  for (const field of HILL_FIELDS) {
    // The wobble may only ever push the boundary *outward*. A wobble that could
    // also pull it in would leave a fringe of cells still lifted by
    // `hillHeightAt` but classified buildable, and a ride placed there — pinned
    // to the flat `groundSurfaceY` like everything else — would sink into the
    // slope. Widening is free; narrowing is a bug.
    const wobble =
      1 + (1 + Math.sin(x * 0.9 + y * 0.53)) * 0.05 + (1 + Math.sin(y * 0.31 - x * 0.17)) * 0.04
    if (fieldDistance(field, x, y) <= wobble) return true
  }
  return false
}

/** Two incommensurate waves; used as cheap deterministic smooth noise. */
function knollWave(x: number, z: number, frequency: number, phase: number): number {
  return (
    Math.sin(x * frequency + phase) * Math.cos(z * frequency * 0.83 + phase * 1.7) +
    Math.sin(z * frequency * 1.37 - phase * 0.6) * 0.7
  )
}

/**
 * Ground height above `groundSurfaceY` at a world-space point.
 *
 * A field is a wide dome, `(1 - d²)^1.5`, with three octaves of knolls riding
 * on it under the same mask. The exponent matters: at `d = 1` both the dome and
 * its slope reach zero, so the downs melt into the surrounding flat plate with
 * no seam and no rim to catch the light. Fields add rather than max, so
 * overlapping ones merge into one continuous ridge line.
 *
 * Returns 0 everywhere outside hill country, which is what makes it safe to
 * call for scenery placement anywhere on the map.
 */
export function hillHeightAt(worldX: number, worldZ: number): number {
  const cellX = (worldX - ORIGIN_WORLD_X) / CELL_SIZE - 0.5
  const cellY = (worldZ - ORIGIN_WORLD_Z) / CELL_SIZE - 0.5
  let height = 0
  for (const field of HILL_FIELDS) {
    const d = fieldDistance(field, cellX, cellY)
    if (d >= 1) continue
    const mask = (1 - d * d) ** 1.5
    const knollMask = (1 - d * d) ** 2
    // Two octaves only. A third at 4.7× grain has a wavelength shorter than the
    // two-world-unit vertex spacing the downs mesh samples at, so it could not
    // be resolved — it only added aliasing along the facet edges.
    const knolls =
      knollWave(worldX, worldZ, field.grain, field.cx) * 0.34 +
      knollWave(worldX, worldZ, field.grain * 2.1, field.cy) * 0.15
    height += field.peak * (mask * 0.7 + knollMask * knolls * 0.62)
  }
  return Math.max(0, height)
}

function rectCells(rect: CellRect, keep: (x: number, y: number) => boolean): GridCoordinate[] {
  const cells: GridCoordinate[] = []
  for (let y = rect.minY; y <= rect.maxY; y += 1) {
    for (let x = rect.minX; x <= rect.maxX; x += 1) {
      if (keep(x, y)) cells.push({ x, y })
    }
  }
  return cells
}

const onNorth = (x: number, y: number) => isNorthIslandLand(x, y)
const onSouth = (x: number, y: number) => isSouthIslandLand(x, y)

/**
 * Terrain regions, each already clipped to the land it sits on.
 *
 * The clipping matters: a protected rectangle that spilled past the coast would
 * claim sea cells and quietly shrink the buildable count the ratio check reads.
 */
export const NEW_ZEALAND_TERRAIN = {
  aorakiRange: rectCells(AORAKI_RANGE, onSouth),
  rotoruaPools: rectCells(ROTORUA_POOLS, onNorth),
  glowwormGrotto: rectCells(GLOWWORM_GROTTO, onNorth),
  aucklandHarbour: rectCells(AUCKLAND_HARBOUR, onNorth),
  lakeTekapo: rectCells(LAKE_TEKAPO, onSouth),
  milfordFiord: rectCells(MILFORD_FIORD, onSouth),
} as const

const PROTECTED_LOOKUP: ReadonlyArray<readonly [CellRect, (x: number, y: number) => boolean]> = [
  [AORAKI_RANGE, onSouth],
  [ROTORUA_POOLS, onNorth],
  [GLOWWORM_GROTTO, onNorth],
  [AUCKLAND_HARBOUR, onNorth],
]

const INLAND_WATER_LOOKUP: ReadonlyArray<readonly [CellRect, (x: number, y: number) => boolean]> = [
  [LAKE_TEKAPO, onSouth],
  [MILFORD_FIORD, onSouth],
]

export type NewZealandTerrainKind = 'buildable' | 'background' | 'water' | 'protected'

function isOpenLand(x: number, y: number): boolean {
  if (isBridgeCorridor(x, y)) return true
  for (const [rect, onLand] of INLAND_WATER_LOOKUP) {
    if (rectContains(rect, x, y) && onLand(x, y)) return false
  }
  return isNorthIslandLand(x, y) || isSouthIslandLand(x, y)
}

/**
 * The one-cell shore ring, derived rather than authored.
 *
 * Every land cell on these islands would otherwise be buildable, which leaves
 * the scene nowhere to stand a tree: background planting on a buildable cell
 * clips the moment the player puts a ride there. Reserving the cells that touch
 * water gives the coast, the lake shore and the fiord walls somewhere to grow,
 * and it happens to match how a real park behaves — you do not build on the
 * beach.
 *
 * Adjacency is 4-neighbour on purpose. An 8-neighbour ring eats diagonally into
 * the corners of the buildable belly and, more importantly, is far harder to
 * lay a road along without tripping over it.
 */
export function isCoastalFringe(x: number, y: number): boolean {
  if (!isOpenLand(x, y)) return false
  // The bridge corridor is water on both flanks by construction. Fringing it —
  // or the island cells it lands on — would wall the North Island back off,
  // which is the exact failure the corridor exists to avoid.
  if (isBridgeCorridor(x, y)) return false
  for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
      if (isBridgeCorridor(x + offsetX, y + offsetY)) return false
    }
  }
  for (const [neighborX, neighborY] of [
    [x + 1, y],
    [x - 1, y],
    [x, y + 1],
    [x, y - 1],
  ] as const) {
    if (!isOpenLand(neighborX, neighborY)) return true
  }
  return false
}

/**
 * Single classifier for every cell on the map.
 *
 * Priority runs bridge corridor → inland water → protected → land (shore ring and hill
 * country first) → open sea, and the
 * theme pack emits one override per non-buildable cell. Deriving both the
 * overrides and the scene from this one function is what keeps the drawn
 * coastline and the buildable coastline from drifting apart.
 */
export function classifyCell(x: number, y: number): NewZealandTerrainKind {
  if (isBridgeCorridor(x, y)) return 'buildable'
  for (const [rect, onLand] of INLAND_WATER_LOOKUP) {
    if (rectContains(rect, x, y) && onLand(x, y)) return 'water'
  }
  for (const [rect, onLand] of PROTECTED_LOOKUP) {
    if (rectContains(rect, x, y) && onLand(x, y)) return 'protected'
  }
  if (isNorthIslandLand(x, y) || isSouthIslandLand(x, y)) {
    if (isCoastalFringe(x, y)) return 'background'
    // Hill country is scenery, not a building site: the relief drawn on it only
    // works because nothing is ever anchored to the flat height there.
    return isHillCountry(x, y) ? 'background' : 'buildable'
  }
  return 'water'
}

/** Every non-buildable cell, exactly once — the validator rejects duplicates. */
export function createTerrainOverrides(): ReadonlyArray<{
  coordinate: GridCoordinate
  terrain: Exclude<NewZealandTerrainKind, 'buildable'>
}> {
  const overrides: Array<{
    coordinate: GridCoordinate
    terrain: Exclude<NewZealandTerrainKind, 'buildable'>
  }> = []
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      const terrain = classifyCell(x, y)
      if (terrain === 'buildable') continue
      overrides.push({ coordinate: { x, y }, terrain })
    }
  }
  return overrides
}

/**
 * Grows a span table outward by `cells` on all four sides.
 *
 * The world factory stacks the same island outline three times — land, then a
 * beach ring, then a shallows ring — so the two-unit staircase the grid forces
 * on the coast is buried under sand and surf instead of being the silhouette.
 */
export function expandSpans(spans: readonly RowSpan[], cells: number): RowSpan[] {
  if (cells <= 0) return [...spans]
  const byRow = new Map<number, RowSpan>()
  for (const span of spans) {
    for (let offset = -cells; offset <= cells; offset += 1) {
      const y = span.y + offset
      // Rows added above and below the island taper in, so the ring wraps the
      // tips as a curve rather than squaring them off.
      const taper = cells - Math.abs(offset)
      const minX = span.minX - taper
      const maxX = span.maxX + taper
      const existing = byRow.get(y)
      if (!existing) byRow.set(y, { y, minX, maxX })
      else
        byRow.set(y, {
          y,
          minX: Math.min(existing.minX, minX),
          maxX: Math.max(existing.maxX, maxX),
        })
    }
  }
  return [...byRow.values()].sort((a, b) => a.y - b.y)
}

/**
 * Staircase outline of a span table, in world space, wound counter-clockwise.
 *
 * Walks the right-hand coast from north to south, then back up the left, hugging
 * cell edges so the polygon lands exactly on the grid lines the player builds
 * against.
 */
export function islandOutline(spans: readonly RowSpan[]): Array<[number, number]> {
  const ordered = [...spans].sort((a, b) => a.y - b.y)
  const points: Array<[number, number]> = []
  const leftEdge = (x: number) => ORIGIN_WORLD_X + x * CELL_SIZE
  const rightEdge = (x: number) => ORIGIN_WORLD_X + (x + 1) * CELL_SIZE
  const topEdge = (y: number) => ORIGIN_WORLD_Z + y * CELL_SIZE
  const bottomEdge = (y: number) => ORIGIN_WORLD_Z + (y + 1) * CELL_SIZE

  for (const span of ordered) {
    points.push([rightEdge(span.maxX), topEdge(span.y)], [rightEdge(span.maxX), bottomEdge(span.y)])
  }
  for (const span of [...ordered].reverse()) {
    points.push([leftEdge(span.minX), bottomEdge(span.y)], [leftEdge(span.minX), topEdge(span.y)])
  }
  return points
}

/** Centre of a cell rectangle in world space, for placing landmarks on it. */
export function rectCenter(rect: CellRect): { x: number; z: number } {
  const min = cellCenter(rect.minX, rect.minY)
  const max = cellCenter(rect.maxX, rect.maxY)
  return { x: (min.x + max.x) / 2, z: (min.z + max.z) / 2 }
}
