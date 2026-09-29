import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import type { FacilityDefinition } from '../../../domain/facilities/Facility'
import { createMaterial } from './facilityModelCtx'
import type { FacilityModelParts, FacilityWaterfront } from './facilityModelTypes'
import type { LaneExcursion } from '../waterCraftMotion'

/**
 * 三种水上设施（水上摩托、拖曳伞、水上飞机）共用的码头：岸上占地边缘伸出的木栈桥、
 * 栈桥端的舷梯与浮动码头，以及航道坐标系。
 *
 * 栈桥长度由地形决定（十几到三十多个单位），逐块木板、逐根桩子各算一个网格就是上百次
 * 绘制，所以这里**按材质合并成一份几何**，一种材质一次绘制——和珊瑚秘湾、翡翠孤峰
 * 场景资产同一个做法。
 */

/** 停靠点在码头端外多远：船/飞机停在浮动码头旁边的水面上，而不是压在码头上。 */
export const WATERFRONT_PARK_GAP = 4
/** 栈桥甲板在岸边比设施原点高多少（可建带就是原点平面）。 */
const DECK_START_Y = 0.32
/** 栈桥甲板在码头端比水面高多少——浮动码头再往下接一段舷梯。 */
const DECK_END_ABOVE_WATER = 1.05
const DECK_WIDTH = 2.2
const PLANK_PITCH = 0.5
const BENT_PITCH = 2.6
const PONTOON_ABOVE_WATER = 0.2

/** 解析后的码头布局：游戏里来自渲染器，画廊里是贴着占地的示意值。 */
export function resolveDockLayout(
  waterfront: FacilityWaterfront | null | undefined,
  worldDepth: number,
): FacilityWaterfront {
  if (waterfront) return waterfront
  // 画廊：没有地形也没有水。码头从 +Z 边缘伸出一小段，水面就是地板——审的是模型，
  // 码头多长、朝哪、水多深都在游戏里验。
  const pierStart = worldDepth / 2
  return { heading: 0, pierStart, dock: pierStart + 5, waterY: 0 }
}

function pierProfile(layout: FacilityWaterfront) {
  const start = layout.pierStart
  const end = Math.max(start + 2, layout.dock)
  const startY = DECK_START_Y
  const endY = Math.min(startY, layout.waterY + DECK_END_ABOVE_WATER)
  return { start, end, startY, endY }
}

/**
 * 栈桥甲板顶面在"沿码头距离 `z`"处的高度（设施局部坐标）。导出给测试：甲板必须处处
 * 压在沙面之上。
 */
export function pierDeckHeightAt(layout: FacilityWaterfront, z: number): number {
  const { start, end, startY, endY } = pierProfile(layout)
  const t = Math.min(1, Math.max(0, (z - start) / (end - start)))
  // 二次曲线：坡顶沙面几乎是平的（smoothstep 剖面），甲板要先平着走一段再下坡，
  // 匀速下降会在起点附近贴到沙面上。
  return startY + (endY - startY) * t * t
}

/** 游戏里的真实航道长度；画廊里退回一个占地尺度的短航道。 */
export function laneLengthFor(
  definition: Pick<FacilityDefinition, 'waterfront'>,
  waterfront: FacilityWaterfront | null | undefined,
  galleryLength: number,
): number {
  if (!waterfront || !definition.waterfront) return galleryLength
  return definition.waterfront.lane.length - WATERFRONT_PARK_GAP - 1.5
}

class MergedBatch {
  private readonly pieces = new Map<THREE.MeshStandardMaterial, THREE.BufferGeometry[]>()
  private readonly matrix = new THREE.Matrix4()
  private readonly quaternion = new THREE.Quaternion()
  private readonly scale = new THREE.Vector3(1, 1, 1)
  private readonly position = new THREE.Vector3()

  add(
    material: THREE.MeshStandardMaterial,
    geometry: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    rotation?: THREE.Euler,
  ): void {
    this.quaternion.setFromEuler(rotation ?? new THREE.Euler())
    this.matrix.compose(this.position.set(x, y, z), this.quaternion, this.scale)
    const placed = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    geometry.dispose()
    placed.applyMatrix4(this.matrix)
    const list = this.pieces.get(material) ?? []
    list.push(placed)
    this.pieces.set(material, list)
  }

  flush(parts: FacilityModelParts, parent: THREE.Group): void {
    for (const [material, list] of this.pieces) {
      const merged = mergeGeometries(list)
      list.forEach((geometry) => geometry.dispose())
      if (!merged) continue
      parts.geometries.push(merged)
      const mesh = new THREE.Mesh(merged, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      parent.add(mesh)
    }
    this.pieces.clear()
  }
}

export interface DockPalette {
  deck: number
  frame: number
  piling: number
  rope: number
  pontoon: number
  lanternFrame: number
  lanternGlow: number
}

export const JADE_DOCK_PALETTE: DockPalette = {
  deck: 0xb08a5e,
  frame: 0x7a5a3a,
  piling: 0x5e4630,
  rope: 0xd9c9a3,
  pontoon: 0x9c7a52,
  lanternFrame: 0x3b3128,
  lanternGlow: 0xffd89a,
}

/**
 * 在设施局部坐标里建码头，返回**航道组**：原点是停靠点、+Z 朝外海、原点高度是设施
 * 原点，所以组里的船/飞机用 `waterY` 贴水。
 *
 * 栈桥甲板从岸边的 `DECK_START_Y` 按先平后陡的曲线降到码头端的"水面 + 1.05"
 * （`pierDeckHeightAt`），整段坡上都压在沙面之上；桩子一律往下插到水面以下——埋进沙里
 * 的部分看不见，比按地形逐根量长度省事，也不会悬空。
 */
export function buildWaterfrontDock(
  parts: FacilityModelParts,
  layout: FacilityWaterfront,
  palette: DockPalette = JADE_DOCK_PALETTE,
): THREE.Group {
  const deckMaterial = createMaterial(parts, palette.deck)
  const frameMaterial = createMaterial(parts, palette.frame)
  const pilingMaterial = createMaterial(parts, palette.piling)
  const ropeMaterial = createMaterial(parts, palette.rope)
  const pontoonMaterial = createMaterial(parts, palette.pontoon)
  const lanternFrameMaterial = createMaterial(parts, palette.lanternFrame)
  // 灯笼发光面：昼夜亮度由 `emissiveAccents` 每帧重设，所以放进 `materials` 也不怕
  // 选中高亮把自发光清掉（与彩虹摩天轮灯带同一做法）。
  const glow = createMaterial(parts, palette.lanternGlow)
  parts.emissiveAccents ??= []
  parts.emissiveAccents.push({ material: glow, color: palette.lanternGlow, day: 0.05, night: 1.6 })

  const pier = new THREE.Group()
  pier.name = 'Waterfront Pier'
  pier.rotation.y = layout.heading
  parts.group.add(pier)
  const batch = new MergedBatch()

  const { start, end, endY } = pierProfile(layout)
  const deckY = (z: number) => pierDeckHeightAt(layout, z)
  /** 当地坡度：+X 旋转让 +Z 一端下沉，正好是甲板往外海下降的方向。 */
  const slopeAt = (z: number) => Math.atan2(deckY(z - 0.05) - deckY(z + 0.05), 0.1)
  const pilingBottom = layout.waterY - 2.4

  // 甲板木板：横铺、相邻两块深浅交替，近看是一块块木板而不是一张褐色长条。
  for (let z = start + PLANK_PITCH / 2; z < end; z += PLANK_PITCH) {
    const index = Math.round((z - start) / PLANK_PITCH)
    batch.add(
      index % 3 === 1 ? frameMaterial : deckMaterial,
      new THREE.BoxGeometry(DECK_WIDTH, 0.09, PLANK_PITCH * 0.86),
      0,
      deckY(z),
      z,
      new THREE.Euler(slopeAt(z), 0, 0),
    )
  }
  // 桩排 + 扶手立柱 + 扶手。每隔几排一盏柱头灯笼，两侧错开，夜里连成一条虚线而不是两条灯带。
  const bents: number[] = []
  for (let z = start + 0.4; z <= end; z += BENT_PITCH) bents.push(z)
  if (end - bents[bents.length - 1]! > 0.8) bents.push(end - 0.2)
  bents.forEach((z, index) => {
    const top = deckY(z)
    for (const side of [-1, 1] as const) {
      const x = side * (DECK_WIDTH / 2 - 0.1)
      const pilingLength = top - pilingBottom
      batch.add(
        pilingMaterial,
        new THREE.CylinderGeometry(0.13, 0.15, pilingLength, 6),
        x,
        pilingBottom + pilingLength / 2 - 0.05,
        z,
      )
      batch.add(frameMaterial, new THREE.BoxGeometry(0.1, 0.9, 0.1), x, top + 0.45, z)
      if (index % 3 === (side === 1 ? 1 : 2))
        addLantern(batch, lanternFrameMaterial, glow, x, top + 0.9, z)
    }
    // 横撑：桩排之间一道斜撑，读得出是一座"搭起来的"栈桥。
    batch.add(
      frameMaterial,
      new THREE.BoxGeometry(DECK_WIDTH - 0.1, 0.1, 0.1),
      0,
      top - 0.55,
      z,
      new THREE.Euler(0, 0, 0.28),
    )
  })
  // 纵梁与扶手按桩排分段：甲板是先平后陡的曲线，一根直杆会在中段浮起来或插进甲板。
  const joints = [start, ...bents, end]
  for (let i = 0; i < joints.length - 1; i += 1) {
    const z0 = joints[i]!
    const z1 = joints[i + 1]!
    if (z1 - z0 < 0.05) continue
    const midZ = (z0 + z1) / 2
    const length = Math.hypot(z1 - z0, deckY(z0) - deckY(z1))
    const tilt = new THREE.Euler(Math.atan2(deckY(z0) - deckY(z1), z1 - z0), 0, 0)
    for (const side of [-1, 1] as const) {
      batch.add(
        frameMaterial,
        new THREE.BoxGeometry(0.16, 0.2, length),
        side * (DECK_WIDTH / 2 - 0.08),
        deckY(midZ) - 0.14,
        midZ,
        tilt,
      )
      batch.add(
        ropeMaterial,
        new THREE.BoxGeometry(0.07, 0.07, length),
        side * (DECK_WIDTH / 2 - 0.1),
        deckY(midZ) + 0.88,
        midZ,
        tilt,
      )
    }
  }

  // 码头端：舷梯下到浮动码头。浮码头是一块横向的 T 字头，船/飞机停在它外侧。
  const pontoonY = layout.waterY + PONTOON_ABOVE_WATER
  const rampRun = 2.4
  const rampDrop = endY - pontoonY
  const rampAngle = Math.atan2(rampDrop, rampRun)
  batch.add(
    deckMaterial,
    new THREE.BoxGeometry(1.4, 0.08, Math.hypot(rampRun, rampDrop)),
    0,
    (endY + pontoonY) / 2,
    end + rampRun / 2,
    new THREE.Euler(rampAngle, 0, 0),
  )
  const pontoonZ = end + rampRun + 0.9
  batch.add(pontoonMaterial, new THREE.BoxGeometry(5.2, 0.2, 1.8), 0, pontoonY, pontoonZ)
  // 浮筒：三只圆桶托着浮码头，吃水一半。
  for (const x of [-1.9, 0, 1.9]) {
    batch.add(
      pilingMaterial,
      new THREE.CylinderGeometry(0.34, 0.34, 1.5, 8),
      x,
      layout.waterY + 0.02,
      pontoonZ,
      new THREE.Euler(Math.PI / 2, 0, 0),
    )
  }
  // 系缆桩与两盏低灯。
  for (const x of [-2.35, 2.35]) {
    batch.add(
      frameMaterial,
      new THREE.CylinderGeometry(0.1, 0.12, 0.5, 6),
      x,
      pontoonY + 0.35,
      pontoonZ + 0.6,
    )
    addLantern(batch, lanternFrameMaterial, glow, x, pontoonY + 0.6, pontoonZ + 0.6, 0.8)
  }
  batch.flush(parts, pier)

  // 航道原点 = 浮码头中心再往外 `WATERFRONT_PARK_GAP`：船/飞机停在浮码头外侧的水面上。
  const lane = new THREE.Group()
  lane.name = 'Waterfront Lane'
  const laneOrigin = pontoonZ + WATERFRONT_PARK_GAP
  lane.position.set(Math.sin(layout.heading) * laneOrigin, 0, Math.cos(layout.heading) * laneOrigin)
  lane.rotation.y = layout.heading
  parts.group.add(lane)
  return lane
}

function addLantern(
  batch: MergedBatch,
  frame: THREE.MeshStandardMaterial,
  glow: THREE.MeshStandardMaterial,
  x: number,
  y: number,
  z: number,
  scale = 1,
): void {
  batch.add(
    frame,
    new THREE.BoxGeometry(0.26 * scale, 0.06 * scale, 0.26 * scale),
    x,
    y + 0.03 * scale,
    z,
  )
  batch.add(
    glow,
    new THREE.BoxGeometry(0.2 * scale, 0.26 * scale, 0.2 * scale),
    x,
    y + 0.19 * scale,
    z,
  )
  batch.add(
    frame,
    new THREE.ConeGeometry(0.22 * scale, 0.16 * scale, 4),
    x,
    y + 0.4 * scale,
    z,
    new THREE.Euler(0, Math.PI / 4, 0),
  )
}

/**
 * 设施局部坐标里的沿岸远足弧线 → 航道坐标（`buildWaterfrontDock` 返回的航道组）。
 * 航道组在设施局部里平移到停靠点、绕 Y 转了 `heading`：点先平移再转，方位角加上 `heading`。
 */
export function excursionInLane(
  lane: THREE.Group,
  waterfront: FacilityWaterfront | null | undefined,
): LaneExcursion | null {
  const ex = waterfront?.excursion
  const center = waterfront?.tourCenter
  if (!ex || !center) return null
  const h = lane.rotation.y
  const toLane = (x: number, z: number) => {
    const px = x - lane.position.x
    const pz = z - lane.position.z
    return { x: px * Math.cos(h) - pz * Math.sin(h), z: px * Math.sin(h) + pz * Math.cos(h) }
  }
  const origin = toLane(center.x, center.z)
  return {
    cx: origin.x,
    cz: origin.z,
    radius: ex.radius,
    startAngle: ex.startAngle + h,
    sweepPlus: ex.sweepPlus,
    sweepMinus: ex.sweepMinus,
    avoid: (waterfront?.markers ?? []).map((m) => toLane(m.x, m.z)),
  }
}
