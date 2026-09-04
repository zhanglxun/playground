import * as THREE from 'three'

import {
  addMesh,
  addRunningLight,
  createFacilityModelParts,
  createMaterial,
} from './facilityModelCtx'
import type {
  FacilityModelBuildInput,
  FacilityModelBuilder,
  FacilityModelParts,
} from './facilityModelTypes'

/**
 * 旋转木马 — the park's signature ride, and the most involved of the four
 * pilot migrations (see docs/planning/milestones/L2-设施模型注册表化-实施计划.md §5).
 *
 * Migrated third because it exercises two things the static props don't:
 * the `carousel-gallop` animation, which drives each mount independently
 * from `bobPhase`/`bobBaseY` stashed on the animated root's direct children,
 * and the theme skin layer — four skins (`art-carousel`, `jungle-carousel`,
 * `lion-dance-carousel`, `market-carousel`) still append their details onto
 * this model's `parts` from `PlacedFacilityRenderer.createThemeSkinDetails`
 * after the builder returns.
 *
 * Geometry is a verbatim move. The only change is reading `worldWidth` and
 * `worldDepth` from the build input instead of recomputing them from
 * `definition.footprint × grid.cellSize`.
 */
export function createCarouselModel({
  worldWidth,
  worldDepth,
}: Pick<FacilityModelBuildInput, 'worldWidth' | 'worldDepth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Carousel')
  const size = Math.min(worldWidth, worldDepth)
  const radius = size * 0.36
  const pink = createMaterial(parts, 0xf37b8d)
  const gold = createMaterial(parts, 0xffcc5c)
  const blue = createMaterial(parts, 0x52b9cf)
  const ivory = createMaterial(parts, 0xfaf3e4)
  const chestnut = createMaterial(parts, 0xa8632f)
  const saddleRed = createMaterial(parts, 0xc94a3c)

  // The horse figures themselves are built from fixed, absolute-unit
  // dimensions (a 0.5-long body reads the same on a small ride as a large
  // one) — unlike the platform/pole/canopy below, which are deliberately
  // `size`-scaled. Riding height and bob range are computed from the
  // platform's own surface for the same reason: keyed to the mesh they sit
  // on, not to the ride's footprint. See the earlier version's mistake —
  // `size * 0.22` put the horses over a metre above the platform on this
  // ride's actual footprint.
  const platformTopY = 0.34 + 0.42 / 2 // top face of the platform mesh below
  const canopyBottomY = size * 0.53 // underside of the roof skirt below
  const horseScale = 1.3
  const legReachBelowOrigin = 0.32 * horseScale // how far the hooves hang below the horse group's own origin
  const horseBaseY = platformTopY + legReachBelowOrigin // hooves land right on the platform
  const poleHeight = canopyBottomY - platformTopY
  const poleLocalCenterY = (canopyBottomY + platformTopY) / 2 - horseBaseY

  const rideRoot = new THREE.Group()
  rideRoot.name = 'Carousel Animated Ride'
  parts.animatedRoot = rideRoot
  // Equivalence with the pre-migration `animatedRoot ?? …` fallback in
  // `getFollowWorldPosition`: the camera used to follow the animated root,
  // so it keeps following the same node. See the plan's §2.3.
  parts.followTarget = rideRoot
  parts.animation = {
    kind: 'carousel-gallop',
    spinSpeed: 0.75,
    bobAmplitude: 0.15,
    bobSpeed: 2.1,
  }
  parts.group.add(rideRoot)

  // Paved forecourt beneath the platform, so the ride reads as sitting on
  // its own plaza rather than floating on bare grass.
  addMesh(
    parts,
    new THREE.CylinderGeometry(radius * 1.34, radius * 1.34, 0.08, 20),
    ivory,
    0,
    0.04,
    0,
  )

  addMesh(
    parts,
    new THREE.CylinderGeometry(radius, radius * 1.04, 0.42, 16),
    pink,
    0,
    0.34,
    0,
    rideRoot,
  )
  addMesh(
    parts,
    new THREE.CylinderGeometry(0.17, 0.22, size * 0.58, 8),
    gold,
    0,
    size * 0.3,
    0,
    rideRoot,
  )
  // Layered roof: a skirt band below the cone rather than one plain cone,
  // so the canopy reads as built from tiers.
  addMesh(
    parts,
    new THREE.CylinderGeometry(radius * 1.1, radius * 1.16, size * 0.06, 16, 1, true),
    blue,
    0,
    size * 0.56,
    0,
    rideRoot,
  )
  addMesh(
    parts,
    new THREE.ConeGeometry(radius * 1.08, size * 0.24, 16),
    blue,
    0,
    size * 0.68,
    0,
    rideRoot,
  )
  addMesh(parts, new THREE.ConeGeometry(0.08, 0.22, 8), gold, 0, size * 0.82, 0, rideRoot)

  // Roof-rim support poles, independent of the horse mounts inside them.
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.03, 0.03, size * 0.56, 6),
      gold,
      Math.cos(angle) * radius * 1.1,
      size * 0.28,
      Math.sin(angle) * radius * 1.1,
      rideRoot,
    )
  }

  // String lights along the roof rim, brighter while the ride is running.
  for (let index = 0; index < 16; index += 1) {
    const angle = (index / 16) * Math.PI * 2
    addRunningLight(
      parts,
      new THREE.SphereGeometry(0.045, 6, 4),
      index % 2 === 0 ? 0xffd873 : 0xff9fc0,
      1.1,
      Math.cos(angle) * radius * 1.13,
      size * 0.56,
      Math.sin(angle) * radius * 1.13,
      rideRoot,
    )
  }

  // Perimeter fence with a gap on +Z (the entrance side) flanked by two
  // gate posts, rather than a closed ring visitors could never enter.
  const fenceRadius = radius * 1.42
  const entranceAngle = Math.PI / 2
  const entranceGapHalfWidth = 0.5
  const postCount = 14
  for (let index = 0; index < postCount; index += 1) {
    const angle = (index / postCount) * Math.PI * 2
    if (Math.abs(angle - entranceAngle) < entranceGapHalfWidth) continue
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6),
      gold,
      Math.cos(angle) * fenceRadius,
      0.25,
      Math.sin(angle) * fenceRadius,
    )
  }
  for (const angle of [
    entranceAngle - entranceGapHalfWidth,
    entranceAngle + entranceGapHalfWidth,
  ]) {
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.05, 0.06, 0.68, 6),
      saddleRed,
      Math.cos(angle) * fenceRadius,
      0.34,
      Math.sin(angle) * fenceRadius,
    )
  }

  // Six horse mounts: three alternating coat colours and a staggered
  // starting height, each galloping on its own phase (see
  // `parts.animation` above) so the ring never reads as one animal
  // repeated six times.
  const coats = [chestnut, ivory, saddleRed]
  const mountCount = 6
  for (let index = 0; index < mountCount; index += 1) {
    const angle = (index / mountCount) * Math.PI * 2
    const mountX = Math.cos(angle) * radius * 0.66
    const mountZ = Math.sin(angle) * radius * 0.66
    const baseY = horseBaseY + (index % 2) * 0.08
    const mount = new THREE.Group()
    mount.name = `Carousel Horse Mount ${index + 1}`
    mount.position.set(mountX, baseY, mountZ)
    // Face tangentially, in the direction the ride actually carries it.
    //
    // `rideRoot.rotation.y` increases over time (`carousel-gallop`'s
    // `spinSpeed` is positive), which under three.js's rotation convention
    // moves a point at parametric angle `angle` toward *decreasing* angle —
    // i.e. its velocity direction is (sin(angle), -cos(angle)), not
    // (-sin(angle), cos(angle)). Facing local +X (the body/neck/head axis
    // below) that way needs `Math.PI / 2 - angle`; the previous
    // `-angle - Math.PI / 2` was that formula rotated a full 180° short, so
    // every horse galloped tail-first against the ride's own spin.
    mount.rotation.y = Math.PI / 2 - angle
    mount.userData.bobPhase = index * 1.4
    mount.userData.bobBaseY = baseY
    rideRoot.add(mount)

    // Pole running from the platform up into the canopy — full height, as
    // on a real carousel, but this stays a thin rod so it never blocks the
    // horse below it the way the roof would.
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.035, 0.035, poleHeight, 6),
      gold,
      0,
      poleLocalCenterY,
      0,
      mount,
    )

    const coat = coats[index % coats.length]!
    const horse = new THREE.Group()
    horse.name = `Carousel Horse ${index + 1}`
    horse.scale.setScalar(horseScale)
    mount.add(horse)
    addMesh(parts, new THREE.BoxGeometry(0.5, 0.24, 0.16), coat, 0, 0, 0, horse)
    addMesh(
      parts,
      new THREE.BoxGeometry(0.14, 0.24, 0.13),
      coat,
      0.22,
      0.14,
      0,
      horse,
      new THREE.Euler(0, 0, -0.5),
    )
    addMesh(
      parts,
      new THREE.BoxGeometry(0.16, 0.13, 0.12),
      coat,
      0.35,
      0.24,
      0,
      horse,
      new THREE.Euler(0, 0, -0.25),
    )
    for (const side of [-1, 1] as const) {
      addMesh(parts, new THREE.ConeGeometry(0.02, 0.06, 4), coat, 0.38, 0.31, side * 0.045, horse)
    }
    addMesh(parts, new THREE.BoxGeometry(0.03, 0.22, 0.1), ivory, 0.14, 0.2, 0, horse)
    addMesh(
      parts,
      new THREE.ConeGeometry(0.05, 0.22, 6),
      ivory,
      -0.27,
      -0.02,
      0,
      horse,
      new THREE.Euler(0, 0, Math.PI / 2 + 0.3),
    )
    // Galloping legs: front pair reaching forward, back pair reaching back.
    for (const [dx, tilt] of [
      [0.16, -0.5],
      [-0.16, 0.5],
    ] as const) {
      for (const side of [-1, 1] as const) {
        addMesh(
          parts,
          new THREE.BoxGeometry(0.045, 0.24, 0.045),
          coat,
          dx,
          -0.2,
          side * 0.05,
          horse,
          new THREE.Euler(0, 0, tilt),
        )
      }
    }
    addMesh(parts, new THREE.BoxGeometry(0.22, 0.07, 0.19), saddleRed, -0.02, 0.14, 0, horse)
  }

  return parts
}

export const CAROUSEL_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'carousel-low-poly': createCarouselModel,
}
