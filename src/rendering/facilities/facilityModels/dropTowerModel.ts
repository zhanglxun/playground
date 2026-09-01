import * as THREE from 'three'

import { dropTowerHeightFraction } from '../motionProfiles'
import {
  addMesh,
  addQueueRailing,
  addRunningLight,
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
 * 跳楼机 — a 4×4 ride: segmented mast, free-standing guide rails, a caution
 * collar, a base queue platform, and a gondola that climbs and drops on a
 * `vertical-bob`. The crown beacon and under-gondola lights are
 * `runningLights` — dim until a visitor is actually riding.
 *
 * Geometry is a verbatim move; `worldWidth` now comes from the build input
 * and `followTarget` is set explicitly (see the plan §0).
 */
/**
 * P3-direction drop tower: a segmented (not single-cone) mast, free-standing
 * guide rails, a caution collar, a base queue platform, and a gondola with
 * a railing ring and seat backs. The crown beacon and under-gondola lights
 * are `runningLights` — dim until a visitor is actually riding, per the
 * plan's "运行时吊舱亮灯" requirement — rather than lit all the time.
 */
export function createDropTowerModel({
  worldWidth,
}: Pick<FacilityModelBuildInput, 'worldWidth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Drop tower')
  const size = worldWidth
  const steelDark = createMaterial(parts, 0x2a4b5c)
  const steelLight = createMaterial(parts, 0x4d7690)
  const coral = createMaterial(parts, 0xf06f5e)
  const caution = createMaterial(parts, 0xf2c249)
  const cautionDark = createMaterial(parts, 0x2a2a2a)
  const plaza = createMaterial(parts, 0xdcd3bd)
  const mastHeight = size * 1.8

  addMesh(parts, new THREE.CylinderGeometry(size * 0.62, size * 0.62, 0.1, 16), plaza, 0, 0.05, 0)

  // Segmented mast: three tapering drums, alternating tone, rather than
  // one uniform cone.
  const segments = [
    { height: mastHeight * 0.42, rBottom: 0.5, rTop: 0.38, material: steelDark },
    { height: mastHeight * 0.36, rBottom: 0.38, rTop: 0.28, material: steelLight },
    { height: mastHeight * 0.22, rBottom: 0.28, rTop: 0.18, material: steelDark },
  ]
  let mastTop = 0
  for (const segment of segments) {
    addMesh(
      parts,
      new THREE.CylinderGeometry(segment.rTop, segment.rBottom, segment.height, 8),
      segment.material,
      0,
      mastTop + segment.height / 2,
      0,
    )
    mastTop += segment.height
  }

  // Caution collar low on the mast: alternating slats stand in for hazard
  // stripes without needing a texture.
  const collarY = mastHeight * 0.12
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2
    addMesh(
      parts,
      new THREE.BoxGeometry(0.16, 0.34, 0.06),
      index % 2 === 0 ? caution : cautionDark,
      Math.cos(angle) * 0.55,
      collarY,
      Math.sin(angle) * 0.55,
      parts.group,
      new THREE.Euler(0, -angle, 0),
    )
  }

  // Three free-standing guide rails the gondola travels alongside.
  for (let index = 0; index < 3; index += 1) {
    const angle = (index / 3) * Math.PI * 2
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.035, 0.035, mastHeight * 0.88, 5),
      steelLight,
      Math.cos(angle) * 0.34,
      mastHeight * 0.44,
      Math.sin(angle) * 0.34,
    )
  }

  // Crown beacon: lit only while a gondola is actually running.
  addRunningLight(parts, new THREE.SphereGeometry(0.22, 10, 8), 0xffcf6b, 1.6, 0, mastTop + 0.28, 0)
  addMesh(
    parts,
    new THREE.TorusGeometry(0.26, 0.04, 6, 12),
    steelDark,
    0,
    mastTop + 0.05,
    0,
    parts.group,
    new THREE.Euler(Math.PI / 2, 0, 0),
  )

  const gondola = new THREE.Group()
  gondola.name = 'Drop Tower Gondola'
  parts.animatedRoot = gondola
  // Explicit because the renderer's `??=` fallback only covers the inline
  // builders (see the plan §0) — the camera followed the gondola and must
  // keep following it.
  parts.followTarget = gondola
  const minY = size * 0.32
  const maxY = size * 1.3
  parts.animation = {
    kind: 'vertical-bob',
    baseY: minY,
    travel: maxY - minY,
    heightFraction: dropTowerHeightFraction,
  }
  gondola.position.y = minY
  parts.group.add(gondola)

  addMesh(parts, new THREE.CylinderGeometry(1.35, 1.35, 0.28, 12), coral, 0, 0, 0, gondola)
  addMesh(
    parts,
    new THREE.CylinderGeometry(1.32, 1.32, 0.42, 12, 1, true),
    steelLight,
    0,
    0.35,
    0,
    gondola,
  )
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2
    addMesh(
      parts,
      new THREE.BoxGeometry(0.34, 0.4, 0.08),
      caution,
      Math.cos(angle) * 1.05,
      0.35,
      Math.sin(angle) * 1.05,
      gondola,
      new THREE.Euler(0, -angle, 0),
    )
  }
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2
    addRunningLight(
      parts,
      new THREE.SphereGeometry(0.05, 6, 4),
      0xff8a5c,
      1.2,
      Math.cos(angle) * 1.15,
      -0.16,
      Math.sin(angle) * 1.15,
      gondola,
    )
  }

  // Queue platform at the base, on the entrance side (+Z).
  const queue = createFeatureGroup(parts, 'Drop Tower Queue Area')
  addMesh(
    parts,
    new THREE.BoxGeometry(size * 0.5, 0.16, size * 0.32),
    plaza,
    0,
    0.08,
    size * 0.55,
    queue,
  )
  for (const x of [-size * 0.22, size * 0.22]) {
    for (const z of [size * 0.42, size * 0.68]) {
      addMesh(parts, new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6), steelDark, x, 0.3, z, queue)
    }
  }
  addMesh(parts, new THREE.BoxGeometry(size * 0.3, 0.24, 0.06), coral, 0, 0.72, size * 0.55, queue)
  addQueueRailing(parts, 0, size * 0.78, size * 0.4, 0.5, steelDark, 4, queue)

  return parts
}

export const DROP_TOWER_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'drop-tower-low-poly': createDropTowerModel,
}
