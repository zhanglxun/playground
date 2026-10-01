import * as THREE from 'three'

import { outwardNormals, resamplePolygon } from '../shared/polygonField'
import { seedUnit, smoothstep } from '../shared/proceduralMath'
import { ROCK_VARIANTS, type RockChunk } from './cliffFortressColumns'
import { trailStrength } from './cliffFortressGround'
import { GROUND_Y, ISLANDS, baySlopeHeight, islandAt, nearBridge } from './cliffFortressLand'
import { terrainAt } from './cliffFortressTerrain'

/**
 * 崖顶岩盘：从草里微微露出的灰白平板岩，沿崖沿成片分布。
 *
 * 概念图（rock-02 下方、lighthouse-studies）里最有辨识度的是灯塔岬朝外海那一侧：
 * 草地到崖沿之间铺着一片片错落的厚石板，灰白带暖，缝里长草。其余崖沿零星有一些。
 *
 * - 只落在崖沿以内 0.3～4 的保留带（不可建），不压土路。
 * - 灯塔岬（主岛 z > 40）朝外海的一侧（外法线偏向 (-0.45, 0.9)）最密，别处稀疏。
 * - 每块是压扁的倒角石块，顶面高出草地 0.15～0.55，微微倾斜，彼此错开。
 */

const SHELF_TINTS = [0xcfc3a8, 0xc3b597, 0xb8a98d, 0xd6c9ad].map((c) => new THREE.Color(c))
const SEAWARD = new THREE.Vector2(-0.45, 0.9).normalize()

export function collectShelves(): RockChunk[] {
  const shelves: RockChunk[] = []
  for (const island of ISLANDS) {
    const outline = resamplePolygon(island.outline, 1.6)
    const normals = outwardNormals(outline)
    outline.forEach(([x, z], i) => {
      const [nx, nz] = normals[i]!
      const seed = x * 5.31 + z * 9.17
      const cape = island.id === 'main' ? smoothstep(z, 36, 50) : 0.25
      const seaward = smoothstep(nx * SEAWARD.x + nz * SEAWARD.y, -0.1, 0.6)
      const chance = 0.06 + 0.7 * cape * seaward
      if (seedUnit(seed) > chance) return
      const count = 1 + Math.floor(seedUnit(seed + 1.1) * (1 + 3 * cape * seaward))
      for (let k = 0; k < count; k++) {
        const s = seed + k * 13.7
        const inward = 0.5 + seedUnit(s + 2.3) * 3.4
        const side = (seedUnit(s + 3.1) - 0.5) * 2.4
        const px = x - nx * inward - nz * side
        const pz = z - nz * inward + nx * side
        if (!islandAt(px, pz) || terrainAt(px, pz) === 'buildable') continue
        if (trailStrength(px, pz) > 0.3) continue
        if (nearBridge(px, pz, 3)) continue
        // 湾头缓坡是村落，岩盘夹在房子中间很突兀。
        if (baySlopeHeight(px, pz) !== undefined) continue
        const lift = 0.15 + seedUnit(s + 4.7) * 0.4
        const thick = 0.9 + seedUnit(s + 5.3) * 0.5
        const q = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(
            (seedUnit(s + 6.1) - 0.5) * 0.12,
            Math.atan2(nx, nz) + (seedUnit(s + 6.9) - 0.5) * 0.7,
            (seedUnit(s + 7.7) - 0.5) * 0.12,
          ),
        )
        shelves.push({
          position: [px, GROUND_Y + lift - thick / 2, pz],
          size: [1.8 + seedUnit(s + 8.3) * 2.2, thick, 1.4 + seedUnit(s + 9.1) * 1.6],
          quaternion: [q.x, q.y, q.z, q.w],
          variant: Math.floor(seedUnit(s + 10.3) * ROCK_VARIANTS),
          tint: SHELF_TINTS[Math.floor(seedUnit(s + 11.9) * SHELF_TINTS.length)]!.clone(),
        })
      }
    })
  }
  return shelves
}
