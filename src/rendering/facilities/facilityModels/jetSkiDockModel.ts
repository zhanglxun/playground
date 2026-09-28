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
import { addPointedHull, addSeatedRider, sharedMaterial } from './waterCraftParts'
import {
  buildWaterfrontDock,
  laneLengthFor,
  resolveDockLayout,
  WATERFRONT_PARK_GAP,
} from './waterfrontDock'
import { addThatchHut } from './waterfrontHut'

/**
 * 水上摩托 — 翡翠孤峰阶段 D 最早解锁的水上设施。见 docs/planning/翡翠孤峰-场景建设方案.md。
 *
 * 三台水上摩托在码头外的浮标赛道上跑 "8" 字，按 1/3 圈错开（经过交叉点的时刻均匀
 * 相隔 1/6 圈，不会在中间撞上）；浮码头旁边再系着一台备用的。
 */
const JET_SKI_COLORS = [0xe8573f, 0x22a39a, 0xf2c14e] as const
const RIDER_VESTS = [0xf08a24, 0xf6e04b, 0xf08a24] as const

export function createJetSkiDockModel({
  definition,
  worldWidth,
  worldDepth,
  waterfront,
}: Pick<
  FacilityModelBuildInput,
  'definition' | 'worldWidth' | 'worldDepth' | 'waterfront'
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
  const laneLength = laneLengthFor(definition, waterfront, 6)
  const inGame = Boolean(waterfront) && Boolean(definition.waterfront)
  const sideRoom = inGame
    ? Math.min(-definition.waterfront!.lane.minX, definition.waterfront!.lane.maxX)
    : 3.5
  const radiusZ = Math.max(1.6, (laneLength - 2) / 2)
  const animation: RideAnimation = {
    kind: 'jet-ski-slalom',
    centerZ: radiusZ + 1.5,
    radiusX: Math.max(1.4, sideRoom - 1.5),
    radiusZ,
    restY,
  }

  // 浮标赛道：两头各一个、"8" 字两翼外侧各两个。
  const course = createFeatureGroup(parts, 'Jet Ski Course', lane)
  const markers: [number, number][] = [
    [0, animation.centerZ - radiusZ - 1.4],
    [0, animation.centerZ + radiusZ + 1.4],
    [animation.radiusX + 1.2, animation.centerZ + radiusZ * 0.7],
    [-(animation.radiusX + 1.2), animation.centerZ + radiusZ * 0.7],
    [animation.radiusX + 1.2, animation.centerZ - radiusZ * 0.7],
    [-(animation.radiusX + 1.2), animation.centerZ - radiusZ * 0.7],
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

  const slalom = new THREE.Group()
  slalom.name = 'Jet Ski Slalom'
  lane.add(slalom)
  parts.animatedRoot = slalom
  JET_SKI_COLORS.forEach((color, index) => {
    const ski = new THREE.Group()
    ski.name = `Jet Ski ${index + 1}`
    ski.userData.slalomPhase = index / JET_SKI_COLORS.length
    slalom.add(ski)
    buildJetSki(parts, ski, color, RIDER_VESTS[index]!, true)
  })
  parts.followTarget = slalom.children[0] ?? slalom
  parts.wakeSources = slalom.children.map((object) => ({ object, scale: 0.62 }))
  parts.animation = animation
  applyRideAnimation(slalom, animation, 0)

  // 系在浮码头旁的备用艇：停靠点在浮码头外 `WATERFRONT_PARK_GAP`，它贴着浮码头一侧。
  const spare = new THREE.Group()
  spare.name = 'Moored Jet Ski'
  spare.position.set(2.2, restY, -WATERFRONT_PARK_GAP + 1.6)
  spare.rotation.y = Math.PI / 2
  lane.add(spare)
  buildJetSki(parts, spare, 0xf4f1ea, 0, false)
  return parts
}

/** 一台水上摩托：艇身、座垫、把手，有人骑时加一位穿救生衣的游客与尾浪。 */
function buildJetSki(
  parts: FacilityModelParts,
  ski: THREE.Group,
  color: number,
  vest: number,
  ridden: boolean,
): void {
  addPointedHull(parts, ski, { length: 2.3, beam: 0.9, height: 0.42, draft: 0.16, color })
  const seat = sharedMaterial(parts, 0x2b3138)
  addMesh(parts, new THREE.BoxGeometry(0.42, 0.16, 0.95), seat, 0, 0.34, -0.25, ski)
  addMesh(
    parts,
    new THREE.BoxGeometry(0.5, 0.26, 0.3),
    seat,
    0,
    0.4,
    0.45,
    ski,
    new THREE.Euler(-0.4, 0, 0),
  )
  addMesh(parts, new THREE.BoxGeometry(0.62, 0.05, 0.05), seat, 0, 0.58, 0.42, ski)
  if (!ridden) return
  addSeatedRider(parts, ski, 0, 0.32, -0.2, vest)
}

export const JET_SKI_DOCK_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'jet-ski-dock-low-poly': createJetSkiDockModel,
}
