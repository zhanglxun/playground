import * as THREE from 'three'

import {
  addMesh,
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
 * 广场钟楼 — a 2×2 public facility, and the tallest thing a player can build
 * outside the big rides.
 *
 * Added 2026-09-01 from an admin reference screenshot. Its job is wayfinding:
 * a tiered cream shaft, a clock face on all four sides, an open belfry and a
 * pitched roof. Four faces rather than one is deliberate — a clock has no
 * counter or door, so there is no "front" for the entrance-side rule (see
 * docs/design/specs/场景与设施尺度规范.md) to align, and a tower that only
 * tells the time in one direction is useless as a landmark.
 *
 * The hands tell the *in-game* time: `tickFacilityModel` points them from
 * the effective `dayFraction`, so a park pinned to 深夜 has a tower reading
 * midnight. They are not a `RideAnimation` — a public facility never reports
 * `running`, so an animation would never advance (see `FacilitySystem`).
 *
 * The dials light after dark through the shared `nightGlow`. A public
 * facility never reports `running`, so the gate is `idleFactor × nightFactor
 * × pulse`; `idleFactor` is 1 so this reads as a pure night light, the same
 * way the harbour café's sign does.
 */
export function createClockTowerModel({
  worldWidth,
}: Pick<FacilityModelBuildInput, 'worldWidth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Clock tower')
  const size = worldWidth

  const stone = createMaterial(parts, 0xd8c9ac)
  const cream = createMaterial(parts, 0xf2e2b4)
  const trim = createMaterial(parts, 0xc0a273)
  const roofTeal = createMaterial(parts, 0x3f8f96)
  const roofDark = createMaterial(parts, 0x2c6b71)
  const gold = createMaterial(parts, 0xe8b64c)
  const handDark = createMaterial(parts, 0x33475b)
  const dial = createMaterial(parts, 0xfff6de)
  dial.emissive.setHex(0xffc46a)
  dial.emissiveIntensity = 0

  // Plinth and step.
  addMesh(parts, new THREE.BoxGeometry(size * 0.86, 0.5, size * 0.86), stone, 0, 0.25, 0)
  addMesh(parts, new THREE.BoxGeometry(size * 0.72, 0.32, size * 0.72), trim, 0, 0.66, 0)

  // Shaft, banded so the height reads as storeys rather than one long post.
  const shaftBottom = 0.82
  const shaftHeight = 4.4
  const shaftWidth = size * 0.56
  addMesh(
    parts,
    new THREE.BoxGeometry(shaftWidth, shaftHeight, shaftWidth),
    cream,
    0,
    shaftBottom + shaftHeight / 2,
    0,
  )
  const bands = createFeatureGroup(parts, 'Clock Tower Bands')
  for (const fraction of [0.32, 0.64]) {
    addMesh(
      parts,
      new THREE.BoxGeometry(shaftWidth * 1.08, 0.16, shaftWidth * 1.08),
      trim,
      0,
      shaftBottom + shaftHeight * fraction,
      0,
      bands,
    )
  }
  // Tall shuttered window on each face, the second-level detail that keeps
  // the shaft from reading as a blank column.
  for (const [dx, dz, rotation] of [
    [0, 1, 0],
    [0, -1, Math.PI],
    [1, 0, Math.PI / 2],
    [-1, 0, -Math.PI / 2],
  ] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(shaftWidth * 0.28, shaftHeight * 0.24, 0.08),
      trim,
      (dx * shaftWidth) / 2,
      shaftBottom + shaftHeight * 0.48,
      (dz * shaftWidth) / 2,
      bands,
      new THREE.Euler(0, rotation, 0),
    )
  }

  // Clock stage: slightly wider than the shaft so the dials sit proud of it.
  const stageBottom = shaftBottom + shaftHeight
  const stageHeight = 1.62
  const stageWidth = size * 0.66
  const stageY = stageBottom + stageHeight / 2
  addMesh(parts, new THREE.BoxGeometry(stageWidth, stageHeight, stageWidth), cream, 0, stageY, 0)

  const dials = createFeatureGroup(parts, 'Clock Tower Dials')
  const dialRadius = stageWidth * 0.34
  for (const [dx, dz] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ] as const) {
    // Face the disc outward: a cylinder's axis is +Y, so tip it onto the
    // horizontal and then swing it round to this side.
    const facing = new THREE.Euler(Math.PI / 2, 0, dz === 0 ? Math.PI / 2 : 0)
    const outX = (dx * stageWidth) / 2
    const outZ = (dz * stageWidth) / 2
    addMesh(
      parts,
      new THREE.CylinderGeometry(dialRadius * 1.16, dialRadius * 1.16, 0.1, 16),
      trim,
      outX * 1.01,
      stageY,
      outZ * 1.01,
      dials,
      facing,
    )
    addMesh(
      parts,
      new THREE.CylinderGeometry(dialRadius, dialRadius, 0.12, 16),
      dial,
      outX * 1.06,
      stageY,
      outZ * 1.06,
      dials,
      facing,
    )
    // Hands hang off a pivot whose local XY plane *is* the dial plane, so the
    // runtime only ever sets `rotation.z` and all four faces share one pair
    // of angles. (The first version positioned each hand with per-face
    // trigonometry — correct, but it meant every future change to the hands
    // had to be reasoned about four times.)
    const pivotYaw = Math.atan2(dx, dz)
    const makeHand = (length: number, thickness: number): THREE.Object3D => {
      const pivot = new THREE.Object3D()
      pivot.position.set(outX * 1.09, stageY, outZ * 1.09)
      pivot.rotation.y = pivotYaw
      const hand = new THREE.Mesh(new THREE.BoxGeometry(thickness, length, 0.05), handDark)
      parts.geometries.push(hand.geometry)
      // Offset so the hand grows upward from the pivot: at rotation 0 it
      // points at 12 o'clock.
      hand.position.y = length / 2
      hand.castShadow = true
      pivot.add(hand)
      dials.add(pivot)
      return pivot
    }
    parts.clockDials.push({
      hour: makeHand(dialRadius * 0.98, 0.09),
      minute: makeHand(dialRadius * 1.36, 0.07),
    })
    addMesh(
      parts,
      new THREE.SphereGeometry(0.08, 8, 6),
      gold,
      outX * 1.1,
      stageY,
      outZ * 1.1,
      dials,
    )
  }

  // Cornice, then an open belfry — four corner posts with a lintel, so the
  // silhouette has a gap in it near the top instead of running solid into
  // the roof.
  const corniceY = stageBottom + stageHeight + 0.11
  addMesh(parts, new THREE.BoxGeometry(size * 0.78, 0.22, size * 0.78), trim, 0, corniceY, 0)

  const belfryBottom = corniceY + 0.11
  const belfryHeight = 1.05
  const belfry = createFeatureGroup(parts, 'Clock Tower Belfry')
  const postSpan = size * 0.24
  for (const px of [-postSpan, postSpan]) {
    for (const pz of [-postSpan, postSpan]) {
      addMesh(
        parts,
        new THREE.BoxGeometry(0.16, belfryHeight, 0.16),
        cream,
        px,
        belfryBottom + belfryHeight / 2,
        pz,
        belfry,
      )
    }
  }
  addMesh(
    parts,
    new THREE.BoxGeometry(size * 0.58, 0.16, size * 0.58),
    trim,
    0,
    belfryBottom + belfryHeight,
    0,
    belfry,
  )
  // The bell itself, visible through the open sides.
  addMesh(
    parts,
    new THREE.CylinderGeometry(0.1, 0.24, 0.42, 10),
    gold,
    0,
    belfryBottom + belfryHeight * 0.52,
    0,
    belfry,
  )

  // Pitched roof: a four-sided pyramid with a darker ridge cap, then a
  // finial. `ConeGeometry` with 4 radial segments is the cheapest pyramid.
  const roofBottom = belfryBottom + belfryHeight + 0.16
  const roofHeight = 1.5
  addMesh(
    parts,
    new THREE.ConeGeometry(size * 0.44, roofHeight, 4),
    roofTeal,
    0,
    roofBottom + roofHeight / 2,
    0,
    parts.group,
    new THREE.Euler(0, Math.PI / 4, 0),
  )
  addMesh(
    parts,
    new THREE.ConeGeometry(size * 0.2, roofHeight * 0.38, 4),
    roofDark,
    0,
    roofBottom + roofHeight * 0.82,
    0,
    parts.group,
    new THREE.Euler(0, Math.PI / 4, 0),
  )
  const finialY = roofBottom + roofHeight
  addMesh(parts, new THREE.SphereGeometry(0.16, 10, 8), gold, 0, finialY + 0.12, 0)
  addMesh(parts, new THREE.CylinderGeometry(0.02, 0.05, 0.5, 6), gold, 0, finialY + 0.48, 0)

  // Night lighting on the dials.
  const glowMaterial = new THREE.SpriteMaterial({
    map: getFacilityGlowTexture(),
    color: 0xffc46a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const glowSprite = new THREE.Sprite(glowMaterial)
  glowSprite.position.set(0, stageY, 0)
  glowSprite.scale.set(size * 1.3, size * 1.0, 1)
  glowSprite.visible = false
  parts.group.add(glowSprite)
  parts.nightGlow = {
    sprite: glowSprite,
    spriteMaterial: glowMaterial,
    spriteOpacity: 0.42,
    lanternMaterial: dial,
    lanternIntensity: 0.9,
    idleFactor: 1,
  }

  return parts
}

export const CLOCK_TOWER_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'clock-tower-low-poly': createClockTowerModel,
}
