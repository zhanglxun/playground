import type { GridCoordinate } from '../../domain/world/MapGrid'
import { CELL_SIZE, MAP_HEIGHT, MAP_WIDTH, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'
import { LAKES, lakeAtCell } from './newZealandLakes'
import { RANGE_PROTECTED_HEIGHT, rangeHeightAt } from './newZealandRange'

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

export { CELL_SIZE, MAP_HEIGHT, MAP_WIDTH, ORIGIN_WORLD_X, ORIGIN_WORLD_Z }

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

/** One control point in an island's coastline profile: where the west and east
 * shores sit on this row, in cells. */
interface ProfilePoint {
  /** Row index. */
  y: number
  minX: number
  maxX: number
}

function interpolateProfile(
  points: readonly ProfilePoint[],
  y: number,
): { minX: number; maxX: number } {
  const first = points[0]!
  const last = points[points.length - 1]!
  if (y <= first.y) return { minX: first.minX, maxX: first.maxX }
  if (y >= last.y) return { minX: last.minX, maxX: last.maxX }
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index]!
    const b = points[index + 1]!
    if (y < a.y || y > b.y) continue
    const t = (y - a.y) / (b.y - a.y)
    // Smoothstep rather than linear: control points read as gentle headlands
    // and bays instead of sharp kinks in the coast.
    const s = t * t * (3 - 2 * t)
    return {
      minX: a.minX + (b.minX - a.minX) * s,
      maxX: a.maxX + (b.maxX - a.maxX) * s,
    }
  }
  return { minX: last.minX, maxX: last.maxX }
}

/** Small deterministic per-row wobble so the coast reads as jagged bays and
 * headlands rather than a smooth balloon. Two incommensurate frequencies keep
 * it from ever repeating into a visible ripple pattern. */
function coastWobble(y: number, salt: number): number {
  return Math.sin(y * 0.71 + salt) * 0.7 + Math.sin(y * 0.29 + salt * 2.3) * 1.5
}

function generateIslandSpans(points: readonly ProfilePoint[], salt: number): RowSpan[] {
  const minY = points[0]!.y
  const maxY = points[points.length - 1]!.y
  const spans: RowSpan[] = []
  for (let y = minY; y <= maxY; y += 1) {
    const { minX: west, maxX: east } = interpolateProfile(points, y)
    const wobble = coastWobble(y, salt) * 0.6
    // The two shores wobble independently: a symmetric wobble would keep the
    // island's centreline dead straight and its width oscillating like a spring.
    const wobbleEast = coastWobble(y + 41, salt + 3) * 0.6
    const minX = Math.max(0, Math.round(west - wobble))
    const maxX = Math.min(MAP_WIDTH - 1, Math.round(east + wobbleEast))
    spans.push({ y, minX: Math.min(minX, maxX - 2), maxX })
  }
  return spans
}

/**
 * North Island, tip to tip. The bulk lies east of the old profile — the west
 * coast (Auckland, Waitomo, Taranaki) is exactly where it always was — and the
 * far north bends east toward a Coromandel-style tail, so the country stops being
 * a vertical tube. Narrows to a Wellington neck at the strait.
 */
const NORTH_ISLAND_PROFILE: readonly ProfilePoint[] = [
  { y: 22, minX: 60, maxX: 70 },
  { y: 30, minX: 54, maxX: 68 },
  { y: 40, minX: 40, maxX: 66 },
  { y: 46, minX: 22, maxX: 68 },
  { y: 50, minX: 19, maxX: 72 },
  { y: 66, minX: 9, maxX: 78 },
  { y: 80, minX: 12, maxX: 86 },
  { y: 96, minX: 18, maxX: 80 },
  { y: 110, minX: 19, maxX: 70 },
  { y: 122, minX: 24, maxX: 52 },
  { y: 132, minX: 28, maxX: 40 },
]

/**
 * South Island: the west coast (Alps, Fiordland) is unchanged, while the east
 * opens out into a broad Canterbury-style plain — which is where the park sits and
 * where the player has room to build. The south tail bends west toward Fiordland.
 */
const SOUTH_ISLAND_PROFILE: readonly ProfilePoint[] = [
  { y: 143, minX: 31, maxX: 50 },
  { y: 158, minX: 24, maxX: 70 },
  { y: 172, minX: 21, maxX: 86 },
  { y: 188, minX: 19, maxX: 96 },
  { y: 206, minX: 20, maxX: 90 },
  { y: 224, minX: 23, maxX: 76 },
  { y: 242, minX: 28, maxX: 64 },
  { y: 260, minX: 28, maxX: 52 },
  { y: 272, minX: 22, maxX: 42 },
  { y: 284, minX: 12, maxX: 26 },
]

export const NORTH_ISLAND_SPANS: readonly RowSpan[] = generateIslandSpans(NORTH_ISLAND_PROFILE, 1)

export const SOUTH_ISLAND_SPANS: readonly RowSpan[] = generateIslandSpans(SOUTH_ISLAND_PROFILE, 7)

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
export const AORAKI_RANGE: CellRect = { minX: 22, maxX: 36, minY: 198, maxY: 214 }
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
export const AUCKLAND_HARBOUR: CellRect = { minX: 22, maxX: 28, minY: 50, maxY: 56 }
/** Lake Tekapo — dark-sky country inland of the Alps, and the South Island
 * exploration site. */
export const LAKE_TEKAPO: CellRect = { minX: 46, maxX: 69, minY: 224, maxY: 233 }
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
  { cx: 38, cy: 152, rx: 8, ry: 6, peak: 14.2, grain: 0.3 },
  /** Kaikōura foothills on the north-east shoulder. */
  { cx: 62, cy: 150, rx: 6, ry: 5, peak: 14.5, grain: 0.32 },
  /** Canterbury foothills east of the park, catching the afternoon sun. */
  { cx: 55, cy: 174, rx: 7, ry: 7, peak: 12, grain: 0.32 },
  /** Downs on the eastern plain, giving the flat country a horizon. */
  { cx: 78, cy: 166, rx: 8, ry: 7, peak: 17, grain: 0.3 },
  /** Banks Peninsula: the one big hump on the east coast. */
  { cx: 86, cy: 208, rx: 7, ry: 8, peak: 21, grain: 0.28 },
  /** Catlins knolls on the narrow south-western tail. */
  { cx: 20, cy: 281, rx: 5, ry: 4, peak: 13.5, grain: 0.34 },

  // — North Island —
  /** Coromandel-style ridges on the north-eastern tail. */
  { cx: 60, cy: 32, rx: 6, ry: 9, peak: 13, grain: 0.33 },
  /** Kaimai range, screening the geothermal basin from the coast. */
  { cx: 51, cy: 57, rx: 8, ry: 9, peak: 11, grain: 0.28 },
  /** Bay of Plenty ranges on the east coast. */
  { cx: 72, cy: 66, rx: 6, ry: 8, peak: 15, grain: 0.3 },
  /** Waikato downs — the island's wide green belly. */
  { cx: 27, cy: 93, rx: 9, ry: 11, peak: 13.8, grain: 0.26 },
  /** East Cape hills, the North Island's wild eastern edge. */
  { cx: 75, cy: 95, rx: 7, ry: 8, peak: 17, grain: 0.28 },
  /** Taranaki shoulder on the south-west shore. */
  { cx: 22, cy: 112, rx: 6, ry: 7, peak: 12.2, grain: 0.31 },
  /** Hawke's Bay hills, closing the island toward the strait. */
  { cx: 58, cy: 114, rx: 5, ry: 5, peak: 12, grain: 0.32 },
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
  aorakiRange: rangeCells(),
  rotoruaPools: rectCells(ROTORUA_POOLS, onNorth),
  glowwormGrotto: rectCells(GLOWWORM_GROTTO, onNorth),
  aucklandHarbour: rectCells(AUCKLAND_HARBOUR, onNorth),
  lakeTekapo: lakeCells('lake-tekapo'),
  lakePukaki: lakeCells('lake-pukaki'),
  lakeWanaka: lakeCells('lake-wanaka'),
  lakeWakatipu: lakeCells('lake-wakatipu'),
  milfordFiord: rectCells(MILFORD_FIORD, onSouth),
} as const

/**
 * Is this cell under the Southern Alps?
 *
 * Derived from the ridge height field rather than from a rectangle, so the
 * protected ground is exactly the mountain the player can see. Tested at the cell
 * centre and its four corners: a cell the foot only grazes is still a cell
 * whose corner the mesh lifts off the plate, and a ride placed there would sink.
 */
export function isRangeCell(x: number, y: number): boolean {
  if (!isSouthIslandLand(x, y)) return false
  const centre = cellCenter(x, y)
  const half = CELL_SIZE / 2
  for (const [dx, dz] of [
    [0, 0],
    [-half, -half],
    [half, -half],
    [-half, half],
    [half, half],
  ] as const) {
    if (rangeHeightAt(centre.x + dx, centre.z + dz) > RANGE_PROTECTED_HEIGHT) return true
  }
  return false
}

function rangeCells(): GridCoordinate[] {
  const cells: GridCoordinate[] = []
  // The range lives on the South Island's west side; scanning the bounding rows
  // of the ridge is enough and keeps module load cheap.
  for (let y = 150; y <= 280; y += 1) {
    for (let x = 0; x <= 60; x += 1) {
      // The fiord slot cuts through the range's southern end; water outranks it.
      if (isInlandWater(x, y)) continue
      if (isRangeCell(x, y)) cells.push({ x, y })
    }
  }
  return cells
}

const PROTECTED_LOOKUP: ReadonlyArray<readonly [CellRect, (x: number, y: number) => boolean]> = [
  [ROTORUA_POOLS, onNorth],
  [GLOWWORM_GROTTO, onNorth],
  [AUCKLAND_HARBOUR, onNorth],
]

/** Lake outlines and the fiord slot: every inland water body on the South Island. */
export function isInlandWater(x: number, y: number): boolean {
  if (rectContains(MILFORD_FIORD, x, y) && onSouth(x, y)) return true
  return isSouthIslandLand(x, y) && lakeAtCell(x, y) !== undefined
}

function lakeCells(id: string): GridCoordinate[] {
  const cells: GridCoordinate[] = []
  const lake = LAKES.find((entry) => entry.id === id)
  if (!lake) return cells
  for (let y = 150; y <= 290; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      if (isSouthIslandLand(x, y) && lakeAtCell(x, y)?.id === id) cells.push({ x, y })
    }
  }
  return cells
}

export type NewZealandTerrainKind = 'buildable' | 'background' | 'water' | 'protected'

function isOpenLand(x: number, y: number): boolean {
  if (isBridgeCorridor(x, y)) return true
  if (isInlandWater(x, y)) return false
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
  if (isInlandWater(x, y)) return 'water'
  for (const [rect, onLand] of PROTECTED_LOOKUP) {
    if (rectContains(rect, x, y) && onLand(x, y)) return 'protected'
  }
  if (isRangeCell(x, y)) return 'protected'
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
