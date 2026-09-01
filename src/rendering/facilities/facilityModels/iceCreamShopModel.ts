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
 * 冰淇淋店 — a static 2×2 shop.
 *
 * Carries the `water-town-ice-cream-kiosk` theme skin, which
 * `PlacedFacilityRenderer.createThemeSkinDetails` still appends onto this
 * model's `parts` after the builder returns —
 * `PlacedFacilityRenderer.themeSkin.test.ts` covers that and must keep
 * passing unchanged.
 *
 * Geometry is a verbatim move; `worldWidth` now comes from the build input.
 */
export function createIceCreamShopModel({
  worldWidth,
}: Pick<FacilityModelBuildInput, 'worldWidth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Ice cream shop')
  const size = worldWidth
  const cream = createMaterial(parts, 0xfff0cf)
  const mint = createMaterial(parts, 0x65c7a1)
  const waffle = createMaterial(parts, 0xdba468)
  const scoopPink = createMaterial(parts, 0xf47f9b)
  const scoopCream = createMaterial(parts, 0xfff6e0)
  const cherryRed = createMaterial(parts, 0xd8465a)
  addMesh(parts, new THREE.BoxGeometry(size * 0.78, 1.8, size * 0.7), cream, 0, 0.9, 0)

  const counter = createFeatureGroup(parts, 'Ice cream counter and awning')
  // The serving counter is on the same side as the entrance marker (+Z for
  // this definition), so visitors arrive at the recognisable shop frontage
  // instead of its plain rear wall.
  addMesh(parts, new THREE.BoxGeometry(size * 0.58, 0.58, 0.1), mint, 0, 1.08, size * 0.36, counter)
  addMesh(
    parts,
    new THREE.BoxGeometry(size * 0.68, 0.14, size * 0.22),
    waffle,
    0,
    0.76,
    size * 0.45,
    counter,
  )
  addMesh(
    parts,
    new THREE.BoxGeometry(size * 0.8, 0.16, size * 0.28),
    mint,
    0,
    1.48,
    size * 0.43,
    counter,
  )
  for (const x of [-size * 0.28, size * 0.28]) {
    addMesh(parts, new THREE.BoxGeometry(0.09, 0.55, 0.09), waffle, x, 1.16, size * 0.43, counter)
  }

  // The roof itself is an oversized ice-cream cone (tip down, scoops on
  // top) so the silhouette reads as "ice cream" at a glance instead of a
  // generic cone roof shared with every other kiosk. See
  // docs/design/specs/场景与设施尺度规范.md.
  const coneApexY = 1.85
  const coneHeight = size * 0.22
  const coneRadius = size * 0.2
  const rooftop = createFeatureGroup(parts, 'Ice cream cone rooftop')
  addMesh(
    parts,
    new THREE.ConeGeometry(coneRadius, coneHeight, 8),
    waffle,
    0,
    coneApexY + coneHeight / 2,
    0,
    rooftop,
    new THREE.Euler(Math.PI, 0, 0),
  )
  const coneTopY = coneApexY + coneHeight
  const scoop1Radius = size * 0.15
  const scoop1Y = coneTopY + scoop1Radius * 0.4
  addMesh(parts, new THREE.SphereGeometry(scoop1Radius, 10, 8), scoopPink, 0, scoop1Y, 0, rooftop)
  const scoop2Radius = size * 0.11
  const scoop2Y = scoop1Y + scoop1Radius * 0.75 + scoop2Radius * 0.6
  addMesh(
    parts,
    new THREE.SphereGeometry(scoop2Radius, 10, 8),
    scoopCream,
    size * 0.04,
    scoop2Y,
    -size * 0.03,
    rooftop,
  )
  const cherryRadius = size * 0.04
  const cherryY = scoop2Y + scoop2Radius * 0.7 + cherryRadius * 0.6
  addMesh(parts, new THREE.SphereGeometry(cherryRadius, 8, 6), cherryRed, 0, cherryY, 0, rooftop)
  for (const y of [coneApexY + coneHeight * 0.3, coneApexY + coneHeight * 0.62]) {
    addMesh(parts, new THREE.TorusGeometry(coneRadius * 0.7, 0.025, 6, 12), cream, 0, y, 0, rooftop)
  }

  return parts
}

export const ICE_CREAM_SHOP_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'ice-cream-kiosk-low-poly': createIceCreamShopModel,
}
