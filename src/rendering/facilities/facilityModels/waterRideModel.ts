import * as THREE from 'three'

import { WATER_RIDE_PATH_MARGIN } from '../motionProfiles'
import {
  addMesh,
  addQueueRailing,
  addWallSegment,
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
 * 激流勇进 — a 7×5 ride whose boat runs an `orbit-path` around an elliptical
 * channel. The channel walls are built from short straight
 * `addWallSegment` pieces rather than per-segment trig.
 *
 * Geometry is a verbatim move; `worldWidth`/`worldDepth` come from the build
 * input and `followTarget` is set explicitly (see the plan §0).
 */
/**
 * P3-direction water ride, revised after human review found it read as "a
 * boat floating in a plain rectangular pool" rather than a rapids channel.
 * Root cause: the old water mesh was one flat box sized almost exactly to
 * the channel wall's own bounding box (`width * 0.9` / `depth * 0.76` vs. a
 * wall ellipse whose axes are those same numbers) — from the game's
 * near-top-down camera the wall read as a thin decorative rim sitting flush
 * against the pool's edge, not as a channel bank, and nothing on the water
 * itself suggested current.
 *
 * Fixed with three additions, none of which touch the boat's `orbit-path`
 * physics (`WATER_RIDE_PATH_MARGIN` / `waterRideBoatPose` — see the plan's
 * "低矮、写实比例" constraint in docs/design/specs/场景与设施尺度规范.md, which
 * also rules out gaining height to sell the effect):
 *
 * 1. The water is now an actual elliptical **ring** (`ShapeGeometry` with a
 *    hole) around a dry landscaped island, built on the exact same wall
 *    ellipse as before — so the channel bank finally has water on one side
 *    and land on the other, instead of water on both.
 * 2. Static whitewater: irregular foam patches clustered at the rock
 *    cascade and scattered around one more bend, plus thin foam streaks
 *    tangent to the flow direction (same heading math as
 *    `waterRideBoatPose`'s tangent) so the channel reads as moving even
 *    though nothing but the boat itself animates.
 * 3. The old unlabelled "lift-hill housing" box — which did not connect to
 *    anything and was easy to mistake for stray machinery — is replaced by
 *    a low stepped rock cascade feeding foam into the channel from outside
 *    the boat's path, the actual source the rapids read as coming from.
 */
export function createWaterRideModel({
  worldWidth,
  worldDepth,
}: Pick<FacilityModelBuildInput, 'worldWidth' | 'worldDepth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Water ride')
  const width = worldWidth
  const depth = worldDepth
  const water = createMaterial(parts, 0x2f9dc4)
  water.roughness = 0.22
  water.metalness = 0.05
  const rock = createMaterial(parts, 0x9c8064)
  const hull = createMaterial(parts, 0xffcc55)
  const hullTrim = createMaterial(parts, 0xe0672f)
  const deckWood = createMaterial(parts, 0xb5854a)
  const splash = createMaterial(parts, 0xdff5fb)
  splash.transparent = true
  splash.opacity = 0.55
  splash.side = THREE.DoubleSide
  // Brighter and more opaque than `splash`: that material trails behind the
  // moving boat where transparency reads fine, but static whitewater sitting
  // still on the channel needs to hold its own against the water underneath
  // it or it disappears into a faint smudge.
  const foam = createMaterial(parts, 0xf3fbfc)
  foam.transparent = true
  foam.opacity = 0.85
  foam.roughness = 0.35
  foam.side = THREE.DoubleSide
  const island = createMaterial(parts, 0x6f9a54)
  const foliage = createMaterial(parts, 0x4c7f42)

  // Channel wall around the boat's actual ellipse, not a hand-picked one.
  const semiAxisX = width * 0.45
  const semiAxisZ = depth * 0.38
  const channelOuterFactor = WATER_RIDE_PATH_MARGIN + 0.08
  const channelOuterX = semiAxisX * channelOuterFactor
  const channelOuterZ = semiAxisZ * channelOuterFactor
  const wallSteps = 20
  const wallPoints: THREE.Vector3[] = []
  for (let index = 0; index <= wallSteps; index += 1) {
    const angle = (index / wallSteps) * Math.PI * 2
    wallPoints.push(
      new THREE.Vector3(Math.cos(angle) * channelOuterX, 0, Math.sin(angle) * channelOuterZ),
    )
  }
  for (let index = 0; index < wallSteps; index += 1) {
    addWallSegment(parts, wallPoints[index]!, wallPoints[index + 1]!, 0.45, 0.16, rock)
  }

  // The water itself: a ring between the wall (outer edge) and a dry island
  // (inner hole), not a filled rectangle. `absellipse` builds the hole on
  // the same axes as the wall so the two can never drift apart, the same
  // reason the wall is keyed to `WATER_RIDE_PATH_MARGIN` instead of a
  // hand-picked radius.
  const islandFactor = 0.5
  const islandX = semiAxisX * islandFactor
  const islandZ = semiAxisZ * islandFactor
  const channelShape = new THREE.Shape()
  channelShape.absellipse(0, 0, channelOuterX, channelOuterZ, 0, Math.PI * 2, false, 0)
  const islandHole = new THREE.Path()
  islandHole.absellipse(0, 0, islandX, islandZ, 0, Math.PI * 2, false, 0)
  channelShape.holes.push(islandHole)
  addMesh(
    parts,
    new THREE.ShapeGeometry(channelShape, 48),
    water,
    0,
    0.18,
    0,
    parts.group,
    new THREE.Euler(-Math.PI / 2, 0, 0),
  )

  // A little landscaping on the island so the hole in the water reads as
  // dry land on purpose, not a rendering gap. The ground disc sits above the
  // water mesh so the island reads as raised, and carries its own colour
  // instead of leaving the gap to whatever ground texture the surrounding
  // theme happens to paint under the facility (desert sand under a green
  // island would read as broken, not as land).
  const islandGroup = createFeatureGroup(parts, 'Water Ride Island')
  const islandGroundShape = new THREE.Shape()
  islandGroundShape.absellipse(0, 0, islandX * 0.85, islandZ * 0.85, 0, Math.PI * 2, false, 0)
  addMesh(
    parts,
    new THREE.ShapeGeometry(islandGroundShape, 24),
    island,
    0,
    0.2,
    0,
    islandGroup,
    new THREE.Euler(-Math.PI / 2, 0, 0),
  )
  addMesh(
    parts,
    new THREE.DodecahedronGeometry(0.4, 0),
    rock,
    islandX * 0.25,
    0.24,
    -islandZ * 0.2,
    islandGroup,
  )
  addMesh(
    parts,
    new THREE.DodecahedronGeometry(0.26, 0),
    rock,
    islandX * 0.25 + 0.35,
    0.16,
    -islandZ * 0.2 + 0.3,
    islandGroup,
  )
  addMesh(parts, new THREE.CylinderGeometry(0.05, 0.08, 0.7, 5), deckWood, 0, 0.35, 0, islandGroup)
  addMesh(parts, new THREE.SphereGeometry(0.45, 8, 6), foliage, 0, 0.85, 0, islandGroup)

  // Thin foam streaks tangent to the boat's own travel direction — the same
  // heading formula `waterRideBoatPose` uses for the boat itself — spaced
  // around the loop so the channel reads as flowing even where nothing else
  // is happening.
  const streakRadiusFactor = (WATER_RIDE_PATH_MARGIN + islandFactor) / 2
  const streakAngles = [0.2, 1.0, 1.9, 2.9, 3.8, 4.7, 5.6]
  for (const angle of streakAngles) {
    const streakX = Math.cos(angle) * semiAxisX * streakRadiusFactor
    const streakZ = Math.sin(angle) * semiAxisZ * streakRadiusFactor
    const tangentX = -semiAxisX * Math.sin(angle)
    const tangentZ = semiAxisZ * Math.cos(angle)
    const heading = Math.atan2(tangentX, tangentZ)
    addMesh(
      parts,
      new THREE.PlaneGeometry(0.16, 0.9),
      foam,
      streakX,
      0.19,
      streakZ,
      parts.group,
      new THREE.Euler(-Math.PI / 2, heading, 0),
    )
  }

  // Rock cascade feeding whitewater into the channel from outside the
  // boat's path — replaces the old unlabelled "lift-hill housing" box,
  // which floated over the water without explaining what it was. Kept
  // deliberately low (top step ≈ 0.9) per the "低矮、写实比例" rule for this
  // ride in 场景与设施尺度规范.md §92 — this sells a waterfall by *source*,
  // not by height.
  const cascade = createFeatureGroup(parts, 'Water Ride Rock Cascade')
  const cascadeAngle = Math.PI
  const cascadeX = Math.cos(cascadeAngle) * channelOuterX
  const cascadeZ = Math.sin(cascadeAngle) * channelOuterZ
  const cascadeSteps: Array<{ y: number; scale: number; offset: number }> = [
    { y: 0.9, scale: 0.55, offset: 0.9 },
    { y: 0.55, scale: 0.75, offset: 0.55 },
    { y: 0.25, scale: 1, offset: 0.2 },
  ]
  for (const step of cascadeSteps) {
    addMesh(
      parts,
      new THREE.BoxGeometry(1.5 * step.scale, 0.22, 1 * step.scale),
      rock,
      cascadeX,
      step.y,
      cascadeZ - step.offset,
      cascade,
    )
    // Foam sheeting off the front lip of each step.
    addMesh(
      parts,
      new THREE.PlaneGeometry(1.3 * step.scale, 0.3),
      foam,
      cascadeX,
      step.y - 0.02,
      cascadeZ - step.offset + 0.5 * step.scale,
      cascade,
      new THREE.Euler(-0.7, 0, 0),
    )
  }
  // Splash pool where the cascade meets the channel — denser, more
  // irregular foam than the single-lip sheets above.
  const cascadePoolAngle = Math.PI
  const cascadePoolX = Math.cos(cascadePoolAngle) * semiAxisX * streakRadiusFactor
  const cascadePoolZ = Math.sin(cascadePoolAngle) * semiAxisZ * streakRadiusFactor
  const splashOffsets: Array<[number, number, number, number]> = [
    [0, 0, 1, 0],
    [0.5, 0.3, 0.7, 0.4],
    [-0.55, -0.15, 0.65, -0.3],
    [0.15, -0.5, 0.55, 0.9],
  ]
  for (const [dx, dz, scale, rotationZ] of splashOffsets) {
    addMesh(
      parts,
      new THREE.CircleGeometry(0.45 * scale, 7),
      foam,
      cascadePoolX + dx,
      0.2,
      cascadePoolZ + dz,
      cascade,
      new THREE.Euler(-Math.PI / 2, 0, rotationZ),
    )
  }

  // Dock and railing on the entrance side (+Z), at the same point the boat
  // passes closest to +Z.
  const dockZ = semiAxisZ * WATER_RIDE_PATH_MARGIN
  const dock = createFeatureGroup(parts, 'Water Ride Dock')
  addMesh(parts, new THREE.BoxGeometry(2.2, 0.16, 1.1), deckWood, 0, 0.42, dockZ + 0.9, dock)
  for (const x of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6),
      hullTrim,
      x,
      0.68,
      dockZ + 1.35,
      dock,
    )
  }
  addMesh(parts, new THREE.BoxGeometry(2.1, 0.06, 0.06), hullTrim, 0, 0.93, dockZ + 1.35, dock)
  addQueueRailing(parts, 0, dockZ + 1.5, 2.8, 0.5, hullTrim, 4, dock, 0.1)

  const boat = new THREE.Group()
  boat.name = 'Water Ride Boat'
  parts.animatedRoot = boat
  // Explicit because the renderer's `??=` fallback only covers the inline
  // builders (see the plan §0) — the camera followed the boat before the
  // migration and must keep following it.
  parts.followTarget = boat
  parts.animation = {
    kind: 'orbit-path',
    semiAxisX,
    semiAxisZ,
    baseY: 0.65,
  }
  parts.group.add(boat)
  // Hull with a pointed bow and a lower, blunter stern.
  addMesh(parts, new THREE.BoxGeometry(1.3, 0.4, 2), hull, 0, 0, 0, boat)
  addMesh(
    parts,
    new THREE.ConeGeometry(0.7, 0.7, 4),
    hullTrim,
    0,
    0.05,
    1.15,
    boat,
    new THREE.Euler(Math.PI / 2, 0, 0),
  )
  addMesh(
    parts,
    new THREE.ConeGeometry(0.7, 0.5, 4),
    hullTrim,
    0,
    0.02,
    -1.15,
    boat,
    new THREE.Euler(-Math.PI / 2, 0, 0),
  )
  for (const z of [-0.35, 0.35]) {
    addMesh(parts, new THREE.BoxGeometry(1, 0.28, 0.14), hullTrim, 0, 0.3, z, boat)
  }
  // Splash planes trailing the stern.
  for (const offset of [0.25, 0.55]) {
    addMesh(
      parts,
      new THREE.PlaneGeometry(0.9 - offset * 0.5, 0.5),
      splash,
      0,
      0.15,
      -1.3 - offset,
      boat,
      new THREE.Euler(-0.5, 0, 0),
    )
  }

  return parts
}

export const WATER_RIDE_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'water-ride-low-poly': createWaterRideModel,
}
