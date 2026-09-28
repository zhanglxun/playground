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
import {
  addParagliderCanopy,
  addParagliderPilot,
  type ParagliderWingColors,
} from './paraglidingModel'
import { addPointedHull, addSeatedRider } from './waterCraftParts'
import {
  buildWaterfrontDock,
  excursionInLane,
  laneLengthFor,
  resolveDockLayout,
} from './waterfrontDock'
import { addThatchHut } from './waterfrontHut'

/**
 * 摩托艇拖曳伞 — 翡翠孤峰阶段 D。见 docs/planning/翡翠孤峰-场景建设方案.md。
 *
 * 管理员提出滑翔伞与摩托艇"联动：通过摩托艇提供动力去滑翔"。这就是真实海滩上的
 * 拖曳伞：快艇在码头外出港，拖绳放出、伞被拉上天，外海回转一圈后收绳，伞降回艇尾
 * 平台，艇停回码头。伞**直接复用滑翔伞那片伞翼**（`addParagliderWing`），只换配色。
 *
 * 艇、伞、拖绳是动画根下的三个独立子节点，由 `tow-parasail` 运行时分别摆放——伞沿
 * 艇刚走过的路径落后一段拖绳，转弯时被甩在外侧再跟上来，不是挂在艇后的一根吊杆。
 */

const PARASAIL_SCALE = 1.8

/** 拖曳伞配色：红黄相间，远处和滑翔伞的绿伞分得开。 */
const PARASAIL_COLORS: ParagliderWingColors = {
  canopy: 0xe8573f,
  band: 0xf6c945,
  edge: 0xa8352a,
  harness: 0x3b4a5a,
  riser: 0xe8e0cc,
  skin: 0xf1b58a,
  jacket: 0xf08a24,
}

export function createParasailTowModel({
  definition,
  worldWidth,
  worldDepth,
  waterfront,
}: Pick<
  FacilityModelBuildInput,
  'definition' | 'worldWidth' | 'worldDepth' | 'waterfront'
>): FacilityModelParts {
  const parts = createFacilityModelParts('Parasail tow')
  const layout = resolveDockLayout(waterfront, worldDepth)

  addThatchHut(parts, {
    width: Math.min(3.2, worldWidth * 0.42),
    depth: Math.min(2.4, worldDepth * 0.4),
    z: -worldDepth * 0.14,
    wall: 0xeadbb8,
    roof: 0xcaa05c,
    roofShade: 0xa9803f,
    trim: 0xe8573f,
  })
  // 救生衣架：一排橙色救生衣挂在横杆上，是"要下水"的最直接信号。
  const yard = createFeatureGroup(parts, 'Parasail Yard')
  const rack = createMaterial(parts, 0x6b4d31)
  const vest = createMaterial(parts, 0xf08a24)
  const rackX = worldWidth * 0.3
  const rackZ = worldDepth * 0.22
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.08, 1.2, 0.08),
      rack,
      rackX + side * 0.8,
      0.6,
      rackZ,
      yard,
    )
  }
  addMesh(parts, new THREE.BoxGeometry(1.7, 0.06, 0.06), rack, rackX, 1.15, rackZ, yard)
  for (let index = 0; index < 4; index += 1) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.28, 0.42, 0.14),
      vest,
      rackX - 0.54 + index * 0.36,
      0.86,
      rackZ,
      yard,
    )
  }
  // 桌上叠着的备用伞布。
  const table = createMaterial(parts, 0x9c7650)
  const cloth = createMaterial(parts, 0xf6c945)
  addMesh(
    parts,
    new THREE.BoxGeometry(1.1, 0.08, 0.7),
    table,
    -worldWidth * 0.3,
    0.7,
    worldDepth * 0.2,
    yard,
  )
  for (const x of [-0.45, 0.45]) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.08, 0.7, 0.6),
      table,
      -worldWidth * 0.3 + x,
      0.35,
      worldDepth * 0.2,
      yard,
    )
  }
  addMesh(
    parts,
    new THREE.BoxGeometry(0.8, 0.18, 0.5),
    cloth,
    -worldWidth * 0.3,
    0.83,
    worldDepth * 0.2,
    yard,
  )

  const lane = buildWaterfrontDock(parts, layout)

  const tow = new THREE.Group()
  tow.name = 'Tow Parasail'
  lane.add(tow)
  parts.animatedRoot = tow

  const boat = new THREE.Group()
  boat.name = 'Tow Boat'
  tow.add(boat)
  buildTowBoat(parts, boat)

  const sail = new THREE.Group()
  sail.name = 'Tow Sail'
  tow.add(sail)
  // 伞衣单独成组、放大 1.8 倍并随放伞程度张开（运行时按 `baseScale` 缩放）；
  // 吊带上的游客留在外层，始终是原尺寸——坐在艇尾等起飞，再被慢慢拉上天。
  const canopy = new THREE.Group()
  canopy.name = 'Tow Sail Canopy'
  canopy.userData.baseScale = PARASAIL_SCALE
  canopy.scale.setScalar(PARASAIL_SCALE)
  sail.add(canopy)
  addParagliderCanopy(parts, canopy, PARASAIL_COLORS)
  addParagliderPilot(parts, sail, PARASAIL_COLORS)
  // 拖绳挂在吊带座板上（伞翼原点就是吊带）。
  sail.userData.harnessY = 0.3
  // 镜头跟随跟的是伞上的游客，不是开船的人。
  parts.followTarget = sail

  const ropeMaterial = createMaterial(parts, 0xf2ecde)
  const lineGeometry = new THREE.CylinderGeometry(0.035, 0.035, 1, 4)
  parts.geometries.push(lineGeometry)
  const line = new THREE.Mesh(lineGeometry, ropeMaterial)
  line.name = 'Tow Line'
  line.castShadow = false
  line.visible = false
  tow.add(line)

  const inGame = Boolean(waterfront)
  const laneLength = laneLengthFor(definition, waterfront, 9)
  const sideRoom = inGame && definition.waterfront ? -definition.waterfront.lane.minX : 6
  // 跑道形大圈：两头各一个半圆，远端贴着航道尽头，近端离码头留出一个半径多。
  const turnRadius = Math.max(1.6, (sideRoom - 2) / 2)
  const animation: RideAnimation = {
    kind: 'tow-parasail',
    turnRadius,
    farZ: laneLength - turnRadius - 1,
    nearZ: Math.min(turnRadius + 3, (laneLength - turnRadius - 1) * 0.6),
    restY: layout.waterY,
    sailHeight: inGame ? 14 : 3.6,
    towLength: inGame ? 15 : 3.4,
    excursion: excursionInLane(lane, waterfront),
  }
  parts.animation = animation
  applyRideAnimation(tow, animation, 0)
  parts.wakeSources = [{ object: boat, scale: 1.1 }]
  return parts
}

/** 拖伞快艇：白艇身、珊瑚色腰线、挡风玻璃、驾驶员，艇尾一根拖绳桩和一块收伞平台。 */
function buildTowBoat(parts: FacilityModelParts, boat: THREE.Group): void {
  addPointedHull(parts, boat, {
    length: 4.2,
    beam: 1.6,
    height: 0.62,
    draft: 0.26,
    color: 0xf6f3ec,
  })
  const stripe = createMaterial(parts, 0xe8573f)
  const deck = createMaterial(parts, 0xb08a5e)
  const glass = createMaterial(parts, 0x2f4b5e)
  glass.roughness = 0.2
  const metal = createMaterial(parts, 0x9aa3aa)
  for (const side of [-1, 1] as const) {
    addMesh(parts, new THREE.BoxGeometry(0.03, 0.12, 3.0), stripe, side * 0.76, 0.18, -0.3, boat)
  }
  // 艇尾收伞平台 + 拖绳桩（运行时拖绳从 (0, 0.62, -1.25) 拉出）。
  addMesh(parts, new THREE.BoxGeometry(1.3, 0.08, 1.2), deck, 0, 0.4, -1.35, boat)
  addMesh(parts, new THREE.CylinderGeometry(0.07, 0.09, 0.5, 6), metal, 0, 0.62, -1.25, boat)
  // 挡风玻璃与驾驶员。
  addMesh(
    parts,
    new THREE.BoxGeometry(1.1, 0.34, 0.06),
    glass,
    0,
    0.56,
    0.75,
    boat,
    new THREE.Euler(-0.45, 0, 0),
  )
  addMesh(parts, new THREE.BoxGeometry(0.9, 0.25, 0.9), deck, 0, 0.45, 0.1, boat)
  addSeatedRider(parts, boat, 0, 0.36, 0.2, 0x2a6f9a)
}

export const PARASAIL_TOW_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'parasail-tow-low-poly': createParasailTowModel,
}
