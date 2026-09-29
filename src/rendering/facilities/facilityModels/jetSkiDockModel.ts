import * as THREE from 'three'

import {
  addMesh,
  createFacilityModelParts,
  createFeatureGroup,
  createMaterial,
} from './facilityModelCtx'
import { applyRideAnimation } from './facilityModelRuntime'
import type {
  FacilityModelBuildInput,
  FacilityModelBuilder,
  FacilityModelParts,
  RideAnimation,
} from './facilityModelTypes'
import { addPointedHull, sharedMaterial } from './waterCraftParts'
import {
  buildWaterfrontDock,
  excursionInLane,
  laneLengthFor,
  resolveDockLayout,
} from './waterfrontDock'
import { addThatchHut } from './waterfrontHut'

/**
 * 水上摩托 — 翡翠孤峰阶段 D 最早解锁的水上设施。见 docs/planning/翡翠孤峰-场景建设方案.md。
 *
 * 三台艇平时并排靠在浮码头外；每轮运行错开出港，各跑一条每趟重新随机的路线，再按顺序
 * 靠回来。第一版是三台在同一个"8"字上一直兜圈，不运行时就冻在水中间，看着像坏了。
 */
const JET_SKI_COLORS = [0xe8573f, 0x22a39a, 0xf2c14e] as const
const RIDER_VESTS = [0xf08a24, 0xf6e04b, 0xf08a24] as const

export function createJetSkiDockModel({
  definition,
  worldWidth,
  worldDepth,
  waterfront,
  facilityId,
}: Pick<
  FacilityModelBuildInput,
  'definition' | 'worldWidth' | 'worldDepth' | 'waterfront' | 'facilityId'
>): FacilityModelParts {
  const parts = createFacilityModelParts('Jet ski dock')
  const layout = resolveDockLayout(waterfront, worldDepth)

  addThatchHut(parts, {
    width: Math.min(2.8, worldWidth * 0.46),
    depth: Math.min(2.2, worldDepth * 0.4),
    z: -worldDepth * 0.12,
    wall: 0xefe2c2,
    roof: 0xcba35f,
    roofShade: 0xab8342,
    trim: 0xf2c14e,
  })
  // 一摞浮标和一块冲浪板：租赁点门口的杂物。
  const yard = createFeatureGroup(parts, 'Jet Ski Yard')
  const buoyRed = createMaterial(parts, 0xe8573f)
  const buoyWhite = createMaterial(parts, 0xf4f1ea)
  const board = createMaterial(parts, 0x22a39a)
  const pileX = worldWidth * 0.32
  const pileZ = worldDepth * 0.22
  addMesh(parts, new THREE.SphereGeometry(0.3, 8, 6), buoyRed, pileX, 0.3, pileZ, yard)
  addMesh(
    parts,
    new THREE.SphereGeometry(0.28, 8, 6),
    buoyWhite,
    pileX + 0.5,
    0.28,
    pileZ + 0.15,
    yard,
  )
  addMesh(
    parts,
    new THREE.SphereGeometry(0.26, 8, 6),
    buoyRed,
    pileX + 0.2,
    0.72,
    pileZ + 0.05,
    yard,
  )
  addMesh(
    parts,
    new THREE.CapsuleGeometry(0.26, 1.6, 3, 8),
    board,
    -worldWidth * 0.34,
    0.9,
    worldDepth * 0.2,
    yard,
    new THREE.Euler(0, 0, 0.18),
  )

  const lane = buildWaterfrontDock(parts, layout)
  const restY = layout.waterY
  const laneLength = laneLengthFor(definition, waterfront, 7)
  const inGame = Boolean(waterfront) && Boolean(definition.waterfront)
  const sideRoom = inGame
    ? Math.min(-definition.waterfront!.lane.minX, definition.waterfront!.lane.maxX)
    : 3.5
  const excursion = excursionInLane(lane, waterfront)
  // 远足时，自家的浮标摆到航线上当标杆：码头两侧各两个、略偏里外交错，三台艇到这儿会兜过去。
  const gates: [number, number][] = []
  if (excursion) {
    for (const direction of [1, -1])
      for (const [along, shift] of [
        [0.14, -1.2],
        [0.3, 1.4],
      ] as const) {
        const phi = excursion.startAngle + direction * along
        const r = excursion.radius + shift
        gates.push([excursion.cx + Math.cos(phi) * r, excursion.cz + Math.sin(phi) * r])
      }
    excursion.avoid = [...(excursion.avoid ?? []), ...gates.map(([x, z]) => ({ x, z }))]
  }
  const animation: RideAnimation = {
    kind: 'jet-ski-ride',
    // 一趟正好是一轮运行：运行开始时出港，运行结束时三台都已靠回泊位。
    cycleSeconds: definition.cycleDurationSeconds,
    // 近端离泊位留出约 5 的转弯半径：出港、回泊都是顺弯，不原地甩头。
    courseNearZ: 5.5,
    courseFarZ: Math.max(8, laneLength - 1),
    halfWidth: Math.max(1.6, sideRoom - 1.2),
    restY,
    seed: hashSeed(facilityId),
    // 开出礁环再横向走、绕过浮标回来；开不出去（画廊、四周都是障碍）就在骑行区里兜圈。
    excursion,
  }

  // 浮标：远足时是航线上的标杆；没有远足就散在骑行区四周，只圈出一片水。
  const course = createFeatureGroup(parts, 'Jet Ski Course', lane)
  const edge = animation.halfWidth + 1.3
  const markers: [number, number][] = excursion
    ? gates
    : [
        [-edge, animation.courseNearZ + 1.5],
        [edge, animation.courseNearZ + 2.5],
        [-edge * 0.9, animation.courseFarZ * 0.62],
        [edge * 0.95, animation.courseFarZ * 0.55],
        [0.8, animation.courseFarZ + 1.4],
      ]
  markers.forEach(([x, z], index) => {
    addMesh(
      parts,
      new THREE.SphereGeometry(0.34, 8, 6),
      index % 2 ? buoyWhite : buoyRed,
      x,
      restY + 0.12,
      z,
      course,
    )
  })

  const fleet = new THREE.Group()
  fleet.name = 'Jet Ski Fleet'
  lane.add(fleet)
  parts.animatedRoot = fleet
  JET_SKI_COLORS.forEach((color, index) => {
    const ski = new THREE.Group()
    ski.name = `Jet Ski ${index + 1}`
    ski.userData.skiIndex = index
    fleet.add(ski)
    buildJetSki(parts, ski, color, RIDER_VESTS[index]!)
  })
  parts.followTarget = fleet.children[0] ?? fleet
  parts.wakeSources = fleet.children.map((object) => ({ object, scale: 0.62 }))
  parts.animation = animation
  // 建好就停在泊位上。
  applyRideAnimation(fleet, animation, 0)
  return parts
}

/** facilityId → 路线种子：同一台设施重载后路线不变。 */
function hashSeed(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return (hash >>> 0) % 100000
}

/**
 * 一台水上摩托：尖头艇身、车头罩与把手座、座垫、后脚踏，骑手前倾扶把。
 *
 * 全景下一台艇只有十几像素，读出"水上摩托"靠的是三件事：艇身上翘的车头罩、艇上那个
 * 前倾的骑手、艇尾的白浪（尾浪由渲染器画）。
 */
function buildJetSki(
  parts: FacilityModelParts,
  ski: THREE.Group,
  color: number,
  vest: number,
): void {
  addPointedHull(parts, ski, { length: 2.4, beam: 0.92, height: 0.34, draft: 0.14, color })
  const body = sharedMaterial(parts, color)
  const trim = sharedMaterial(parts, 0xf4f1ea)
  const dark = sharedMaterial(parts, 0x2b3138)
  // 车头罩：艇身前段上翘的一块，是水上摩托区别于小艇的剪影。
  addMesh(
    parts,
    new THREE.BoxGeometry(0.62, 0.22, 0.8),
    body,
    0,
    0.3,
    0.55,
    ski,
    new THREE.Euler(-0.28, 0, 0),
  )
  addMesh(parts, new THREE.BoxGeometry(0.64, 0.05, 0.6), trim, 0, 0.23, 0.02, ski)
  // 把手座 + 把手。
  addMesh(
    parts,
    new THREE.BoxGeometry(0.26, 0.2, 0.22),
    dark,
    0,
    0.5,
    0.28,
    ski,
    new THREE.Euler(-0.35, 0, 0),
  )
  addMesh(parts, new THREE.BoxGeometry(0.66, 0.05, 0.05), dark, 0, 0.6, 0.24, ski)
  // 座垫与后脚踏。
  addMesh(parts, new THREE.BoxGeometry(0.36, 0.14, 0.8), dark, 0, 0.36, -0.4, ski)
  addMesh(parts, new THREE.BoxGeometry(0.7, 0.04, 0.5), dark, 0, 0.2, -0.95, ski)
  addLeaningRider(parts, ski, vest)
}

/** 前倾的骑手：身体压低向前、双臂伸向把手。 */
function addLeaningRider(parts: FacilityModelParts, ski: THREE.Group, vestColor: number): void {
  const vest = sharedMaterial(parts, vestColor)
  const skin = sharedMaterial(parts, 0xf1b58a)
  const shorts = sharedMaterial(parts, 0x2a6f9a)
  addMesh(parts, new THREE.BoxGeometry(0.34, 0.16, 0.42), shorts, 0, 0.5, -0.36, ski)
  addMesh(
    parts,
    new THREE.CapsuleGeometry(0.16, 0.3, 3, 8),
    vest,
    0,
    0.78,
    -0.2,
    ski,
    new THREE.Euler(0.45, 0, 0),
  )
  addMesh(parts, new THREE.SphereGeometry(0.16, 8, 6), skin, 0, 1.06, -0.04, ski)
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.08, 0.08, 0.46),
      skin,
      side * 0.2,
      0.74,
      0.08,
      ski,
      new THREE.Euler(0.35, 0, 0),
    )
  }
}

export const JET_SKI_DOCK_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'jet-ski-dock-low-poly': createJetSkiDockModel,
}
