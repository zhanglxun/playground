import * as THREE from 'three'

import { distanceToPolygon, outwardNormals, resamplePolygon } from '../shared/polygonField'
import { seedUnit, smoothstep } from '../shared/proceduralMath'
import { harborReserveDistance } from './cliffFortressBay'
import { COLUMN_FOOT_Y, ROCK_VARIANTS, type RockChunk } from './cliffFortressColumns'
import { ISLANDS, islandAt } from './cliffFortressLand'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

/**
 * 礁石带：概念图俯视里第二显眼的东西（仅次于崖顶植被）。
 *
 * 整座岛被一圈深色礁岩、海蚀柱和水下暗礁包住，每块露出水面的石头外面都绕着白沫，
 * 岸线因此是"碎"的，不是一条光滑曲线。迎浪的外岸与岬角最密、离岸最远；湾里几乎没有。
 *
 * 两类（水下暗礁试过用压扁的石块做，透过水面读成一块块方砖，改回由海床顶点色表达）：
 * - **礁岩**：露出水面 0.3～1.8 的深色石块，成簇散在离岸 0.8～8 的浅台上。
 * - **海蚀柱**：几根高出水面 4～9 的层叠石柱，站在岬角外（`layout.seaStack` 是其中一根）。
 *
 * 石块复用崖壁的倒角石块模板（`rockChunkGeometry`），走同一套实例化批次。
 * 露出水面的石头要并进海岸距离场（见 {@link reefFootprints}），泡沫才会绕它们一圈。
 */

const WINDWARD = new THREE.Vector2(0.8, -0.6).normalize()
const BAY: readonly number[] = CLIFF_LAYOUT.bay.boatWaterCenter
const LANE: readonly (readonly number[])[] = CLIFF_LAYOUT.bay.approachLane
const BRIDGE: readonly (readonly number[])[] = CLIFF_LAYOUT.bridge
/** 原石拱桥的走向（桥与岩柱 2026-11-10 撤掉，两岛改由陆地颈连通）。 */
const OLD_BRIDGE_CHANNEL: readonly (readonly number[])[] = [
  [15, -12.5],
  [22.5, 12],
  [30.8, 27],
  [47.6, 28.3],
]

/** 机场陆地颈（拱洞）下的海峡中线。 */
const NORTH_CHANNEL: readonly (readonly number[])[] = [
  CLIFF_LAYOUT.neckNorth.from,
  CLIFF_LAYOUT.neckNorth.to,
]

const WET = [0x7d7061, 0x8a7a68, 0x716659, 0x93826a].map((c) => new THREE.Color(c))
const STACK = [0xc9a57a, 0xbf9d77, 0xd2b58e].map((c) => new THREE.Color(c))

export interface Reefs {
  rocks: RockChunk[]
  stacks: RockChunk[]
}

/** 湾度：湾心 1，出湾口 0。湾里水静，礁石少。 */
function bayShelter(x: number, z: number): number {
  return 1 - smoothstep(Math.hypot((x - BAY[0]!) / 16, (z - BAY[1]!) / 22), 0.6, 1.2)
}

function nearPolyline(x: number, z: number, line: readonly (readonly number[])[], radius: number) {
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i]!,
      [bx, bz] = line[i + 1]!
    const dx = bx! - ax!,
      dz = bz! - az!
    const t = Math.max(0, Math.min(1, ((x - ax!) * dx + (z - az!) * dz) / (dx * dx + dz * dz)))
    if (Math.hypot(x - ax! - t * dx, z - az! - t * dz) < radius) return true
  }
  return false
}

function landDistance(x: number, z: number): number {
  let distance = Infinity
  for (const island of ISLANDS)
    distance = Math.min(distance, distanceToPolygon(x, z, island.outline))
  return distance
}

/** 礁石能不能放在这里：在水里、离岸够远、不压航道与桥下水面。 */
function clearWater(x: number, z: number, radius: number): boolean {
  if (islandAt(x, z)) return false
  if (landDistance(x, z) < radius * 0.7 + 0.5) return false
  if (Math.hypot(x - BAY[0]!, z - BAY[1]!) < 7) return false
  if (nearPolyline(x, z, LANE, 4 + radius)) return false
  // 桥下水道留干净：礁石落在桥身与崖壁的双重阴影里会读成一个黑块。
  if (nearPolyline(x, z, BRIDGE, 5 + radius)) return false
  // 原石拱桥那条水道（村落东侧到要塞西侧）：桥撤了，这片水面保持干净，不长零碎礁石。
  if (nearPolyline(x, z, OLD_BRIDGE_CHANNEL, 7 + radius)) return false
  // 机场陆地颈的拱下海峡：同样留干净，礁石会挡在拱洞里。
  if (nearPolyline(x, z, NORTH_CHANNEL, 8 + radius)) return false
  // 湾头东角的打捞码头：码头台、栈桥与下水点那片水留干净（礁石会顶穿台面、堵住栈桥）。
  if (harborReserveDistance(x, z) < radius + 0.6) return false
  return true
}

function chunk(
  x: number,
  y: number,
  z: number,
  size: readonly [number, number, number],
  seed: number,
  tint: THREE.Color,
): RockChunk {
  const q = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(
      (seedUnit(seed) - 0.5) * 0.5,
      seedUnit(seed + 1) * Math.PI * 2,
      (seedUnit(seed + 2) - 0.5) * 0.5,
    ),
  )
  return {
    position: [x, y, z],
    size,
    quaternion: [q.x, q.y, q.z, q.w],
    variant: Math.floor(seedUnit(seed + 3) * ROCK_VARIANTS),
    tint,
  }
}

export function collectReefs(): Reefs {
  const rocks: RockChunk[] = []
  const stacks: RockChunk[] = []
  const stackSites: Array<[number, number, number]> = [
    [CLIFF_LAYOUT.seaStack[0]!, CLIFF_LAYOUT.seaStack[1]!, 8.5],
  ]

  for (const island of ISLANDS) {
    const outline = resamplePolygon(island.outline, 1.5)
    const normals = outwardNormals(outline)
    outline.forEach(([x, z], i) => {
      const [nx, nz] = normals[i]!
      const seed = x * 7.13 + z * 3.71
      const exposure = smoothstep(nx * WINDWARD.x + nz * WINDWARD.y, -0.2, 0.8)
      const shelter = bayShelter(x, z)
      // 岬角：轮廓在这里向外凸得越厉害（前后法线夹角越大且向外弯），礁越多。
      const prev = normals[(i - 3 + normals.length) % normals.length]!
      const next = normals[(i + 3) % normals.length]!
      const turn = 1 - (prev[0] * next[0] + prev[1] * next[1])
      const chance = (0.16 + 0.3 * exposure + 0.7 * turn) * (1 - 0.9 * shelter)
      if (seedUnit(seed) > chance) return
      // 一簇 1～4 块，迎浪侧离岸更远。
      const count = 1 + Math.floor(seedUnit(seed + 1.3) * (1.6 + 1.6 * exposure))
      for (let k = 0; k < count; k++) {
        const s = seed + k * 17.3
        const reach = 1.4 + seedUnit(s + 2.1) * (3 + 5 * exposure)
        const side = (seedUnit(s + 3.7) - 0.5) * 3.2
        const px = x + nx * reach - nz * side
        const pz = z + nz * reach + nx * side
        const r = 0.4 + Math.pow(seedUnit(s + 4.9), 2.6) * 1.7
        if (!clearWater(px, pz, r)) continue
        const height = r * (0.8 + seedUnit(s + 5.3) * 0.7)
        const emerged = 0.25 + seedUnit(s + 6.1) * Math.min(1.6, r * 0.8)
        rocks.push(
          chunk(
            px,
            emerged - height / 2,
            pz,
            [r * 2, height, r * 1.7],
            s + 7,
            WET[Math.floor(seedUnit(s + 8.3) * WET.length)]!.clone().multiplyScalar(
              0.9 + seedUnit(s + 9.1) * 0.25,
            ),
          ),
        )
      }
      // 海蚀柱：迎浪的岬角外，少量。
      if (turn > 0.18 && exposure > 0.4 && seedUnit(seed + 21.1) < 0.12) {
        const reach = 4.5 + seedUnit(seed + 22.3) * 3
        const px = x + nx * reach,
          pz = z + nz * reach
        if (
          clearWater(px, pz, 2.5) &&
          stackSites.every(([sx, sz]) => Math.hypot(sx - px, sz - pz) > 18)
        )
          stackSites.push([px, pz, 4 + seedUnit(seed + 23.9) * 4])
      }
    })
  }

  // 海蚀柱：几块倒角石块层层叠起，上小下大，顶上略歪。
  stackSites.forEach(([x, z, height], index) => {
    const seed = index * 91.7 + x
    const layers = 3 + Math.floor(height / 3)
    let y = COLUMN_FOOT_Y
    const layerHeight = (height - COLUMN_FOOT_Y) / layers
    for (let k = 0; k < layers; k++) {
      const t = k / layers
      const radius = (2.6 - t * 1.2) * (0.9 + seedUnit(seed + k) * 0.25)
      const tint = STACK[Math.floor(seedUnit(seed + k * 3.3) * STACK.length)]!.clone()
      if (k === 0) tint.multiplyScalar(0.62)
      stacks.push(
        chunk(
          x + (seedUnit(seed + k * 5.1) - 0.5) * 0.6,
          y + layerHeight / 2,
          z + (seedUnit(seed + k * 6.7) - 0.5) * 0.6,
          [radius * 2, layerHeight * 1.12, radius * 1.8],
          seed + k * 11,
          tint,
        ),
      )
      y += layerHeight
    }
    // 柱脚一圈湿礁。
    for (let k = 0; k < 5; k++) {
      const angle = (k / 5) * Math.PI * 2 + seed
      const r = 0.8 + seedUnit(seed + 40 + k) * 1.2
      rocks.push(
        chunk(
          x + Math.cos(angle) * 3.2,
          0.2 - r * 0.35,
          z + Math.sin(angle) * 3.2,
          [r * 2, r * 1.3, r * 1.8],
          seed + 50 + k,
          WET[k % WET.length]!.clone(),
        ),
      )
    }
  })
  return { rocks, stacks }
}

/** 露出水面的石头在海岸距离场里算陆地（泡沫绕它们一圈），用它们的水平半径。 */
export function reefFootprints(reefs: Reefs): Array<[number, number, number]> {
  return [...reefs.rocks, ...reefs.stacks]
    .filter((rock) => rock.position[1] + rock.size[1] / 2 > 0.1)
    .map((rock) => [
      rock.position[0],
      rock.position[2],
      Math.max(rock.size[0], rock.size[2]) * 0.42 + 0.35,
    ])
}
