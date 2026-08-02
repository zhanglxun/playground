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

/** Auckland's far shore: a horizon strip, never buildable, never reachable. */
export const SKYLINE_ROWS = { minY: 0, maxY: 5 } as const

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
  lakeTekapo: rectCells(LAKE_TEKAPO, onSouth),
  milfordFiord: rectCells(MILFORD_FIORD, onSouth),
} as const

const PROTECTED_LOOKUP: ReadonlyArray<readonly [CellRect, (x: number, y: number) => boolean]> = [
  [AORAKI_RANGE, onSouth],
  [ROTORUA_POOLS, onNorth],
  [GLOWWORM_GROTTO, onNorth],
]

const INLAND_WATER_LOOKUP: ReadonlyArray<readonly [CellRect, (x: number, y: number) => boolean]> = [
  [LAKE_TEKAPO, onSouth],
  [MILFORD_FIORD, onSouth],
]

export type NewZealandTerrainKind = 'buildable' | 'background' | 'water' | 'protected'

function isOpenLand(x: number, y: number): boolean {
  if (y >= SKYLINE_ROWS.minY && y <= SKYLINE_ROWS.maxY) return false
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
 * Priority runs skyline → inland water → protected → land → open sea, and the
 * theme pack emits one override per non-buildable cell. Deriving both the
 * overrides and the scene from this one function is what keeps the drawn
 * coastline and the buildable coastline from drifting apart.
 */
export function classifyCell(x: number, y: number): NewZealandTerrainKind {
  if (y >= SKYLINE_ROWS.minY && y <= SKYLINE_ROWS.maxY) return 'background'
  if (isBridgeCorridor(x, y)) return 'buildable'
  for (const [rect, onLand] of INLAND_WATER_LOOKUP) {
    if (rectContains(rect, x, y) && onLand(x, y)) return 'water'
  }
  for (const [rect, onLand] of PROTECTED_LOOKUP) {
    if (rectContains(rect, x, y) && onLand(x, y)) return 'protected'
  }
  if (isNorthIslandLand(x, y) || isSouthIslandLand(x, y)) {
    return isCoastalFringe(x, y) ? 'background' : 'buildable'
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
