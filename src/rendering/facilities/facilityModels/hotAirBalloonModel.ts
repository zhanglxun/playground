import * as THREE from 'three'

import {
  BALLOON_ENVELOPE_GORE_COUNT,
  balloonEnvelopeColor,
  type BalloonPalette,
  pickBalloonPalette,
} from '../balloonPalettes'
import { WORLD_TOUR_CRUISE_Y } from '../motionProfiles'
import {
  addMesh,
  addQueueRailing,
  addRunningLight,
  createFacilityModelParts,
  createFeatureGroup,
  createMaterial,
  getFacilityGlowTexture,
} from './facilityModelCtx'
import type {
  FacilityModelBuildInput,
  FacilityModelBuilder,
  FacilityModelParts,
} from './facilityModelTypes'

/**
 * 热气球 — the hardest of the four pilot migrations (see
 * docs/planning/milestones/L2-设施模型注册表化-实施计划.md §5), and the one that
 * exercises every slot on `FacilityModelParts` at once: a `balloon-drift`
 * animation on an `animatedRoot`, `runningLights`, a `nightGlow` with both a
 * halo sprite and a lantern-lit envelope, and a `followTarget`.
 *
 * Its look is deterministic per facility: `pickBalloonPalette` hashes the
 * facility id so a reloaded save — and a reloaded gallery — keeps the same
 * colours. See docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §9.4.
 *
 * Geometry is a verbatim move from `PlacedFacilityRenderer`. The only change
 * is reading `worldWidth` from the build input instead of recomputing
 * `definition.footprint.width × grid.cellSize`.
 */
const BALLOON_GLOW_COLOR = 0xffb066

/** Radial segments around the balloon envelope; a multiple of the gore count
 * so gore boundaries fall exactly on segment edges instead of cutting
 * through a quad. */
const BALLOON_ENVELOPE_SEGMENTS = 32
/** Extra rings inserted along each straight span of the envelope profile. */
const BALLOON_ENVELOPE_PROFILE_SUBDIVISIONS = 3

/**
 * The teardrop lathe profile, resampled along the exact same polyline.
 *
 * The control points are unchanged, so the silhouette is identical to the
 * eight-gore original; subdividing the straight spans between them just adds
 * rings, which is what horizontal bands and the rainbow gradient need in
 * order to land on a clean, near-horizontal edge (a lathe only creates rings
 * where the profile has points).
 */
export function buildBalloonEnvelopeProfile(radius: number, height: number): THREE.Vector2[] {
  const controls = [
    [0, 0],
    [0.22, 0.05],
    [0.42, 0.14],
    [0.68, 0.28],
    [0.92, 0.46],
    [1.0, 0.6],
    [0.9, 0.76],
    [0.62, 0.9],
    [0.2, 0.98],
    [0, 1],
  ].map(([r, h]) => new THREE.Vector2(r! * radius, h! * height))

  const profile: THREE.Vector2[] = []
  for (let index = 0; index < controls.length - 1; index += 1) {
    const from = controls[index]!
    const to = controls[index + 1]!
    for (let step = 0; step < BALLOON_ENVELOPE_PROFILE_SUBDIVISIONS; step += 1) {
      profile.push(from.clone().lerp(to, step / BALLOON_ENVELOPE_PROFILE_SUBDIVISIONS))
    }
  }
  profile.push(controls[controls.length - 1]!)
  return profile
}

/**
 * Bakes a palette into a balloon envelope's `color` attribute, one flat
 * colour per triangle.
 *
 * The geometry must already be non-indexed: on an indexed lathe every seam
 * vertex is shared between the triangles on both sides of it, so writing
 * per-face colours would smear each pattern edge into a gradient across the
 * neighbouring faces. Non-indexed means each triangle owns its three
 * vertices outright and colour blocks stay crisp.
 *
 * Classification is by triangle centroid — height for the band/gradient
 * patterns, `atan2` around the axis for the gore patterns.
 */
function paintBalloonEnvelope(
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
    const goreIndex = Math.floor((((turn % 1) + 1) % 1) * BALLOON_ENVELOPE_GORE_COUNT)
    balloonEnvelopeColor(palette, heightFraction, goreIndex, BALLOON_ENVELOPE_GORE_COUNT, color)

    for (let corner = 0; corner < 3; corner += 1) {
      colors[(start + corner) * 3] = color.r
      colors[(start + corner) * 3 + 1] = color.g
      colors[(start + corner) * 3 + 2] = color.b
    }
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

/**
 * M11 ride: a free-flying hot air balloon that lifts off its pad, wanders
 * on the wind well outside its own footprint, drifts back overhead and
 * settles (`balloon-drift` + `hotAirBalloonDriftPose` — see
 * motionProfiles.ts). The whole rig (basket, ropes, burner glow, envelope)
 * flies as one rigid `animatedRoot`, turning slowly on its own axis the
 * way real balloons do.
 *
 * It used to be *tethered*: two faint mooring cables and four ground
 * anchors existed purely as a stationary reference so the player could
 * tell the balloon was moving at all. Horizontal drift is a far stronger
 * motion cue, and a balloon that flies off over the park while roped to
 * the ground reads as a bug, so cables and anchors are gone
 * (M11 §9.1 item 1).
 *
 * The envelope is one `THREE.LatheGeometry` teardrop (narrow neck, bulge
 * past the middle, rounded crown) painted with per-triangle vertex colours
 * from `balloonPalettes.ts` — one draw call for the whole envelope instead
 * of the eight alternating-colour gore wedges it replaced, and a different
 * scheme per balloon, chosen by hashing the facility id so it survives a
 * save/reload. Two small rider figures poke up from the basket rim.
 *
 * The burner is a `RunningLight` (glows only while a visitor is riding),
 * and after dark the burner halo sprite and the envelope's lantern glow
 * come up via `parts.nightGlow`. See
 * docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §3.1 and §9.
 */
export function createHotAirBalloonModel({
  worldWidth,
  facilityId,
  flightRange,
}: Pick<FacilityModelBuildInput, 'worldWidth' | 'facilityId' | 'flightRange'>): FacilityModelParts {
  const parts = createFacilityModelParts('Hot air balloon')
  const size = worldWidth
  const sand = createMaterial(parts, 0xdccb96)
  const rigging = createMaterial(parts, 0x6b503a)
  const basketWicker = createMaterial(parts, 0xb5854a)
  const steel = createMaterial(parts, 0x3f5b68)
  const riderSkin = createMaterial(parts, 0xf1b58a)
  const riderShirtA = createMaterial(parts, 0x46a7d4)
  const riderShirtB = createMaterial(parts, 0xf07886)

  // Landing pad. Deliberately small: at the old `size * 0.6` the sand disc
  // dominated the tile and made the balloon look like an accessory to its
  // own apron.
  addMesh(parts, new THREE.CylinderGeometry(size * 0.35, size * 0.37, 0.1, 16), sand, 0, 0.05, 0)

  const minY = 0.75
  const maxY = size * 3.0

  const queue = createFeatureGroup(parts, 'Hot Air Balloon Queue Railing')
  addQueueRailing(parts, 0, size * 0.34, size * 0.5, 0.55, steel, 4, queue)

  const rig = new THREE.Group()
  rig.name = 'Hot Air Balloon Rig'
  parts.animatedRoot = rig
  // Equivalence with the pre-migration `animatedRoot ?? …` fallback in
  // `getFollowWorldPosition`: the camera followed the whole rig (envelope,
  // basket and riders fly as one), so it keeps following the same node.
  parts.followTarget = rig
  // Two scales from one number (M13 §11): the gallery passes 0 and keeps the
  // footprint-scale wander this model was signed off on, the game passes a
  // map-clamped range and the balloon actually crosses the park.
  // `balloonWindOffset` peaks at about 0.8x its radius, so the range is
  // divided by that to land the furthest point of the drift near the
  // distance the definition asked for.
  const worldTour = flightRange > 0
  parts.animation = {
    kind: 'balloon-drift',
    restY: minY,
    cruiseY: worldTour ? WORLD_TOUR_CRUISE_Y : maxY,
    // Footprint-scale value peaks at roughly 1.6x the 4x4 footprint's
    // half-width — the visual overhang signed off in M11 §9.3 ①.
    driftRadius: worldTour ? flightRange / 0.8 : size,
    yawSpeed: 0.05,
  }
  rig.position.y = minY
  parts.group.add(rig)

  // Basket — still narrower than the envelope above it (real baskets are
  // a fraction of the envelope's width), but roomy enough to visibly hold
  // riders now. Two simplified rider figures (head + body, no legs —
  // they're standing inside the basket wall) poke up from the rim.
  const basketHeight = 0.6
  const basketTopY = basketHeight
  addMesh(
    parts,
    new THREE.CylinderGeometry(0.46, 0.38, basketHeight, 8),
    basketWicker,
    0,
    basketHeight / 2,
    0,
    rig,
  )
  // On `rig`, not the model root: the riders fly with the balloon. Parented
  // to the root they stayed standing on the empty landing pad after lift-off.
  const riders = createFeatureGroup(parts, 'Hot Air Balloon Riders', rig)
  for (const [x, shirt] of [
    [-0.15, riderShirtA],
    [0.15, riderShirtB],
  ] as const) {
    addMesh(
      parts,
      new THREE.CapsuleGeometry(0.09, 0.14, 2, 5),
      shirt,
      x,
      basketTopY + 0.11,
      0,
      riders,
    )
    addMesh(parts, new THREE.SphereGeometry(0.09, 8, 6), riderSkin, x, basketTopY + 0.29, 0, riders)
  }

  // Ropes span the gap between the basket rim and the envelope's neck —
  // kept short enough to read as "connected", not stretched apart.
  const neckBottomY = 1.95
  const ropeLength = neckBottomY - basketTopY
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.02, 0.02, ropeLength, 4),
      rigging,
      Math.cos(angle) * 0.3,
      basketTopY + ropeLength / 2,
      Math.sin(angle) * 0.3,
      rig,
    )
  }

  addRunningLight(
    parts,
    new THREE.SphereGeometry(0.13, 8, 6),
    0xffb347,
    1.6,
    0,
    neckBottomY - 0.12,
    0,
    rig,
  )

  // Envelope: one full-revolution lathe of the same inverted-teardrop
  // profile as before (narrow neck at the bottom, widest a little past the
  // middle, rounded crown), coloured per triangle instead of being built
  // from eight separately-materialled gore wedges.
  const envelopeRadius = size * 0.34
  const envelopeHeight = envelopeRadius * 2.3
  const envelopeGeometry = new THREE.LatheGeometry(
    buildBalloonEnvelopeProfile(envelopeRadius, envelopeHeight),
    BALLOON_ENVELOPE_SEGMENTS,
  ).toNonIndexed()
  paintBalloonEnvelope(envelopeGeometry, pickBalloonPalette(facilityId), envelopeHeight)
  parts.geometries.push(envelopeGeometry)

  // Not registered through `createMaterial`: `applySelectionHighlight`
  // would overwrite this material's emissive (and black it out on
  // deselect), permanently killing the night lantern glow. Disposed via
  // `parts.nightGlow` instead, the same arrangement `RunningLight` uses.
  const envelopeMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    emissive: BALLOON_GLOW_COLOR,
    emissiveIntensity: 0,
  })
  const envelope = new THREE.Mesh(envelopeGeometry, envelopeMaterial)
  envelope.position.set(0, neckBottomY, 0)
  envelope.castShadow = true
  envelope.receiveShadow = true
  rig.add(envelope)

  // After-dark burner halo. An additive sprite, not a PointLight: real
  // lights are the project's hard performance red line
  // (docs/planning/建模视觉升级实施计划.md §8), and
  // `StreetlightGlowController` can't help here — it scans the scene once
  // at construction, so it never sees a facility the player builds later,
  // let alone follows one into the sky. Parented to the rig so it rides
  // along; `Sprite.scale` is world-space, which is the only sizing that
  // works under this game's orthographic camera.
  const glowMaterial = new THREE.SpriteMaterial({
    map: getFacilityGlowTexture(),
    color: BALLOON_GLOW_COLOR,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const glowSprite = new THREE.Sprite(glowMaterial)
  glowSprite.position.set(0, neckBottomY - 0.1, 0)
  glowSprite.scale.set(2.6, 2.6, 1)
  glowSprite.visible = false
  rig.add(glowSprite)

  parts.nightGlow = {
    sprite: glowSprite,
    spriteMaterial: glowMaterial,
    spriteOpacity: 0.7,
    lanternMaterial: envelopeMaterial,
    lanternIntensity: 0.5,
    // A parked balloon still keeps its pilot light on, just much dimmer.
    idleFactor: 0.18,
  }

  return parts
}

export const HOT_AIR_BALLOON_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'hot-air-balloon-low-poly': createHotAirBalloonModel,
}
