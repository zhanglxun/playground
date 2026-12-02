import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { bakedGeometry } from '../cliffFortress/defense/models/polyfork/geometry'
import rowboatData from '../cliffFortress/defense/models/polyfork/optimized/rowboat-c42d85.json'
import fishingBoatData from '../cliffFortress/defense/models/polyfork/optimized/small-fishing-boat-4ac0e3.json'
import { distanceToBoardwalk, PAVILION } from './tidalScenery'
import type { TideState } from './tidalTide'
import { creekCarve, flatU, tidalCreeks, tidalHeight } from './tidalTerrain'

/**
 * 搁浅的船（T4）：涨潮时浮在水上轻轻摇，退潮后船底贴着泥、歪向一侧躺着。
 *
 * 资产：按 `AGENTS.md` 先查项目现有模型——仓库里已经有离线烘焙、减过面的 Polyfork
 * 划艇与小渔船（崖岛海防候选，CC BY 4.0，出处与署名随几何体保存在
 * `geometry.userData.asset`）。这里只改姿态，不改几何。
 */

interface BoatSpec {
  id: string
  data: typeof rowboatData | typeof fishingBoatData
  /** 吃水（米）：水深超过它船就浮起来。 */
  draft: number
  /** 搁浅时歪多少（弧度）。 */
  heel: number
  /** 船长的一半（模型沿 z）。 */
  halfLength: number
}

const ROWBOAT: BoatSpec = {
  id: 'rowboat',
  data: rowboatData,
  draft: 0.16,
  heel: 0.2,
  halfLength: 1.5,
}
const FISHING: BoatSpec = {
  id: 'fishing-boat',
  data: fishingBoatData,
  draft: 0.42,
  heel: 0.24,
  halfLength: 3.4,
}

export interface BoatMooring {
  spec: BoatSpec
  x: number
  z: number
  yaw: number
}

/** 船底（龙骨首、中、尾）下的地面：取最低的一点，船就不会悬空。 */
function keelGround(m: BoatMooring): number {
  const dx = Math.sin(m.yaw) * m.spec.halfLength * 0.8,
    dz = Math.cos(m.yaw) * m.spec.halfLength * 0.8
  return Math.min(
    tidalHeight(m.x, m.z),
    tidalHeight(m.x + dx, m.z + dz),
    tidalHeight(m.x - dx, m.z - dz),
  )
}

/** 停船的位置：划艇在观潮亭东边的平泥上；小渔船泊在一条主潮沟中段的沟底。 */
export function boatMoorings(): BoatMooring[] {
  // 划艇：从亭子东侧往外找第一块船身下面没有潮沟的地方。
  let rowboat: BoatMooring | undefined
  for (let r = 0; r < 30 && !rowboat; r += 0.5)
    for (const [dx, dz] of [
      [1, 0.3],
      [1, -0.5],
      [0.6, 1],
    ] as const) {
      const x = PAVILION.x + PAVILION.width / 2 + 3 + dx * r,
        z = PAVILION.z + dz * r
      const candidate = { spec: ROWBOAT, x, z, yaw: 0.9 }
      const clear = [-1.6, 0, 1.6].every(
        (k) => creekCarve(x + Math.sin(0.9) * k, z + Math.cos(0.9) * k) < 0.02,
      )
      if (clear && distanceToBoardwalk(x, z) > 2.5) {
        rowboat = candidate
        break
      }
    }
  // 小渔船：主沟（0 级、宽 4 以上）里泥滩中段、离 x = -20 最近的一段，船头顺着沟。
  const { segments } = tidalCreeks()
  let best = segments[0]!
  let bestScore = Infinity
  for (const s of segments) {
    if (s.order !== 0 || s.wa < 4) continue
    const u = flatU(s.ax, s.az)
    if (u < 0.42 || u > 0.62) continue
    const score = Math.abs(s.ax + 20)
    if (score < bestScore) {
      bestScore = score
      best = s
    }
  }
  const fishing = {
    spec: FISHING,
    x: best.ax,
    z: best.az,
    yaw: Math.atan2(best.bx - best.ax, best.bz - best.az),
  }
  return [rowboat ?? { spec: ROWBOAT, x: PAVILION.x + 12, z: PAVILION.z, yaw: 0.9 }, fishing]
}

export interface BoatPose {
  y: number
  roll: number
  pitch: number
  /** 0 = 完全浮着，1 = 完全躺在泥上。 */
  grounded: number
}

/** 船的姿态：浮起高度 = 潮位 − 吃水；地面比它高就躺在地上并歪向一侧。 */
export function boatPose(m: BoatMooring, level: number, time: number): BoatPose {
  const ground = keelGround(m) - 0.04
  const floatY = level - m.spec.draft
  const grounded = THREE.MathUtils.smoothstep(ground - floatY, -0.04, 0.22)
  const bob = (1 - grounded) * Math.sin(time * 1.1 + m.x) * 0.035
  return {
    y: Math.max(floatY, ground) + bob,
    roll: grounded * m.spec.heel + (1 - grounded) * Math.sin(time * 0.9 + m.z) * 0.03,
    pitch: (1 - grounded) * Math.sin(time * 0.7 + m.x * 0.3) * 0.015 + grounded * 0.035,
    grounded,
  }
}

export interface TidalBoats {
  group: THREE.Group
  moorings: BoatMooring[]
  update(state: TideState, time: number): void
  dispose(): void
}

export function createTidalBoats(): TidalBoats {
  const group = new THREE.Group()
  group.name = '搁浅的船'
  const material = new THREE.MeshStandardMaterial({
    name: '船',
    vertexColors: true,
    roughness: 0.7,
    flatShading: true,
  })
  const geometries: THREE.BufferGeometry[] = []
  const moorings = boatMoorings()
  const boats = moorings.map((mooring) => {
    const boat = new THREE.Group()
    boat.name = mooring.spec.id === 'rowboat' ? '划艇' : '小渔船'
    // 各部件同一个材质：合成一个网格，一条船一次绘制（原来每个部件一次）。
    const parts = Object.values(mooring.spec.data.meshes).map((mesh) =>
      bakedGeometry(mesh, mooring.spec.data),
    )
    const merged = mergeGeometries(parts, false)
    if (merged) {
      merged.userData.asset = parts[0]!.userData.asset
      parts.forEach((g) => g.dispose())
    }
    for (const geometry of merged ? [merged] : parts) {
      geometries.push(geometry)
      const part = new THREE.Mesh(geometry, material)
      part.castShadow = true
      part.receiveShadow = true
      boat.add(part)
    }
    group.add(boat)
    return { boat, mooring }
  })
  const euler = new THREE.Euler(0, 0, 0, 'YXZ')
  return {
    group,
    moorings,
    update(state, time) {
      for (const { boat, mooring } of boats) {
        const pose = boatPose(mooring, state.level, time)
        boat.position.set(mooring.x, pose.y, mooring.z)
        euler.set(pose.pitch, mooring.yaw, pose.roll)
        boat.quaternion.setFromEuler(euler)
      }
    },
    dispose() {
      geometries.forEach((g) => g.dispose())
      material.dispose()
    },
  }
}
