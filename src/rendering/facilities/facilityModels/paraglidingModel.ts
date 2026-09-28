import * as THREE from 'three'

import { WORLD_TOUR_CRUISE_Y } from '../motionProfiles'
import {
  addMesh,
  addQueueRailing,
  createFacilityModelParts,
  createFeatureGroup,
  createMaterial,
} from './facilityModelCtx'
import type {
  FacilityModelBuildInput,
  FacilityModelBuilder,
  FacilityModelParts,
} from './facilityModelTypes'

/**
 * 滑翔伞 — a paraglider soaring a figure-eight high above its launch deck.
 * See docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §3.2.
 *
 * Reworked 2026-09-01 after an admin walkthrough in the model gallery, on
 * three counts:
 *
 * 1. **The launch platform sat on the entrance tile.** At a 6×6 footprint the
 *    rock outcrop was a radius-2.1 disc centred at z≈6.5, while the entrance
 *    flag stands at (-1.0, 7.0) — the flag was literally inside the rock.
 *    The platform is now smaller and pulled well inside the footprint, the
 *    way the hot air balloon's landing pad was cut back in M11 §9.4.
 * 2. **The flight was a flat circle.** Now a `glide-soar` figure-eight that
 *    climbs, descends and banks — see `paraglidingSoarPose`.
 * 3. **The wing was a flat slab under a thicket of straight rods.** The
 *    canopy now has an elliptical planform and a real arc; the rigging is
 *    four converging risers instead of six parallel bars.
 */
export function createParaglidingModel({
  worldWidth,
  worldDepth,
  flightRange,
}: Pick<FacilityModelBuildInput, 'worldWidth' | 'worldDepth' | 'flightRange'>): FacilityModelParts {
  const parts = createFacilityModelParts('Paragliding')
  const width = worldWidth
  const depth = worldDepth
  const size = Math.min(width, depth)
  const rock = createMaterial(parts, 0x8a7a63)
  const deckWood = createMaterial(parts, 0xb5854a)
  const rail = createMaterial(parts, 0x3f5b68)
  // Launch platform. Deliberately compact and pulled inside the footprint:
  // the entrance flag stands one cell beyond the pad on +Z, and the old
  // radius-2.1 outcrop at z≈6.5 swallowed it whole. Same lesson as the
  // balloon's landing pad (M11 §9.4) — the apron must not upstage, or
  // collide with, what it serves.
  const platformZ = size * 0.28
  addMesh(parts, new THREE.CylinderGeometry(1.05, 1.45, 1.2, 8), rock, 0, 0.6, platformZ)
  const deck = createFeatureGroup(parts, 'Paragliding Launch Deck')
  addMesh(parts, new THREE.BoxGeometry(2.0, 0.14, 1.4), deckWood, 0, 1.27, platformZ, deck)
  addQueueRailing(parts, 0, platformZ + 0.78, 1.9, 0.5, rail, 4, deck, 1.31)

  const glider = new THREE.Group()
  glider.name = 'Paragliding Glider'
  parts.animatedRoot = glider
  // Explicit because the renderer's `??=` fallback only covers the inline
  // builders (see the plan §0).
  parts.followTarget = glider
  // Two scales from one number (M13 §11): 0 in the gallery keeps the
  // footprint-scale eight this wing was signed off on; in game the caller
  // passes a map-clamped range and the glider works the whole park.
  const worldTour = flightRange > 0
  // The eight reaches ±radiusX along X, so half the range spans it.
  const radiusX = worldTour ? flightRange / 2 : size * 0.72
  parts.animation = {
    kind: 'glide-soar',
    // Overhangs the footprint on purpose — there is nothing up there to
    // collide with, and a wing kept inside its own pad reads as tethered.
    // Same licence the balloon takes (M11 §9.3 ①).
    radiusX,
    // Half of radiusX, so the eight's two lobes come out roughly round
    // rather than as a flattened ribbon.
    radiusZ: radiusX / 2,
    cruiseY: worldTour ? WORLD_TOUR_CRUISE_Y : size * 1.15,
    riseY: worldTour ? flightRange * 0.05 : size * 0.16,
  }
  parts.group.add(glider)

  addParagliderWing(parts, glider, PARAGLIDER_WING_COLORS)

  return parts
}

export interface ParagliderWingColors {
  canopy: number
  band: number
  edge: number
  harness: number
  riser: number
  skin: number
  jacket: number
}

/** M11 验收过的配色：绿伞两道白带、红夹克。 */
export const PARAGLIDER_WING_COLORS: ParagliderWingColors = {
  canopy: 0x4da34a,
  band: 0xf2f6f8,
  edge: 0x2f6f34,
  harness: 0x6b503a,
  riser: 0xcfc6b2,
  skin: 0xf1b58a,
  jacket: 0xd94f45,
}

/**
 * 伞衣、四组伞绳与坐姿飞行员，原点在吊带处（伞在上方约 2.35）。
 *
 * 从 `createParaglidingModel` 原样抽出，给翡翠孤峰的摩托艇拖曳伞复用——管理员要求
 * 拖曳伞"用我们现在那个滑翔伞"，两处共用一份几何，改一处两边同时生效。
 */
export function addParagliderWing(
  parts: FacilityModelParts,
  glider: THREE.Group,
  colors: ParagliderWingColors,
): void {
  addParagliderCanopy(parts, glider, colors)
  addParagliderPilot(parts, glider, colors)
}

/** 吊带离伞翼原点的高度：伞绳汇到这里，飞行员坐在这里。 */
const HARNESS_Y = 0.42

/**
 * 伞衣 + 四组伞绳，原点在吊带处。单独导出给拖曳伞：伞衣可以单独缩放（折叠 → 张开），
 * 坐在吊带上的人保持原尺寸——连人一起缩放读起来像小人在变大。
 */
export function addParagliderCanopy(
  parts: FacilityModelParts,
  glider: THREE.Group,
  colors: ParagliderWingColors,
): void {
  const canopyA = createMaterial(parts, colors.canopy)
  const canopyB = createMaterial(parts, colors.band)
  const canopyEdge = createMaterial(parts, colors.edge)
  const riser = createMaterial(parts, colors.riser)

  // Canopy. Built as a genuine circular arc: each cell sits at angle φ on a
  // circle of radius R and is rolled by exactly φ, so neighbours meet edge to
  // edge. (The first attempt positioned cells on an ellipse but rolled them
  // by an unrelated formula — they fanned apart into a spiral staircase.)
  const canopySpan = 6.4
  const rootChord = 1.75
  const cellCount = 14
  const arcHalfAngle = 0.62 // ≈36° of droop at each tip
  const arcRadius = canopySpan / (2 * Math.sin(arcHalfAngle))
  const canopyY = 2.35
  const cellWidth = (arcRadius * 2 * arcHalfAngle) / cellCount
  for (let index = 0; index < cellCount; index += 1) {
    const phi = -arcHalfAngle + ((index + 0.5) / cellCount) * arcHalfAngle * 2
    const offset = phi / arcHalfAngle // -1..1, for planform and sweep
    // Elliptical planform: the chord narrows toward the tips. Cells are cut
    // 30% wider than their arc spacing so they overlap — at an exact fit the
    // rotation opened hairline gaps and the canopy read as a venetian blind.
    const chord = rootChord * Math.sqrt(Math.max(0.34, 1 - offset * offset * 0.66))
    // Mostly green with two white bands, as on the reference wing — cell-by
    // -cell alternation read as a zebra crossing at gallery distance.
    const white = Math.abs(Math.abs(offset) - 0.45) < 0.09
    addMesh(
      parts,
      new THREE.BoxGeometry(cellWidth * 1.3, 0.1, chord),
      white ? canopyB : canopyA,
      arcRadius * Math.sin(phi),
      canopyY - arcRadius * (1 - Math.cos(phi)),
      // Slight sweep: the tips trail behind the centre.
      -offset * offset * 0.3,
      glider,
      new THREE.Euler(-0.1, 0, phi),
    )
  }
  // Darker leading edge — the strongest cue that this is a wing, not a roof.
  for (let index = 0; index < cellCount; index += 1) {
    const phi = -arcHalfAngle + ((index + 0.5) / cellCount) * arcHalfAngle * 2
    const offset = phi / arcHalfAngle
    const chord = rootChord * Math.sqrt(Math.max(0.34, 1 - offset * offset * 0.66))
    addMesh(
      parts,
      new THREE.BoxGeometry(cellWidth * 1.3, 0.12, 0.14),
      canopyEdge,
      arcRadius * Math.sin(phi),
      canopyY - arcRadius * (1 - Math.cos(phi)) + 0.02,
      -offset * offset * 0.3 + chord * 0.46,
      glider,
      new THREE.Euler(-0.1, 0, phi),
    )
  }

  // Rigging: four risers converging on the harness, replacing six parallel
  // rods that hung in mid-air and read as a fence under the wing.
  const harnessY = HARNESS_Y
  for (const anchorOffset of [-0.82, -0.3, 0.3, 0.82] as const) {
    const phi = anchorOffset * arcHalfAngle
    const top = new THREE.Vector3(
      arcRadius * Math.sin(phi),
      canopyY - arcRadius * (1 - Math.cos(phi)) - 0.06,
      -anchorOffset * anchorOffset * 0.3,
    )
    const bottom = new THREE.Vector3(0, harnessY, 0)
    const span = new THREE.Vector3().subVectors(top, bottom)
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, span.length(), 4), riser)
    parts.geometries.push(line.geometry)
    line.position.copy(bottom).addScaledVector(span, 0.5)
    line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.clone().normalize())
    line.castShadow = true
    glider.add(line)
  }
}

/** 坐姿飞行员（吊带、身体、头、前伸的腿），原点同伞翼。 */
export function addParagliderPilot(
  parts: FacilityModelParts,
  glider: THREE.Group,
  colors: ParagliderWingColors,
): void {
  const harness = createMaterial(parts, colors.harness)
  const pilot = createMaterial(parts, colors.skin)
  const jacket = createMaterial(parts, colors.jacket)
  const harnessY = HARNESS_Y
  // Seated pilot, so the ride reads as carrying a visitor rather than
  // flying an empty wing.
  addMesh(parts, new THREE.BoxGeometry(0.58, 0.22, 0.72), harness, 0, harnessY - 0.16, 0, glider)
  addMesh(
    parts,
    new THREE.CapsuleGeometry(0.17, 0.26, 4, 8),
    jacket,
    0,
    harnessY + 0.16,
    -0.06,
    glider,
  )
  addMesh(parts, new THREE.SphereGeometry(0.19, 8, 6), pilot, 0, harnessY + 0.52, -0.1, glider)
  // Legs out front, the pose a paraglider actually flies in.
  addMesh(
    parts,
    new THREE.BoxGeometry(0.2, 0.16, 0.66),
    jacket,
    0,
    harnessY - 0.1,
    0.42,
    glider,
    new THREE.Euler(-0.32, 0, 0),
  )
}

export const PARAGLIDING_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'paragliding-low-poly': createParaglidingModel,
}
