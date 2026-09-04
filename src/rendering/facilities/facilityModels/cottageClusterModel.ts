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
 * Wall/roof pairs for the cottages. Deliberately saturated and high-contrast
 * — the point of this facility is to break up empty ground with colour, and
 * a muted set would just read as more scenery-coloured mass.
 */
const COTTAGE_PALETTES = [
  { wall: 0xf5f1e6, roof: 0xd9534f }, // 白墙红瓦
  { wall: 0xf3d17a, roof: 0x3f7fa8 }, // 鹅黄蓝顶
  { wall: 0xe98d63, roof: 0x2f6b53 }, // 陶橙墨绿
  { wall: 0x8fbfd4, roof: 0xe0a13a }, // 天蓝赭黄
  { wall: 0xf0a9b8, roof: 0x5d5a8a }, // 粉紫
  { wall: 0xa8c98a, roof: 0xb1543f } as const,
] as const

const TREE_GREENS = [0x4f8f5c, 0x3d7a4c, 0x62a06a, 0x2f6b48] as const

/**
 * Stable per-facility colour choice: hash the id, never `Math.random()`.
 * A reloaded save must repaint the same cottages, the same way the hot air
 * balloon keeps its palette (see `balloonPaletteIndexForSeed`).
 */
function hashSeed(seed: string): number {
  let hash = 5381
  for (let index = 0; index < seed.length; index += 1) {
    hash = ((hash * 33) ^ seed.charCodeAt(index)) >>> 0
  }
  return hash
}

/**
 * 彩色小屋 — a 4×3 public facility: four gabled cottages and a few small
 * trees, built and placed as one piece.
 *
 * Added 2026-09-01 from an admin reference screenshot of a village street.
 * Its job is scenery density rather than amenity: 建模视觉升级实施计划 §10
 * lists "没有连续大面积空草地" as a product-review requirement, and until now
 * the only way to fill a verge was a row of identical benches.
 *
 * Every cottage takes its wall/roof pair from the facility id, so two
 * clusters built side by side come out differently coloured while any one
 * cluster stays the same colour across a save reload.
 *
 * Bumped from 3×2 (three cottages) to 4×3 (four) on 2026-09-03: at the old
 * scale a house's wall was ~1 visitor-height tall, so the cluster read as a
 * toy next to the Egypt village landmarks it was benchmarked against
 * (`createVillageCluster()` in createEgyptWorld.ts). `WALL_WIDTH_UNIT` /
 * `WALL_HEIGHT_UNIT` below are ~35% larger than before for the same reason.
 */
const WALL_WIDTH_UNIT = 2.05
const WALL_DEPTH_UNIT = 1.65
const WALL_HEIGHT_UNIT = 1.85
export function createCottageClusterModel({
  worldWidth,
  worldDepth,
  facilityId,
}: Pick<FacilityModelBuildInput, 'worldWidth' | 'worldDepth' | 'facilityId'>): FacilityModelParts {
  const parts = createFacilityModelParts('Cottage cluster')
  const width = worldWidth
  const depth = worldDepth
  const seed = hashSeed(facilityId)

  const stone = createMaterial(parts, 0xcfc6b4)
  const timber = createMaterial(parts, 0x8a6440)
  const door = createMaterial(parts, 0x6b4a2c)
  const glass = createMaterial(parts, 0x9fd0e0)
  const trunk = createMaterial(parts, 0x7a5a3a)
  const path = createMaterial(parts, 0xe3d9c2)

  // Paved verge under the row, so the cottages sit on something rather than
  // floating on bare grass.
  addMesh(parts, new THREE.BoxGeometry(width * 0.92, 0.12, depth * 0.86), path, 0, 0.06, 0)

  const cottages = [
    { x: -width * 0.4, z: -depth * 0.08, scale: 1.0, rotation: -0.12 },
    { x: -width * 0.135, z: depth * 0.12, scale: 0.85, rotation: 0.08 },
    { x: width * 0.135, z: -depth * 0.1, scale: 0.95, rotation: 0.15 },
    { x: width * 0.4, z: depth * 0.09, scale: 0.88, rotation: -0.2 },
  ] as const

  cottages.forEach((cottage, index) => {
    // Stride 1, not 2: with four cottages and six palettes, a stride of 2
    // wraps (index 0 and 3 both land on offset 0 mod 6) and repeats a
    // colour within one cluster. Stride 1 keeps all four slots distinct
    // while still varying the starting palette (and so the whole quartet)
    // from one facility id to the next.
    const palette = COTTAGE_PALETTES[(seed + index) % COTTAGE_PALETTES.length]!
    const wallMaterial = createMaterial(parts, palette.wall)
    const roofMaterial = createMaterial(parts, palette.roof)

    const house = createFeatureGroup(parts, `Cottage ${index + 1}`)
    house.position.set(cottage.x, 0.12, cottage.z)
    house.rotation.y = cottage.rotation

    const s = cottage.scale
    const wallWidth = WALL_WIDTH_UNIT * s
    const wallDepth = WALL_DEPTH_UNIT * s
    const wallHeight = WALL_HEIGHT_UNIT * s
    addMesh(
      parts,
      new THREE.BoxGeometry(wallWidth, wallHeight, wallDepth),
      wallMaterial,
      0,
      wallHeight / 2,
      0,
      house,
    )

    // Gabled roof: a 4-sided cone squashed on one axis reads as a ridge from
    // the game's fixed camera and costs three triangles more than a box.
    const roofHeight = 0.95 * s
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(wallWidth * 0.78, roofHeight, 4),
      roofMaterial,
    )
    parts.geometries.push(roof.geometry)
    roof.position.y = wallHeight + roofHeight / 2 - 0.02
    roof.rotation.y = Math.PI / 4
    roof.scale.z = (wallDepth / wallWidth) * 1.06
    roof.castShadow = true
    roof.receiveShadow = true
    house.add(roof)

    // Front door and two windows, on +Z so the row faces the path.
    addMesh(
      parts,
      new THREE.BoxGeometry(0.4 * s, 0.72 * s, 0.08),
      door,
      0,
      0.36 * s,
      wallDepth / 2,
      house,
    )
    for (const wx of [-wallWidth * 0.28, wallWidth * 0.28]) {
      addMesh(
        parts,
        new THREE.BoxGeometry(0.34 * s, 0.34 * s, 0.07),
        glass,
        wx,
        wallHeight * 0.66,
        wallDepth / 2,
        house,
      )
    }
    // Timber porch hood over the door — the second close-up detail
    // 建模视觉升级实施计划 §10 asks every model for, alongside the windows.
    addMesh(
      parts,
      new THREE.BoxGeometry(0.62 * s, 0.07, 0.34 * s),
      timber,
      0,
      0.78 * s,
      wallDepth / 2 + 0.13 * s,
      house,
    )
    for (const bx of [-0.24 * s, 0.24 * s]) {
      addMesh(
        parts,
        new THREE.CylinderGeometry(0.035 * s, 0.035 * s, 0.74 * s, 5),
        timber,
        bx,
        0.4 * s,
        wallDepth / 2 + 0.25 * s,
        house,
      )
    }

    // Chimney, the silhouette cue that says "house" at a distance.
    addMesh(
      parts,
      new THREE.BoxGeometry(0.22 * s, 0.7 * s, 0.22 * s),
      stone,
      wallWidth * 0.3,
      wallHeight + roofHeight * 0.55,
      -wallDepth * 0.2,
      house,
    )
  })

  // Small trees between and behind the cottages, at three sizes so the row
  // has a broken skyline rather than a flat one.
  const grove = createFeatureGroup(parts, 'Cottage Cluster Trees')
  const trees = [
    { x: -width * 0.47, z: depth * 0.24, height: 2.05 },
    { x: -width * 0.27, z: -depth * 0.32, height: 1.45 },
    { x: 0, z: depth * 0.3, height: 1.65 },
    { x: width * 0.27, z: -depth * 0.3, height: 1.85 },
    { x: width * 0.47, z: depth * 0.26, height: 1.6 },
  ] as const
  trees.forEach((tree, index) => {
    const foliage = createMaterial(parts, TREE_GREENS[(seed + index * 3) % TREE_GREENS.length]!)
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.07, 0.1, tree.height * 0.42, 6),
      trunk,
      tree.x,
      0.12 + tree.height * 0.21,
      tree.z,
      grove,
    )
    // Two stacked cones — a single cone reads as a traffic marker.
    addMesh(
      parts,
      new THREE.ConeGeometry(tree.height * 0.4, tree.height * 0.62, 7),
      foliage,
      tree.x,
      0.12 + tree.height * 0.58,
      tree.z,
      grove,
    )
    addMesh(
      parts,
      new THREE.ConeGeometry(tree.height * 0.3, tree.height * 0.5, 7),
      foliage,
      tree.x,
      0.12 + tree.height * 0.86,
      tree.z,
      grove,
    )
  })

  return parts
}

export const COTTAGE_CLUSTER_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'cottage-cluster-low-poly': createCottageClusterModel,
}
