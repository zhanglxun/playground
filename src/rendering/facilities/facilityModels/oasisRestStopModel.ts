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
  const cacti = [
    {
      x: size * -0.075,
      z: size * -0.325,
      radius: 0.75,
      height: 5.8,
      ribs: true,
      spines: true,
      flower: true,
    },
    { x: size * 0.14, z: size * -0.36, radius: 0.62, height: 4.5, ribs: true, spines: true },
    { x: size * -0.29, z: size * -0.1625, radius: 0.5, height: 3.1, spines: true },
    { x: size * 0.25, z: size * -0.2375, radius: 0.58, height: 4.9, ribs: true, spines: true },
  ] as const
  for (const cactus of cacti) {
    addCactus(parts, cactusMaterials, cluster, cactus.x, cactus.z, cactus.radius, cactus.height, {
      ribs: 'ribs' in cactus ? cactus.ribs : undefined,
      spines: 'spines' in cactus ? cactus.spines : undefined,
      flower: 'flower' in cactus ? cactus.flower : undefined,
    })
  }

  return parts
}

/**
 * A single round cactus ("仙人球"): a vertically-stretched sphere for the
 * barrel body, optional rib fins for the largest specimens (skipped on
 * small ones to keep triangle count down), a spine ring, and an optional
 * flower crown accent. Shared by `createOasisRestStop` to build a
 * clustered, staggered-height group instead of one repeated shape.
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
  options: { ribs?: boolean; spines?: boolean; flower?: boolean } = {},
): void {
  const bodyGeometry = new THREE.SphereGeometry(radius, 10, 8)
  parts.geometries.push(bodyGeometry)
  const body = new THREE.Mesh(bodyGeometry, materials.body)
  body.scale.set(1, height / (radius * 2), 1)
  body.position.set(x, height / 2, z)
  body.castShadow = true
  body.receiveShadow = true
  parent.add(body)

  if (options.ribs) {
    const ribCount = 6
    for (let index = 0; index < ribCount; index += 1) {
      const angle = (index / ribCount) * Math.PI * 2
      addMesh(
        parts,
        new THREE.BoxGeometry(radius * 0.16, height * 0.86, radius * 0.16),
        materials.bodyDark,
        x + Math.cos(angle) * radius * 0.92,
        height / 2,
        z + Math.sin(angle) * radius * 0.92,
        parent,
        new THREE.Euler(0, -angle, 0),
      )
    }
  }

  if (options.spines) {
    const spineRingCount = 3
    for (let ring = 0; ring < spineRingCount; ring += 1) {
      const ringY = height * (0.22 + ring * 0.28)
      const ringRadius = radius * Math.sin(Math.min((ringY / height) * Math.PI, Math.PI * 0.85))
      const spineCount = 5
      for (let index = 0; index < spineCount; index += 1) {
        const angle = (index / spineCount) * Math.PI * 2 + ring * 0.4
        addMesh(
          parts,
          new THREE.ConeGeometry(radius * 0.035, radius * 0.26, 4),
          materials.spine,
          x + Math.cos(angle) * ringRadius,
          ringY,
          z + Math.sin(angle) * ringRadius,
          parent,
          new THREE.Euler(0, 0, Math.PI / 2 - angle),
        )
      }
    }
  }

  if (options.flower) {
    addMesh(
      parts,
      new THREE.SphereGeometry(radius * 0.22, 8, 6),
      materials.flower,
      x,
      height + radius * 0.12,
      z,
      parent,
    )
  }
}

export const OASIS_REST_STOP_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'oasis-rest-stop-low-poly': createOasisRestStopModel,
}
