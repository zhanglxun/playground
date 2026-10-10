import * as THREE from 'three'

import {
  ALPINE_GROUND_Y,
  ALPINE_TRANSIT_DEFINITIONS,
  RAILWAY_BOOTH,
  RAIL_HIDDEN_LENGTH,
  RAIL_ROUTE,
  ROPEWAY,
  ROPEWAY_BOOTH,
  STATION_INDEX,
  EAST_PORTAL_INDEX,
  WEST_PORTAL_INDEX,
  boothOrigin,
  type Point3,
} from '../../../data/alpineTransit'
import { createFacilityModelParts, createMaterial } from './facilityModelCtx'
import type { FacilityModelBuilder, FacilityModelParts } from './facilityModelTypes'

/**
 * 金峰镜湖的两条交通线（S3）：小火车、双峰索道。
 *
 * 占地只是草甸上的一间售票亭；会动的列车与车厢走在占地以外的固定线路上，线路与布景
 * 共用 `data/alpineTransit.ts` 的世界坐标，这里按售票亭的预置格位换算成局部坐标。
 * 两者都是预置、不可移动的设施，所以这个换算是确定的；模型画廊里看到的线路位置不作数
 * （同水上设施：画廊审模型，线路在游戏里验）。
 *
 * 都按时刻表运行（`scheduledService`）：不等客满，列车一直绕环线、索道一直转。
 */

const UNIT_BOX = () => new THREE.BoxGeometry(1, 1, 1)

function boxer(parts: FacilityModelParts) {
  const geometry = UNIT_BOX()
  parts.geometries.push(geometry)
  return (
    parent: THREE.Object3D,
    material: THREE.Material,
    [x, y, z]: Point3,
    [w, h, d]: Point3,
    rotationY = 0,
  ) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    mesh.rotation.y = rotationY
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
}

function toLocal(point: Point3, origin: Point3): [number, number, number] {
  return [point[0] - origin[0], point[1] - origin[1], point[2] - origin[2]]
}

/** 售票亭：白石底、深色木上层、两坡顶，门朝 +Z（入口那一侧），屋脊上立一块招牌。 */
function addBooth(parts: FacilityModelParts, sign: (parent: THREE.Group) => void) {
  const box = boxer(parts)
  const stone = createMaterial(parts, 0xe6dfc7)
  const timber = createMaterial(parts, 0x674737)
  const roof = createMaterial(parts, 0x484b50)
  const paving = createMaterial(parts, 0xc5bda5)
  const booth = new THREE.Group()
  booth.name = 'Ticket booth'
  parts.group.add(booth)
  box(booth, paving, [0, 0.08, 0], [5.6, 0.16, 3.6])
  box(booth, stone, [0, 0.95, -0.2], [3.6, 1.6, 2.4])
  box(booth, timber, [0, 2.3, -0.2], [3.6, 1.1, 2.4])
  // 两坡顶：两块斜板。
  for (const side of [-1, 1]) {
    const slab = box(booth, roof, [side * 1.05, 3.25, -0.2], [2.3, 0.18, 2.9])
    slab.rotation.z = side * -0.55
  }
  // 售票窗（暖光）与窗台。
  const glass = createMaterial(parts, 0xf3d9a0)
  glass.emissive.setHex(0x6b4a12)
  box(booth, glass, [0, 1.2, 1.01], [1.4, 0.8, 0.05])
  box(booth, timber, [0, 0.78, 1.15], [1.7, 0.1, 0.35])
  // 排队栏杆：两道木栏引向入口。
  for (const x of [-1.9, 1.9]) box(booth, timber, [x, 0.55, 1.3], [0.12, 0.7, 1.4])
  sign(booth)
}

function addTrainCar(
  parts: FacilityModelParts,
  root: THREE.Group,
  index: number,
  materials: Record<'red' | 'cream' | 'glass' | 'chassis' | 'black', THREE.MeshStandardMaterial>,
): THREE.Group {
  const box = boxer(parts)
  const car = new THREE.Group()
  car.name = index === 0 ? 'Locomotive' : `Coach ${index}`
  car.userData.carIndex = index
  root.add(car)
  // 车头朝 +Z。
  box(car, materials.chassis, [0, 0.3, 0], [1.9, 0.35, 4.3])
  for (const x of [-0.75, 0.75])
    for (const z of [-1.4, 1.4]) box(car, materials.black, [x, 0.22, z], [0.25, 0.45, 0.45])
  if (index === 0) {
    // 机车：前半截低矮的机器间，后半截高驾驶室。
    box(car, materials.red, [0, 1.15, 0.7], [1.8, 1.4, 2.6])
    box(car, materials.red, [0, 1.45, -1.25], [1.95, 2, 1.6])
    box(car, materials.cream, [0, 2.5, -1.25], [2.05, 0.18, 1.75])
    box(car, materials.glass, [0, 1.85, -0.44], [1.6, 0.6, 0.06])
    for (const side of [-1, 1]) box(car, materials.glass, [side * 0.99, 1.85, -1.25], [0.05, 0.55, 1])
    box(car, materials.cream, [0, 0.95, 2.02], [1.5, 0.35, 0.08])
  } else {
    box(car, materials.red, [0, 1.3, 0], [2, 1.7, 4.3])
    box(car, materials.cream, [0, 2.24, 0], [2.08, 0.2, 4.4])
    for (const side of [-1, 1])
      for (const z of [-1.4, -0.47, 0.47, 1.4])
        box(car, materials.glass, [side * 1.01, 1.55, z], [0.06, 0.62, 0.7])
  }
  return car
}

function createAlpineRailwayModel(): FacilityModelParts {
  const parts = createFacilityModelParts('Alpine railway')
  const definition = ALPINE_TRANSIT_DEFINITIONS['alpine-railway']
  const origin = boothOrigin(RAILWAY_BOOTH, definition.footprint, ALPINE_GROUND_Y)
  const red = createMaterial(parts, 0xb72d2b)
  addBooth(parts, (booth) => {
    // 招牌：一节小红火车。
    const box = boxer(parts)
    box(booth, red, [0, 4.05, -0.2], [1.6, 0.55, 0.5])
    box(booth, createMaterial(parts, 0x444a49), [0, 3.72, -0.2], [1.7, 0.12, 0.55])
  })
  const materials = {
    red,
    cream: createMaterial(parts, 0xd9d4c3),
    glass: createMaterial(parts, 0x91b4be),
    chassis: createMaterial(parts, 0x444a49),
    black: createMaterial(parts, 0x26292a),
  }
  const root = new THREE.Group()
  root.name = 'Alpine train'
  parts.group.add(root)
  const cars = [0, 1, 2].map((i) => addTrainCar(parts, root, i, materials))
  parts.animatedRoot = root
  parts.animation = {
    kind: 'rail-loop',
    points: RAIL_ROUTE.map((p) => toLocal(p, origin)),
    westPortal: WEST_PORTAL_INDEX,
    eastPortal: EAST_PORTAL_INDEX,
    station: STATION_INDEX,
    hiddenLength: RAIL_HIDDEN_LENGTH,
    carCount: cars.length,
    carSpacing: 4.9,
    dwellSeconds: 10,
    cycleSeconds: definition.cycleDurationSeconds,
  }
  parts.followTarget = cars[0]!
  parts.scheduledService = true
  return parts
}

function addCabin(
  parts: FacilityModelParts,
  root: THREE.Group,
  line: 'gondola' | 'tram',
  index: number,
  materials: Record<'red' | 'glass' | 'roof' | 'hanger', THREE.MeshStandardMaterial>,
): THREE.Group {
  const box = boxer(parts)
  const cabin = new THREE.Group()
  cabin.name = line === 'tram' ? `Tram cabin ${index}` : `Gondola ${index}`
  cabin.userData.ropewayLine = line
  cabin.userData.ropewayIndex = index
  root.add(cabin)
  // 原点在钢缆上，车厢挂在下面；朝向沿缆。
  const s = line === 'tram' ? 1.6 : 1
  box(cabin, materials.hanger, [0, -0.45 * s, 0], [0.12, 0.9 * s, 0.12])
  box(cabin, materials.roof, [0, -0.95 * s, 0], [1.85 * s, 0.2, 1.7 * s])
  box(cabin, materials.red, [0, -1.9 * s, 0], [1.65 * s, 1.75 * s, 1.55 * s])
  box(cabin, materials.glass, [0, -1.6 * s, 0], [1.69 * s, 0.75 * s, 1.59 * s])
  return cabin
}

function createAlpineRopewayModel(): FacilityModelParts {
  const parts = createFacilityModelParts('Alpine ropeway')
  const definition = ALPINE_TRANSIT_DEFINITIONS['alpine-ropeway']
  const origin = boothOrigin(ROPEWAY_BOOTH, definition.footprint, ALPINE_GROUND_Y)
  const red = createMaterial(parts, 0xc0302b)
  const hanger = createMaterial(parts, 0x333b3c)
  addBooth(parts, (booth) => {
    // 招牌：一根短缆上挂一个小红厢。
    const box = boxer(parts)
    box(booth, hanger, [0, 4.2, -0.2], [2.4, 0.08, 0.08])
    box(booth, hanger, [0, 3.95, -0.2], [0.06, 0.5, 0.06])
    box(booth, red, [0, 3.6, -0.2], [0.7, 0.6, 0.6])
  })
  const materials = {
    red,
    glass: createMaterial(parts, 0x8fb4bc),
    roof: createMaterial(parts, 0x484b47),
    hanger,
  }
  const root = new THREE.Group()
  root.name = 'Ropeway cabins'
  parts.group.add(root)
  const gondolaCount = 6
  for (let i = 0; i < gondolaCount; i++) addCabin(parts, root, 'gondola', i, materials)
  const trams = [0, 1].map((i) => addCabin(parts, root, 'tram', i, materials))
  parts.animatedRoot = root
  parts.animation = {
    kind: 'aerial-ropeway',
    valley: toLocal(ROPEWAY.valley, origin),
    shoulder: toLocal(ROPEWAY.shoulder, origin),
    summit: toLocal(ROPEWAY.summit, origin),
    gondolaSag: ROPEWAY.gondolaSag,
    tramSag: ROPEWAY.tramSag,
    side: ROPEWAY.side,
    gondolaCount,
    tramDwellSeconds: 8,
    cycleSeconds: definition.cycleDurationSeconds,
  }
  // 跟随第二段的大厢：它横跨峡谷，正对巨墙看日照金山，是全场最好的机位。
  parts.followTarget = trams[0]!
  parts.scheduledService = true
  return parts
}

export const ALPINE_TRANSIT_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'alpine-railway-low-poly': createAlpineRailwayModel,
  'alpine-ropeway-low-poly': createAlpineRopewayModel,
}
