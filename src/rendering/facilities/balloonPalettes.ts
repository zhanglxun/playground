import * as THREE from 'three'

/**
 * Hot air balloon envelope colour schemes, modelled on Cappadocia reference
 * photography (solid gores, horizontal bands, chequerboards, a pure rainbow,
 * and plain envelopes wearing a single contrasting belt).
 *
 * This module is deliberately dependency-free apart from three.js itself: the
 * planned Egypt background balloon flock (《建模视觉升级实施计划》 §7) has to
 * reuse the exact same palettes without dragging in `PlacedFacilityRenderer`
 * and the whole facility-rendering stack. Keep it that way — pure data plus
 * pure colour maths, no scene/geometry/game imports.
 *
 * See docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §9 (items 2a/4).
 */

export type BalloonPatternKind =
  /** Vertical gores alternating between exactly two colours. */
  | 'vertical-gores-duo'
  /** Vertical gores cycling through a multi-colour list. */
  | 'vertical-gores-multi'
  /** Horizontal stripes stacked from the neck to the crown. */
  | 'horizontal-bands'
  /** Gore index + band index parity, i.e. a chequerboard. */
  | 'checker'
  /** A smooth bottom-to-crown sweep through the colour stops. */
  | 'rainbow-gradient'
  /**
   * A single base colour with a contrasting belt around the widest part, and
   * (when a third colour is given) a contrasting crown cap.
   */
  | 'solid-with-belt'

export interface BalloonPalette {
  id: string
  patternKind: BalloonPatternKind
  /** Pattern-dependent colour list, always at least one entry. */
  colors: readonly number[]
}

/** Vertical gore count the gore-based patterns are drawn against. */
export const BALLOON_ENVELOPE_GORE_COUNT = 8
/** Horizontal band count the band/checker patterns are drawn against. */
export const BALLOON_ENVELOPE_BAND_COUNT = 6

/**
 * Seven schemes, spanning the five pattern families seen in the reference
 * photos. Order is load-bearing only in that `pickBalloonPalette` hashes into
 * it — inserting in the middle re-rolls every existing balloon's colours, so
 * append rather than insert.
 */
export const BALLOON_PALETTES: readonly BalloonPalette[] = [
  {
    // The original hand-built envelope colours, kept as one of the seven so
    // existing screenshots still have a match in the set.
    id: 'cappadocia-sunrise',
    patternKind: 'vertical-gores-duo',
    colors: [0xd9a840, 0xc9532f],
  },
  {
    id: 'desert-rose',
    patternKind: 'vertical-gores-multi',
    colors: [0xe0556b, 0xf2a25c, 0xf7dc8a, 0xe08a4b, 0xc94f7c, 0xfaeed2],
  },
  {
    id: 'nile-bands',
    patternKind: 'horizontal-bands',
    colors: [0x1f4f74, 0xf4f0e2, 0x2f7fb0, 0xf0b429, 0xf4f0e2, 0x2f7fb0],
  },
  {
    id: 'chequered-cream',
    patternKind: 'checker',
    colors: [0xe8443c, 0xf6f1e2],
  },
  {
    id: 'pure-rainbow',
    patternKind: 'rainbow-gradient',
    colors: [0xe23b3b, 0xf07f2c, 0xf5c831, 0x4fb356, 0x2f7fd1, 0x4a4bb5, 0x8f4bc4],
  },
  {
    id: 'ivory-red-belt',
    patternKind: 'solid-with-belt',
    colors: [0xf3ecdc, 0xd2372f, 0xd2372f],
  },
  {
    id: 'lagoon-gold-belt',
    patternKind: 'solid-with-belt',
    colors: [0x1d6f75, 0xf0b429],
  },
]

/** Height range (0 = neck, 1 = crown) covered by a `solid-with-belt` belt. */
const BELT_RANGE: readonly [number, number] = [0.28, 0.42]
/** Height above which a `solid-with-belt` third colour caps the crown. */
const CROWN_CAP_START = 0.86

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

function colorAt(palette: BalloonPalette, index: number): number {
  const { colors } = palette
  return colors[((index % colors.length) + colors.length) % colors.length]!
}

/**
 * The colour of one point on a balloon envelope, given how far up the
 * envelope it sits and which vertical gore it belongs to.
 *
 * Pure: the same arguments always produce the same colour, so callers can
 * bake the result into a geometry's vertex colours once at build time.
 *
 * @param heightFraction 0 at the neck, 1 at the crown.
 * @param goreIndex Which vertical gore the point falls in.
 * @param goreCount How many gores the envelope is divided into.
 * @param target Optional colour to write into, to avoid per-vertex allocation.
 */
export function balloonEnvelopeColor(
  palette: BalloonPalette,
  heightFraction: number,
  goreIndex: number,
  goreCount: number = BALLOON_ENVELOPE_GORE_COUNT,
  target: THREE.Color = new THREE.Color(),
): THREE.Color {
  const height = clamp01(heightFraction)
  const bandIndex = Math.min(
    BALLOON_ENVELOPE_BAND_COUNT - 1,
    Math.floor(height * BALLOON_ENVELOPE_BAND_COUNT),
  )
  const gore = ((goreIndex % goreCount) + goreCount) % goreCount

  switch (palette.patternKind) {
    case 'vertical-gores-duo':
    case 'vertical-gores-multi':
      return target.setHex(colorAt(palette, gore))
    case 'horizontal-bands':
      return target.setHex(colorAt(palette, bandIndex))
    case 'checker':
      return target.setHex(colorAt(palette, bandIndex + gore))
    case 'rainbow-gradient': {
      const stops = palette.colors.length
      if (stops === 1) return target.setHex(colorAt(palette, 0))
      // Sweep the stops bottom-to-crown, blending between neighbours so the
      // rainbow reads as a gradient rather than six hard stripes.
      const scaled = height * (stops - 1)
      const lower = Math.min(stops - 2, Math.floor(scaled))
      const blend = clamp01(scaled - lower)
      const from = new THREE.Color(colorAt(palette, lower))
      const to = new THREE.Color(colorAt(palette, lower + 1))
      return target.copy(from).lerp(to, blend)
    }
    case 'solid-with-belt': {
      if (palette.colors.length > 2 && height >= CROWN_CAP_START) {
        return target.setHex(colorAt(palette, 2))
      }
      if (palette.colors.length > 1 && height >= BELT_RANGE[0] && height < BELT_RANGE[1]) {
        return target.setHex(colorAt(palette, 1))
      }
      return target.setHex(colorAt(palette, 0))
    }
  }
}

/**
 * djb2 hash — deterministic so a balloon keeps its colours across saves and
 * reloads. The project's standing rule for anything that must survive a save
 * round-trip: hash a stable id, never `Math.random()` (see M9's deterministic
 * scatter).
 */
export function balloonPaletteIndexForSeed(seed: string): number {
  let hash = 5381
  for (let index = 0; index < seed.length; index += 1) {
    hash = ((hash * 33) ^ seed.charCodeAt(index)) >>> 0
  }
  return hash % BALLOON_PALETTES.length
}

/** The palette a given stable id (e.g. a facility id) always resolves to. */
export function pickBalloonPalette(seed: string): BalloonPalette {
  return BALLOON_PALETTES[balloonPaletteIndexForSeed(seed)]!
}
