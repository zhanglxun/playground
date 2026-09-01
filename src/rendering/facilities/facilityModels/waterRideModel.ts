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
 * P3-direction water ride: an elliptical channel wall built on the exact
 * ellipse the boat travels (`WATER_RIDE_PATH_MARGIN`, shared with
 * `waterRideBoatPose` so the two can never drift apart), a lift-hill
 * housing, a proper bow/stern boat hull with seat backs and trailing
 * splash planes, a dock with railing, and a water material tuned for a
 * sharp specular highlight instead of added transparency (per the plan's
 * "不泛滥透明材质" note).
 */
export function createWaterRideModel({
  worldWidth,
  worldDepth,
}: Pick<FacilityModelBuildInput, 'worldWidth' | 'worldDepth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Water ride')
  const width = worldWidth
  const depth = worldDepth
  const water = createMaterial(parts, 0x3fb4d6)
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

  addMesh(parts, new THREE.BoxGeometry(width * 0.9, 0.25, depth * 0.76), water, 0, 0.18, 0)

  // Channel wall around the boat's actual ellipse, not a hand-picked one.
  const semiAxisX = width * 0.45
  const semiAxisZ = depth * 0.38
  const wallSteps = 20
  const wallPoints: THREE.Vector3[] = []
  for (let index = 0; index <= wallSteps; index += 1) {
    const angle = (index / wallSteps) * Math.PI * 2
    wallPoints.push(
      new THREE.Vector3(
        Math.cos(angle) * semiAxisX * (WATER_RIDE_PATH_MARGIN + 0.08),
        0,
        Math.sin(angle) * semiAxisZ * (WATER_RIDE_PATH_MARGIN + 0.08),
      ),
    )
  }
  for (let index = 0; index < wallSteps; index += 1) {
    addWallSegment(parts, wallPoints[index]!, wallPoints[index + 1]!, 0.45, 0.16, rock)
  }

  // Lift-hill conveyor housing, opposite the dock, breaking up the loop's
  // silhouette.
  const liftHill = createFeatureGroup(parts, 'Water Ride Lift Hill Housing')
  const liftAngle = Math.PI
  const liftX = Math.cos(liftAngle) * semiAxisX * WATER_RIDE_PATH_MARGIN
  const liftZ = Math.sin(liftAngle) * semiAxisZ * WATER_RIDE_PATH_MARGIN
  addMesh(
    parts,
    new THREE.BoxGeometry(1.6, 0.5, 2.2),
    deckWood,
    liftX,
    0.52,
    liftZ,
    liftHill,
    new THREE.Euler(-0.35, 0, 0),
  )
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.08, 0.4, 2.1),
      hullTrim,
      liftX + side * 0.75,
      0.88,
      liftZ,
      liftHill,
      new THREE.Euler(-0.35, 0, 0),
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
