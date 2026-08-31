import * as THREE from 'three'

import {
  BALLOON_ENVELOPE_GORE_COUNT,
  BALLOON_PALETTES,
  balloonEnvelopeColor,
  balloonPaletteIndexForSeed,
  type BalloonPalette,
} from '../../rendering/facilities/balloonPalettes'

/**
 * Egypt's far-background hot air balloon flock — the "Cappadocia sky full of
 * balloons" ambience called for by
 * docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §9.1 item 2b.
 *
 * This is deliberately a standalone, dependency-free builder against the
 * facility side of the game: it reuses the shared palette module
 * (`balloonPalettes.ts`) so the flock and the player-buildable hot air
 * balloon facility share one colour world, but it does not import anything
 * from `PlacedFacilityRenderer` — the flock's envelope geometry is its own,
 * much coarser, far-layer simplification (建模视觉升级实施计划 §4.2 远景省略
 * 细节规则), built once here and never touched by the facility renderer.
 */

export interface EgyptBalloonFlock {
  root: THREE.Group
  /** Advances the flock's slow drift/bob; deterministic and periodic. */
  update(elapsedGameSeconds: number): void
}

interface BalloonPlacement {
  readonly x: number
  readonly z: number
  /** World Y of the basket — the balloon's cruising altitude. */
  readonly baseY: number
  readonly envelopeRadius: number
  readonly envelopeHeight: number
}

/**
 * Eleven balloons, every one anchored at z <= -50 — at least 6 world units
 * past the map's buildable half-depth (44, see `EGYPT_THEME.world.mapGrid`)
 * — so the whole flock sits over the far-bank/outer-desert backdrop behind
 * the pyramids and dunes, never above ground the player can build on. The
 * drift amplitude in `update` (<= 3.2 world units) leaves that boundary a
 * wide margin. Altitude and envelope size both grow with distance so the
 * flock reads as scattered across depth rather than pasted on one plane.
 */
const BALLOON_FLOCK_PLACEMENTS: readonly BalloonPlacement[] = [
  { x: -58, z: -52, baseY: 24, envelopeRadius: 2.6, envelopeHeight: 5.2 },
  { x: -38, z: -64, baseY: 30, envelopeRadius: 2.2, envelopeHeight: 4.6 },
  { x: -20, z: -50, baseY: 22, envelopeRadius: 2.8, envelopeHeight: 5.6 },
  { x: -4, z: -70, baseY: 34, envelopeRadius: 2.0, envelopeHeight: 4.2 },
  { x: 14, z: -54, baseY: 26, envelopeRadius: 2.6, envelopeHeight: 5.2 },
  { x: 30, z: -68, baseY: 32, envelopeRadius: 2.3, envelopeHeight: 4.8 },
  { x: 48, z: -50, baseY: 24, envelopeRadius: 2.7, envelopeHeight: 5.4 },
  { x: 60, z: -62, baseY: 30, envelopeRadius: 2.1, envelopeHeight: 4.4 },
  { x: -46, z: -80, baseY: 38, envelopeRadius: 1.8, envelopeHeight: 3.8 },
  { x: 8, z: -86, baseY: 40, envelopeRadius: 1.7, envelopeHeight: 3.6 },
  { x: 40, z: -82, baseY: 37, envelopeRadius: 1.9, envelopeHeight: 4.0 },
]

/**
 * A handful of control points and no in-between subdivision: the far layer
 * omits the fine ring resolution the buildable facility's own balloon uses,
 * per the near/mid/far layering rule. The silhouette (narrow neck, wide
 * bulge, tapered crown) survives; only the smoothness of the curve is cut.
 */
const ENVELOPE_PROFILE: ReadonlyArray<readonly [radiusFraction: number, heightFraction: number]> = [
  [0, 0],
  [0.4, 0.18],
  [0.92, 0.52],
  [0.7, 0.82],
  [0.24, 0.97],
  [0, 1],
]

/** One radial segment per gore — the coarsest split that still lines colour
 * boundaries up with geometry edges instead of cutting through a face. */
const ENVELOPE_RADIAL_SEGMENTS = BALLOON_ENVELOPE_GORE_COUNT

const BASKET_HALF_HEIGHT = 0.25

/**
 * Bakes a palette into a non-indexed envelope's `color` attribute, one flat
 * colour per triangle, classified by each triangle's own centroid (height
 * fraction + gore angle) rather than by shared vertices — an indexed lathe's
 * seam vertices are shared between neighbouring faces, which would smear
 * every pattern edge into a gradient if painted per-vertex instead.
 */
function paintEnvelope(
  geometry: THREE.BufferGeometry,
  palette: BalloonPalette,
  envelopeHeight: number,
): void {
  const position = geometry.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  const color = new THREE.Color()

  for (let start = 0; start + 2 < position.count; start += 3) {
    let centroidX = 0
    let centroidY = 0
    let centroidZ = 0
    for (let corner = 0; corner < 3; corner += 1) {
      centroidX += position.getX(start + corner)
      centroidY += position.getY(start + corner)
      centroidZ += position.getZ(start + corner)
    }
    centroidX /= 3
    centroidY /= 3
    centroidZ /= 3

    const heightFraction = envelopeHeight > 0 ? centroidY / envelopeHeight : 0
    const turn = Math.atan2(centroidX, centroidZ) / (Math.PI * 2)
    const goreIndex = Math.floor((((turn % 1) + 1) % 1) * ENVELOPE_RADIAL_SEGMENTS)
    balloonEnvelopeColor(palette, heightFraction, goreIndex, ENVELOPE_RADIAL_SEGMENTS, color)

    for (let corner = 0; corner < 3; corner += 1) {
      colors[(start + corner) * 3] = color.r
      colors[(start + corner) * 3 + 1] = color.g
      colors[(start + corner) * 3 + 2] = color.b
    }
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

function createEnvelopeGeometry(
  radius: number,
  height: number,
  palette: BalloonPalette,
): THREE.BufferGeometry {
  const profile = ENVELOPE_PROFILE.map(([r, h]) => new THREE.Vector2(r * radius, h * height))
  const geometry = new THREE.LatheGeometry(profile, ENVELOPE_RADIAL_SEGMENTS).toNonIndexed()
  paintEnvelope(geometry, palette, height)
  return geometry
}

interface DriftingBalloon {
  readonly root: THREE.Group
  readonly baseX: number
  readonly baseY: number
  readonly baseZ: number
  /** Per-balloon phase offset so eleven balloons never move in lockstep. */
  readonly phase: number
}

export function createEgyptBalloonFlock(): EgyptBalloonFlock {
  const root = new THREE.Group()
  root.name = '背景热气球群'

  // One shared, vertex-coloured material for every envelope in the flock —
  // the palette lives entirely in each geometry's baked `color` attribute,
  // so ten-odd balloons cost one material instead of one each. Likewise one
  // shared basket geometry/material; only the envelope geometry is unique
  // per balloon (it carries that balloon's colours).
  const envelopeMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
  })
  const basketGeometry = new THREE.BoxGeometry(0.62, BASKET_HALF_HEIGHT * 2, 0.62)
  const basketMaterial = new THREE.MeshStandardMaterial({ color: 0x5c4630, roughness: 0.92 })

  const balloons: DriftingBalloon[] = BALLOON_FLOCK_PLACEMENTS.map((placement, index) => {
    // Deterministic hash off a stable per-balloon seed, never `Math.random` —
    // the project's standing rule for anything that must render identically
    // across saves/reloads (see balloonPalettes.ts's own doc comment).
    const palette = BALLOON_PALETTES[balloonPaletteIndexForSeed(`egypt-balloon-flock-${index}`)]!

    const balloonRoot = new THREE.Group()
    balloonRoot.userData.isBackgroundBalloon = true

    const envelope = new THREE.Mesh(
      createEnvelopeGeometry(placement.envelopeRadius, placement.envelopeHeight, palette),
      envelopeMaterial,
    )
    envelope.position.y = BASKET_HALF_HEIGHT
    envelope.userData.skipShadow = true

    const basket = new THREE.Mesh(basketGeometry, basketMaterial)
    basket.userData.skipShadow = true

    balloonRoot.add(envelope, basket)
    balloonRoot.position.set(placement.x, placement.baseY, placement.z)
    root.add(balloonRoot)

    return {
      root: balloonRoot,
      baseX: placement.x,
      baseY: placement.baseY,
      baseZ: placement.z,
      phase: index * 0.9,
    }
  })

  return {
    root,
    update(elapsedGameSeconds) {
      for (const balloon of balloons) {
        const sway = Math.sin(elapsedGameSeconds * 0.07 + balloon.phase) * 3.2
        const drift = Math.cos(elapsedGameSeconds * 0.05 + balloon.phase * 1.3) * 2.4
        const bob = Math.sin(elapsedGameSeconds * 0.15 + balloon.phase * 1.7) * 0.9
        balloon.root.position.set(balloon.baseX + sway, balloon.baseY + bob, balloon.baseZ + drift)
        balloon.root.rotation.y = Math.sin(elapsedGameSeconds * 0.1 + balloon.phase) * 0.15
      }
    },
  }
}
