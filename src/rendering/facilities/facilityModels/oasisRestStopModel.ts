import * as THREE from 'three'

import {
  addMesh,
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
 * 树荫驿站 — a static 2×2 public facility built around cacti.
 *
 * `addCactus` moves in with it: it was a private helper on
 * `PlacedFacilityRenderer` but this is its only caller, so it stays module-
 * private here rather than joining the shared kit in `facilityModelCtx`.
 *
 * Geometry is a verbatim move; `worldWidth` now comes from the build input.
 */
/**
 * M11 public facility: a shade canopy over a bench (entrance side, +Z)
 * plus a cluster of four round barrel cacti ("仙人球") on the far side —
 * staggered radii (0.5–0.75) and heights (2.9–5.8, several visitor
 * figures tall — see VisitorRenderer.ts's ~1.34-unit figure) so they read
 * as a huddled group rather than one repeated shape, with ribs and a
 * spine ring on three of the four. A themed, fully static amenity in the
 * same tier as the bench/toilet, no animatedRoot needed. See
 * docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §3.3.
 */
export function createOasisRestStopModel({
  worldWidth,
}: Pick<FacilityModelBuildInput, 'worldWidth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Oasis rest stop')
  const size = worldWidth
  const sand = createMaterial(parts, 0xe4c383)
  const cactusGreen = createMaterial(parts, 0x4f8f5c)
  const cactusGreenDark = createMaterial(parts, 0x3c7048)
  const spine = createMaterial(parts, 0xe9d9a0)
  const canopyCloth = createMaterial(parts, 0xd9713c)
  const pole = createMaterial(parts, 0x8a5a34)
  const wood = createMaterial(parts, 0xb5854a)

  addMesh(parts, new THREE.CylinderGeometry(size * 0.56, size * 0.56, 0.1, 14), sand, 0, 0.05, 0)

  const shade = createFeatureGroup(parts, 'Oasis Rest Stop Shade Canopy')
  const canopyY = 1.9
  const canopyZ = size * 0.22
  for (const x of [-size * 0.34, size * 0.34]) {
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.05, 0.06, canopyY, 6),
      pole,
      x,
      canopyY / 2,
      canopyZ,
      shade,
    )
  }
  addMesh(
    parts,
    new THREE.BoxGeometry(size * 0.82, 0.08, size * 0.5),
    canopyCloth,
    0,
    canopyY,
    canopyZ,
    shade,
    new THREE.Euler(-0.06, 0, 0),
  )
  addMesh(parts, new THREE.BoxGeometry(size * 0.6, 0.42, 0.16), wood, 0, 0.35, canopyZ, shade)
  addMesh(
    parts,
    new THREE.BoxGeometry(size * 0.6, 0.5, 0.1),
    wood,
    0,
    0.68,
    canopyZ - 0.22,
    shade,
    new THREE.Euler(-0.15, 0, 0),
  )

  const cluster = createFeatureGroup(parts, 'Oasis Rest Stop Cactus Cluster')
  const flower = createMaterial(parts, 0xe8879c)
  const cactusMaterials = { body: cactusGreen, bodyDark: cactusGreenDark, spine, flower }
  // Four round cacti clustered on the far side from the entrance/canopy —
  // same shape/rib/spine/flower treatment as before (see the class-level
  // doc comment above `addCactus`), just scaled up: roughly 3× the
  // previous heights (2.9–3.6 world units, taller than the ~1.34-unit
  // visitor figure — see VisitorRenderer.ts) and ~1.5× the radii, with
  // one fewer specimen so the bigger shapes still read as huddled rather
  // than jammed.
  // Four saguaros, deliberately unequal: one hero with three arms, a
  // mid-sized pair, and a young armless column. Height and arm count are the
  // only variation a cactus really has, and 建模视觉升级实施计划 §10 asks for
  // at least three readable variants per model family.
  const cacti = [
    {
      x: size * -0.075,
      z: size * -0.325,
      radius: 0.62,
      height: 7.6,
      ribs: true,
      spines: true,
      flower: true,
      arms: [
        { at: 0.46, angle: -0.35, rise: 2.5 },
        { at: 0.62, angle: Math.PI + 0.25, rise: 1.9, scale: 0.55 },
        { at: 0.3, angle: Math.PI * 0.55, rise: 1.4, scale: 0.5 },
      ],
    },
    {
      x: size * 0.14,
      z: size * -0.36,
      radius: 0.5,
      height: 5.6,
      ribs: true,
      spines: true,
      arms: [
        { at: 0.5, angle: 0.7, rise: 1.8 },
        { at: 0.36, angle: Math.PI - 0.5, rise: 1.2, scale: 0.52 },
      ],
    },
    // Young plant: no arms yet. Saguaros grow their first arm decades in, so
    // an armless short one beside the tall ones reads as age, not as an
    // unfinished model.
    { x: size * -0.29, z: size * -0.1625, radius: 0.36, height: 3.2, spines: true },
    {
      x: size * 0.25,
      z: size * -0.2375,
      radius: 0.46,
      height: 6.2,
      ribs: true,
      spines: true,
      arms: [{ at: 0.55, angle: Math.PI * 1.35, rise: 2.1 }],
    },
  ] as const
  for (const cactus of cacti) {
    addCactus(parts, cactusMaterials, cluster, cactus.x, cactus.z, cactus.radius, cactus.height, {
      ribs: 'ribs' in cactus ? cactus.ribs : undefined,
      spines: 'spines' in cactus ? cactus.spines : undefined,
      flower: 'flower' in cactus ? cactus.flower : undefined,
      arms: 'arms' in cactus ? cactus.arms : undefined,
    })
  }

  return parts
}

/**
 * A saguaro-style column cactus: a tall fluted trunk with arms that grow
 * *out* of the trunk and then turn up, plus a rounded crown and optional
 * flower.
 *
 * Rebuilt 2026-09-01 on admin feedback with reference photos. The previous
 * version was a vertically-stretched sphere — a barrel cactus (仙人球), which
 * reads as a green egg at gallery distance and gave the rest stop no
 * silhouette of its own. The column-with-arms shape is the one thing that
 * makes a cactus recognisable from across the park, which is exactly the
 * "有独立剪影" bar in 建模视觉升级实施计划 §10.
 */
function addCactus(
  parts: FacilityModelParts,
  materials: {
    body: THREE.MeshStandardMaterial
    bodyDark: THREE.MeshStandardMaterial
    spine: THREE.MeshStandardMaterial
    flower: THREE.MeshStandardMaterial
  },
  parent: THREE.Group,
  x: number,
  z: number,
  radius: number,
  height: number,
  options: { ribs?: boolean; spines?: boolean; flower?: boolean; arms?: readonly CactusArm[] } = {},
): void {
  const trunk = new THREE.Group()
  trunk.name = 'Saguaro'
  trunk.position.set(x, 0, z)
  parent.add(trunk)

  // Trunk: tapered column, slightly narrower at the crown like the real
  // plant, with a hemispherical cap so the top never reads as cut off.
  addMesh(
    parts,
    new THREE.CylinderGeometry(radius * 0.86, radius, height, 12),
    materials.body,
    0,
    height / 2,
    0,
    trunk,
  )
  addMesh(
    parts,
    new THREE.SphereGeometry(radius * 0.86, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    materials.body,
    0,
    height,
    0,
    trunk,
  )

  if (options.ribs) addCactusRibs(parts, materials, trunk, radius, height, 0, height / 2)
  if (options.spines) addCactusSpines(parts, materials, trunk, radius, height)

  for (const arm of options.arms ?? []) {
    addCactusArm(parts, materials, trunk, radius, height, arm, Boolean(options.spines))
  }

  if (options.flower) {
    addMesh(
      parts,
      new THREE.SphereGeometry(radius * 0.3, 8, 6),
      materials.flower,
      0,
      height + radius * 0.72,
      0,
      trunk,
    )
  }
}

/** One arm: where it leaves the trunk, which way it points, and how big it is. */
interface CactusArm {
  /** Height up the trunk where the elbow starts, as a fraction of trunk height. */
  readonly at: number
  /** Compass direction the arm reaches out toward, in radians. */
  readonly angle: number
  /** Length of the upright section, in world units. */
  readonly rise: number
  /** Radius of the arm relative to the trunk's. */
  readonly scale?: number
}

/**
 * An arm is three pieces: a short elbow angled out of the trunk, a sphere at
 * the bend, and the upright section with its own cap. Building it from the
 * trunk outward (rather than as a free-floating cylinder) is what keeps the
 * join looking grown rather than glued.
 */
function addCactusArm(
  parts: FacilityModelParts,
  materials: { body: THREE.MeshStandardMaterial; bodyDark: THREE.MeshStandardMaterial },
  trunk: THREE.Group,
  trunkRadius: number,
  trunkHeight: number,
  arm: CactusArm,
  ribs: boolean,
): void {
  const armRadius = trunkRadius * (arm.scale ?? 0.62)
  const elbowY = trunkHeight * arm.at
  const reach = trunkRadius * 1.5 + armRadius
  const dirX = Math.cos(arm.angle)
  const dirZ = Math.sin(arm.angle)

  // Elbow, tilted up and out so it emerges from the trunk wall rather than
  // sprouting horizontally off its surface.
  const elbowLength = reach * 1.25
  addMesh(
    parts,
    new THREE.CylinderGeometry(armRadius, armRadius * 1.06, elbowLength, 10),
    materials.body,
    (dirX * reach) / 2,
    elbowY + elbowLength * 0.26,
    (dirZ * reach) / 2,
    trunk,
    new THREE.Euler(dirZ * 0.85, 0, -dirX * 0.85),
  )

  const bendX = dirX * reach
  const bendZ = dirZ * reach
  const bendY = elbowY + elbowLength * 0.52
  addMesh(
    parts,
    new THREE.SphereGeometry(armRadius, 10, 8),
    materials.body,
    bendX,
    bendY,
    bendZ,
    trunk,
  )

  // Upright section.
  addMesh(
    parts,
    new THREE.CylinderGeometry(armRadius * 0.9, armRadius, arm.rise, 10),
    materials.body,
    bendX,
    bendY + arm.rise / 2,
    bendZ,
    trunk,
  )
  addMesh(
    parts,
    new THREE.SphereGeometry(armRadius * 0.9, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    materials.body,
    bendX,
    bendY + arm.rise,
    bendZ,
    trunk,
  )

  if (ribs) {
    const ribCount = 4
    for (let index = 0; index < ribCount; index += 1) {
      const angle = (index / ribCount) * Math.PI * 2
      addMesh(
        parts,
        new THREE.BoxGeometry(armRadius * 0.18, arm.rise * 0.84, armRadius * 0.18),
        materials.bodyDark,
        bendX + Math.cos(angle) * armRadius * 0.9,
        bendY + arm.rise / 2,
        bendZ + Math.sin(angle) * armRadius * 0.9,
        trunk,
        new THREE.Euler(0, -angle, 0),
      )
    }
  }
}

/** Vertical fluting along the trunk — the ridges a saguaro reads by. */
function addCactusRibs(
  parts: FacilityModelParts,
  materials: { bodyDark: THREE.MeshStandardMaterial },
  trunk: THREE.Group,
  radius: number,
  height: number,
  x: number,
  centreY: number,
): void {
  const ribCount = 8
  for (let index = 0; index < ribCount; index += 1) {
    const angle = (index / ribCount) * Math.PI * 2
    addMesh(
      parts,
      new THREE.BoxGeometry(radius * 0.15, height * 0.92, radius * 0.15),
      materials.bodyDark,
      x + Math.cos(angle) * radius * 0.9,
      centreY,
      Math.sin(angle) * radius * 0.9,
      trunk,
      new THREE.Euler(0, -angle, 0),
    )
  }
}

function addCactusSpines(
  parts: FacilityModelParts,
  materials: { spine: THREE.MeshStandardMaterial },
  trunk: THREE.Group,
  radius: number,
  height: number,
): void {
  const ringCount = 4
  for (let ring = 0; ring < ringCount; ring += 1) {
    const ringY = height * (0.2 + ring * 0.2)
    const spineCount = 5
    for (let index = 0; index < spineCount; index += 1) {
      const angle = (index / spineCount) * Math.PI * 2 + ring * 0.4
      addMesh(
        parts,
        new THREE.ConeGeometry(radius * 0.04, radius * 0.3, 4),
        materials.spine,
        Math.cos(angle) * radius * 0.95,
        ringY,
        Math.sin(angle) * radius * 0.95,
        trunk,
        new THREE.Euler(0, 0, Math.PI / 2 - angle),
      )
    }
  }
}

export const OASIS_REST_STOP_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'oasis-rest-stop-low-poly': createOasisRestStopModel,
}
