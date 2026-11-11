import * as THREE from 'three'

import type { RideAnimation } from './facilityModelTypes'
import {
  addMesh,
  addQueueRailing,
  addRunningLight,
  createFacilityModelParts,
  createFeatureGroup,
  createMaterial,
  createSpinningGroup,
  ROTOR_SPIN_SPEED,
} from './facilityModelCtx'
import { applyRideAnimation } from './facilityModelRuntime'
import type {
  FacilityModelBuildInput,
  FacilityModelBuilder,
  FacilityModelParts,
} from './facilityModelTypes'
import { buildWaterfrontDock, laneLengthFor, resolveDockLayout } from './waterfrontDock'
import { addThatchHut } from './waterfrontHut'

/**
 * 水上飞机 — 翡翠孤峰阶段 D 的旗舰设施。见 docs/planning/翡翠孤峰-场景建设方案.md。
 *
 * 岸上是一间茅草顶小航站（游客从入口排队上船），码头越过沙滩伸进潟湖；飞机停在浮码头
 * 外侧，在码头外的水面航道上滑跑起飞、外海上空绕半圈、对准航道逆向触水，滑回码头。
 *
 * 几条定下来的事，免得以后重新推一遍：
 *
 * 1. **原点在浮筒底面**，`restY` 就是水面——浮筒吃水靠把原点放在水面下 0.1 表现。
 * 2. **高单翼 + 双浮筒**，刻意和双翼机（红色、上下两片翼、起落架）拉开：同一个建造
 *    菜单里两种飞机的剪影一眼就要分得出来。
 * 3. 飞行全程在航道外侧（外海一侧）：起飞朝外海、半圈甩向外海、进近从外海回来，
 *    永远不会飞到孤峰上方——孤峰 48 高，`WORLD_TOUR_CRUISE_Y` 那条"地形起伏不超过 12"
 *    的前提在这个主题不成立，但航线根本不经过山。
 */
export function createSeaplaneDockModel({
  definition,
  worldWidth,
  worldDepth,
  flightRange,
  waterfront,
}: Pick<
  FacilityModelBuildInput,
  'definition' | 'worldWidth' | 'worldDepth' | 'flightRange' | 'waterfront'
>): FacilityModelParts {
  const parts = createFacilityModelParts('Seaplane dock')
  const layout = resolveDockLayout(waterfront, worldDepth)

  addThatchHut(parts, {
    width: Math.min(3.6, worldWidth * 0.46),
    depth: Math.min(2.8, worldDepth * 0.36),
    z: -worldDepth * 0.12,
    wall: 0xe3d2ad,
    roof: 0xc49a55,
    roofShade: 0xa87f3f,
    trim: 0x2a8f8a,
  })
  const yard = createFeatureGroup(parts, 'Seaplane Yard')
  const rail = createMaterial(parts, 0x6e5238)
  addQueueRailing(
    parts,
    worldWidth * 0.12,
    worldDepth * 0.3,
    worldWidth * 0.42,
    0.55,
    rail,
    5,
    yard,
  )
  // 风向袋：航站最直白的"这里起降飞机"标志，和双翼机机场同一个信号。
  const pole = createMaterial(parts, 0xdcd6c8)
  const sock = createMaterial(parts, 0xef7a3a)
  const sockX = -worldWidth * 0.36
  const sockZ = worldDepth * 0.28
  addMesh(parts, new THREE.CylinderGeometry(0.05, 0.07, 2.2, 6), pole, sockX, 1.1, sockZ, yard)
  addMesh(
    parts,
    new THREE.ConeGeometry(0.2, 0.8, 6, 1, true),
    sock,
    sockX,
    2.05,
    sockZ + 0.4,
    yard,
    new THREE.Euler(-Math.PI / 2, 0, 0),
  )
  // 油桶两只、行李箱一摞：航站的日常物件，比一块空地像有人在营业。
  const drum = createMaterial(parts, 0xc0463a)
  for (const [x, z] of [
    [worldWidth * 0.3, -worldDepth * 0.3],
    [worldWidth * 0.36, -worldDepth * 0.22],
  ] as const) {
    addMesh(parts, new THREE.CylinderGeometry(0.28, 0.28, 0.8, 8), drum, x, 0.4, z, yard)
  }
  const crate = createMaterial(parts, 0x9a7449)
  addMesh(
    parts,
    new THREE.BoxGeometry(0.8, 0.5, 0.6),
    crate,
    -worldWidth * 0.3,
    0.25,
    -worldDepth * 0.3,
    yard,
  )
  addMesh(
    parts,
    new THREE.BoxGeometry(0.6, 0.4, 0.5),
    crate,
    -worldWidth * 0.28,
    0.7,
    -worldDepth * 0.3,
    yard,
  )

  const lane = buildWaterfrontDock(parts, layout)

  // ---- 飞机 --------------------------------------------------------------
  const plane = new THREE.Group()
  plane.name = 'Seaplane'
  parts.animatedRoot = plane
  parts.followTarget = plane
  lane.add(plane)
  buildSeaplane(parts, plane)

  const restY = layout.waterY - 0.1
  const laneLength = laneLengthFor(definition, waterfront, 6)
  // 绕行圆心：游戏里是岛心（渲染器按地图中心换算成设施局部坐标），这里再换到航道坐标。
  // 画廊没有岛，给一个贴着航道左前方的小圆。
  const center = waterfront?.tourCenter
  let orbitX = -4
  let orbitZ = laneLength + 2
  let orbitRadius = 4.5
  if (center && flightRange > 0) {
    const dx = center.x - lane.position.x
    const dz = center.z - lane.position.z
    const h = lane.rotation.y
    orbitX = dx * Math.cos(h) - dz * Math.sin(h)
    orbitZ = dx * Math.sin(h) + dz * Math.cos(h)
    // 半径取"圆心到离水点"再往外 10：圆周落在码头外的潟湖与礁环上空，离孤峰足够远。
    const liftoffDistance = Math.hypot(orbitX, laneLength * 0.6 - orbitZ)
    orbitRadius = Math.min(165, liftoffDistance + 10)
  }
  const animation: RideAnimation = {
    kind: 'seaplane-circuit',
    laneLength,
    restY,
    cruiseY: center && flightRange > 0 ? layout.waterY + 16 : restY + 2.4,
    orbitX,
    orbitZ,
    orbitRadius,
  }
  parts.animation = animation
  // 建好就停在停靠点：`applyRideAnimation` 只在运行时写姿态，没载过客的飞机否则会
  // 停在航道原点、朝向默认的 +Z。
  applyRideAnimation(plane, animation, 0)
  // 贴水滑行时拖出与巡游小艇同款的尾浪（渲染器负责，见 `wakeSources`）。
  parts.wakeSources = [{ object: plane, scale: 1.25 }]
  return parts
}

/**
 * 高单翼双浮筒观光机，机头 +Z、原点在浮筒底面。翼展 7.2、全长约 6.4，比双翼机
 * （5.4 / 6.5）宽一圈：翡翠孤峰画幅 300，同样的尺寸在这里要小一倍，翼展是全景下
 * 唯一读得出来的尺寸。
 */
export function buildSeaplane(parts: FacilityModelParts, plane: THREE.Group): void {
  const hull = createMaterial(parts, 0xf5f1e8)
  const stripe = createMaterial(parts, 0x2a9d95)
  const accent = createMaterial(parts, 0xe8745a)
  const float = createMaterial(parts, 0xe6e0d0)
  const floatKeel = createMaterial(parts, 0x2f5f6b)
  const strut = createMaterial(parts, 0x8d949b)
  strut.roughness = 0.45
  const glass = createMaterial(parts, 0x284a5a)
  glass.roughness = 0.2
  const prop = createMaterial(parts, 0x3a3f44)

  // 浮筒：两条细长的小船体（V 形底、船头上翘、中段断级、尾部收细），上浅下深两色——
  // 俯视时浮筒是飞机最先被认出来的部件，圆柱体读成两根柱子。
  for (const side of [-1, 1] as const) {
    const x = side * 1.2
    const { upper, lower } = pontoonHullGeometry(4.7, 0.27, 0.44)
    addMesh(parts, upper, float, x, 0, 0.1, plane)
    addMesh(parts, lower, floatKeel, x, 0, 0.1, plane)
    // 浮筒支柱：前后各一对，斜插到机腹。
    for (const z of [1.1, -0.7]) {
      addMesh(
        parts,
        new THREE.BoxGeometry(0.07, 1.0, 0.07),
        strut,
        side * 0.82,
        0.95,
        z,
        plane,
        new THREE.Euler(0, 0, side * 0.62),
      )
    }
  }
  // 两根横向撑杆把浮筒连起来。
  for (const z of [1.1, -0.7]) {
    addMesh(parts, new THREE.BoxGeometry(2.4, 0.07, 0.07), strut, 0, 0.52, z, plane)
  }

  // 机身：座舱段 → 发动机罩 → 两截收细的尾锥，腹线向尾部抬起。
  const bellyY = 1.28
  addMesh(parts, new THREE.BoxGeometry(1.0, 0.95, 2.5), hull, 0, bellyY + 0.48, 0.35, plane)
  addMesh(parts, new THREE.BoxGeometry(0.86, 0.8, 0.9), hull, 0, bellyY + 0.44, 2.05, plane)
  addMesh(parts, new THREE.BoxGeometry(0.76, 0.66, 1.3), hull, 0, bellyY + 0.54, -1.5, plane)
  addMesh(parts, new THREE.BoxGeometry(0.52, 0.46, 1.25), hull, 0, bellyY + 0.66, -2.72, plane)
  // 腰线色带：两侧一条青绿，把机身从"白盒子"读成"涂装"。
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.02, 0.16, 4.6),
      stripe,
      side * 0.505,
      bellyY + 0.42,
      -0.2,
      plane,
    )
  }
  // 挡风玻璃与侧窗。
  addMesh(
    parts,
    new THREE.BoxGeometry(0.84, 0.36, 0.06),
    glass,
    0,
    bellyY + 0.78,
    1.61,
    plane,
    new THREE.Euler(-0.5, 0, 0),
  )
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.03, 0.3, 1.7),
      glass,
      side * 0.51,
      bellyY + 0.72,
      0.35,
      plane,
    )
  }
  // 发动机罩与螺旋桨：绕机体前向轴转，转速与双翼机同一个 `ROTOR_SPIN_SPEED`。
  addMesh(
    parts,
    new THREE.CylinderGeometry(0.42, 0.44, 0.3, 10),
    strut,
    0,
    bellyY + 0.44,
    2.58,
    plane,
    new THREE.Euler(Math.PI / 2, 0, 0),
  )
  const propeller = createSpinningGroup(
    parts,
    'Propeller',
    'z',
    ROTOR_SPIN_SPEED,
    0,
    bellyY + 0.44,
    2.78,
    plane,
  )
  addMesh(parts, new THREE.BoxGeometry(0.12, 1.9, 0.05), prop, 0, 0, 0, propeller)
  addMesh(parts, new THREE.SphereGeometry(0.13, 8, 6), accent, 0, 0, 0.04, propeller)

  // 高单翼：压在座舱顶上，两根斜撑落到机腹两侧；翼尖一段珊瑚色。
  const wingY = bellyY + 1.02
  const span = 7.2
  addMesh(parts, new THREE.BoxGeometry(span - 1.2, 0.12, 1.25), hull, 0, wingY, 0.55, plane)
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.6, 0.12, 1.15),
      accent,
      side * (span / 2 - 0.3),
      wingY,
      0.55,
      plane,
    )
    addMesh(
      parts,
      new THREE.BoxGeometry(0.07, 1.25, 0.07),
      strut,
      side * 1.25,
      bellyY + 0.55,
      0.6,
      plane,
      new THREE.Euler(0, 0, -side * 0.95),
    )
    addRunningLight(
      parts,
      new THREE.SphereGeometry(0.09, 6, 5),
      side > 0 ? 0x7dff9a : 0xff6b5e,
      1.8,
      side * (span / 2),
      wingY,
      0.55,
      plane,
    )
  }
  // 尾翼：垂尾带珊瑚色顶，平尾坐在尾锥上而不是悬在后面。
  addMesh(parts, new THREE.BoxGeometry(0.08, 1.0, 0.85), hull, 0, bellyY + 1.3, -3.05, plane)
  addMesh(parts, new THREE.BoxGeometry(0.09, 0.3, 0.6), accent, 0, bellyY + 1.72, -3.1, plane)
  addMesh(parts, new THREE.BoxGeometry(2.4, 0.08, 0.6), hull, 0, bellyY + 0.86, -3.0, plane)
}

export const SEAPLANE_DOCK_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'seaplane-dock-low-poly': createSeaplaneDockModel,
}

/**
 * 浮筒船体：沿 Z 放样的一串五边形截面（左舷沿、左舭、龙骨、右舭、右舷沿），船头 +Z。
 *
 * 形体要点——细长、船头上翘收尖、龙骨是 V 形、中段一道断级（浮筒机离水靠它）、尾部收窄
 * 抬起。舭线以下单独成一份几何上深色，一眼读成"船底"而不是一根涂了色的柱子。
 * 原点在中段龙骨触水点。
 */
export function pontoonHullGeometry(
  length: number,
  halfWidth: number,
  depth: number,
): { upper: THREE.BufferGeometry; lower: THREE.BufferGeometry } {
  const sections: THREE.Vector3[][] = []
  const count = 18
  const step = 0.46
  const ease = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  for (let i = 0; i <= count; i += 1) {
    const t = i / count
    const z = (t - 0.5) * length
    const w = halfWidth * (0.5 + 0.5 * ease(0, 0.28, t)) * (1 - 0.9 * ease(0.66, 1, t) ** 1.2)
    const top = depth + 0.05 * ease(0.8, 1, t)
    // 龙骨：船头一段向上弯，断级之后（尾段）缓缓抬起。
    const bowRise = depth * 0.82 * ease(0.68, 1, t) ** 1.4
    const sternRise = t < step ? depth * 0.1 + depth * 0.32 * (1 - t / step) : 0
    const keel = Math.max(bowRise, sternRise)
    const chine = keel + (top - keel) * 0.42
    sections.push([
      new THREE.Vector3(-w * 0.82, top, z),
      new THREE.Vector3(-w, chine, z),
      new THREE.Vector3(0, keel, z),
      new THREE.Vector3(w, chine, z),
      new THREE.Vector3(w * 0.82, top, z),
    ])
  }
  const upper: number[] = []
  const lower: number[] = []
  const quad = (
    out: number[],
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
  ) => {
    out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    out.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z)
  }
  for (let i = 0; i < count; i += 1) {
    const s0 = sections[i]!
    const s1 = sections[i + 1]!
    for (let k = 0; k < 5; k += 1) {
      const next = (k + 1) % 5
      // 截面点按 左舷沿→左舭→龙骨→右舭→右舷沿 绕行，(a0, b0, b1) 的法线朝外。
      quad(k === 1 || k === 2 ? lower : upper, s0[k]!, s0[next]!, s1[next]!, s1[k]!)
    }
  }
  // 尾封板与船头尖：扇形封口，按法线朝向自动翻面。
  const cap = (section: THREE.Vector3[], outward: number) => {
    for (let k = 1; k < 4; k += 1) {
      const a = section[0]!
      let b = section[k]!
      let c = section[k + 1]!
      const normalZ = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
      if (Math.sign(normalZ) !== outward) [b, c] = [c, b]
      upper.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    }
  }
  cap(sections[0]!, -1)
  cap(sections[count]!, 1)
  const build = (positions: number[]) => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.computeVertexNormals()
    return geometry
  }
  return { upper: build(upper), lower: build(lower) }
}
