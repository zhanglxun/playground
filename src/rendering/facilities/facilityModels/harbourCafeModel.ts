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
 * 海港咖啡厅 — a static 3×3 shop, and the last of the twelve inline builders
 * to leave `PlacedFacilityRenderer` (see
 * docs/planning/milestones/L2-设施模型注册表化-实施计划.md §5).
 *
 * Geometry is a verbatim move; `worldWidth` now comes from the build input.
 */
/**
 * P3-direction harbour cafe: a two-tier roof (skirt cone + cap cone,
 * matching the layered-roof technique used elsewhere in this file) instead
 * of one plain cone, a counter/awning/menu board built out from the
 * service window, an outdoor table and stools on the entrance side, and a
 * fixed warm window glow for "夜间窗光" — kept as a plain always-on
 * emissive rather than a `RunningLight`, since shops have no
 * `animatedRoot`/`largeRideModel` to drive a running-gated light from.
 */
export function createHarbourCafeModel({
  worldWidth,
}: Pick<FacilityModelBuildInput, 'worldWidth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Harbour cafe')
  const size = worldWidth
  const sandstone = createMaterial(parts, 0xe0bd8d)
  const orange = createMaterial(parts, 0xe87948)
  const glass = createMaterial(parts, 0x79b6c8)
  const cupWhite = createMaterial(parts, 0xfaf6ec)
  const steamWhite = createMaterial(parts, 0xf3f7f8)
  const timber = createMaterial(parts, 0xa9793f)
  const windowGlow = createMaterial(parts, 0xffd98a)
  windowGlow.emissive.setHex(0xffb347)
  windowGlow.emissiveIntensity = 0.6

  // Raised from 2.1 on admin feedback (2026-09-01): under the game's fixed
  // 45° top-down camera the old wall put the service window and awning
  // almost edge-on, so the shop front — the one face that says "this is a
  // café" — was barely readable. The roof rides on `wallTopY`, so it follows
  // automatically.
  const wallHeight = 3.1
  const wallCentreY = wallHeight / 2
  const wallTopY = wallHeight
  addMesh(
    parts,
    new THREE.BoxGeometry(size * 0.74, wallHeight, size * 0.7),
    sandstone,
    0,
    wallCentreY,
    0,
  )

  // Layered roof: a wide skirt cone, an eave ring at the wall seam, then a
  // narrower cap cone — reads as tiled roofing rather than one moulded
  // cone.
  // Eave radius pulled in from size*0.62, and the pitch raised from 1.0.
  // The old roof was a wide, nearly flat disc: under the game's 45° camera
  // it swallowed the whole shop front, so the sign added above the awning
  // sat entirely in its shadow and was never visible. At size*0.46 the
  // sight line to the sign clears the eave (2.95 > 2.76), and the steeper
  // pitch stops the roof reading as a lid.
  const skirtHeight = 1.35
  const skirtY = wallTopY + skirtHeight / 2
  const capRadius = size * 0.3
  // A truncated cone, not a full one. The skirt used to taper to a point and
  // the cap cone then started again at its own full radius, so the two
  // bulged past each other in the middle. Ending the skirt at exactly the
  // cap's radius makes the two tiers stack.
  addMesh(
    parts,
    new THREE.CylinderGeometry(capRadius, size * 0.46, skirtHeight, 8),
    orange,
    0,
    skirtY,
    0,
  )
  addMesh(
    parts,
    new THREE.TorusGeometry(size * 0.47, size * 0.03, 6, 8),
    sandstone,
    0,
    wallTopY,
    0,
    parts.group,
    new THREE.Euler(Math.PI / 2, 0, 0),
  )
  const capHeight = 1.0
  const capY = skirtY + skirtHeight / 2 + capHeight / 2
  addMesh(parts, new THREE.ConeGeometry(capRadius, capHeight, 8), orange, 0, capY, 0)
  const roofApexY = capY + capHeight / 2

  // Sign board over the shop front. Sits in the band the taller wall opened
  // up, between the awning and the eaves, so it reads at a glance from the
  // default camera without competing with the service window.
  const signY = wallTopY - 0.55
  const signZ = size * 0.4
  addMesh(parts, new THREE.BoxGeometry(size * 0.56, 0.62, 0.1), timber, 0, signY, signZ)
  const signFace = createMaterial(parts, 0xfff1cf)
  signFace.emissive.setHex(0xffb347)
  signFace.emissiveIntensity = 0
  addMesh(parts, new THREE.BoxGeometry(size * 0.48, 0.44, 0.06), signFace, 0, signY, signZ + 0.05)
  // Coffee-bean mark, so the sign says what the shop is without lettering
  // (which would not survive at this scale, or translate across themes).
  for (const offset of [-size * 0.11, 0, size * 0.11]) {
    addMesh(
      parts,
      new THREE.SphereGeometry(0.11, 8, 6),
      timber,
      offset,
      signY,
      signZ + 0.1,
      parts.group,
      new THREE.Euler(0, 0, 0.5),
    )
  }

  // The sign lights after dark. A shop never reports `running`, so the glow
  // is gated on `idleFactor` alone — see `tickFacilityModel`, where an idle
  // facility's gate is `idleFactor × nightFactor × pulse`. At 1.0 that makes
  // it purely a night light, which is what a shop sign is.
  const signGlowMaterial = new THREE.SpriteMaterial({
    map: getFacilityGlowTexture(),
    color: 0xffc46a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const signGlow = new THREE.Sprite(signGlowMaterial)
  signGlow.position.set(0, signY, signZ + 0.35)
  signGlow.scale.set(size * 0.62, size * 0.4, 1)
  signGlow.visible = false
  parts.group.add(signGlow)
  parts.nightGlow = {
    sprite: signGlow,
    spriteMaterial: signGlowMaterial,
    spriteOpacity: 0.5,
    lanternMaterial: signFace,
    lanternIntensity: 0.85,
    idleFactor: 1,
  }

  // Service window, with a counter shelf below and an awning above, all on
  // the entrance side (+Z).
  addMesh(parts, new THREE.BoxGeometry(size * 0.38, 0.7, 0.15), glass, 0, 1.2, size * 0.36)
  addMesh(
    parts,
    new THREE.BoxGeometry(size * 0.34, 0.06, 0.1),
    windowGlow,
    0,
    1.2,
    size * 0.36 + 0.03,
  )
  addMesh(parts, new THREE.BoxGeometry(size * 0.44, 0.08, 0.3), timber, 0, 0.82, size * 0.42)
  addMesh(
    parts,
    new THREE.BoxGeometry(size * 0.5, 0.5, 0.06),
    orange,
    0,
    1.85,
    size * 0.4,
    parts.group,
    new THREE.Euler(-0.5, 0, 0),
  )
  for (const x of [-size * 0.24, size * 0.24]) {
    addMesh(parts, new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), timber, x, 1.65, size * 0.5)
  }

  // Menu board beside the counter.
  const menuBoard = createFeatureGroup(parts, 'Harbour Cafe Menu Board')
  addMesh(
    parts,
    new THREE.CylinderGeometry(0.02, 0.02, 0.75, 6),
    timber,
    size * 0.42,
    0.38,
    size * 0.44,
    menuBoard,
  )
  addMesh(
    parts,
    new THREE.BoxGeometry(0.36, 0.5, 0.04),
    sandstone,
    size * 0.42,
    0.9,
    size * 0.44,
    menuBoard,
  )

  // Outdoor table and stools, clear of the counter and the entrance disc.
  const seating = createFeatureGroup(parts, 'Harbour Cafe Outdoor Seating')
  const tableX = -size * 0.42
  const tableZ = size * 0.5
  addMesh(
    parts,
    new THREE.CylinderGeometry(0.05, 0.06, 0.55, 6),
    timber,
    tableX,
    0.27,
    tableZ,
    seating,
  )
  addMesh(
    parts,
    new THREE.CylinderGeometry(0.32, 0.32, 0.05, 12),
    timber,
    tableX,
    0.55,
    tableZ,
    seating,
  )
  for (const angle of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.14, 0.14, 0.32, 8),
      orange,
      tableX + Math.cos(angle) * 0.42,
      0.16,
      tableZ + Math.sin(angle) * 0.42,
      seating,
    )
  }

  // A rooftop coffee-cup ornament — distinct silhouette from the ice cream
  // shop's cone-and-scoops roof so the two kiosks read apart at a glance
  // even though both keep a conical roof. See
  // docs/design/specs/场景与设施尺度规范.md.
  const cupHeight = size * 0.09
  const cupY = roofApexY + cupHeight / 2 + 0.05
  addMesh(
    parts,
    new THREE.CylinderGeometry(size * 0.07, size * 0.055, cupHeight, 10),
    cupWhite,
    0,
    cupY,
    0,
  )
  addMesh(
    parts,
    new THREE.TorusGeometry(size * 0.035, size * 0.012, 6, 12),
    cupWhite,
    size * 0.08,
    cupY,
    0,
    parts.group,
    new THREE.Euler(0, Math.PI / 2, 0),
  )
  for (const offset of [0, 1]) {
    addMesh(
      parts,
      new THREE.TorusGeometry(size * 0.025, size * 0.008, 6, 10),
      steamWhite,
      size * 0.02 * (offset === 0 ? 1 : -1),
      cupY + cupHeight / 2 + 0.12 + offset * 0.16,
      0,
    )
  }

  return parts
}

export const HARBOUR_CAFE_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'harbour-cafe-low-poly': createHarbourCafeModel,
}
