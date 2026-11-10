import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { seedUnit } from '../shared/proceduralMath'
import { COLUMN_FOOT_Y, ROCK_VARIANTS, type RockChunk } from './cliffFortressColumns'
import type { LandmarkPlacement } from '../types'
import { GROUND_Y } from './cliffFortressLand'
import { CLIFF_FORTRESS_LANDMARKS } from './cliffFortressLandmarks'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

/**
 * 礁岛要塞、绕岩柱的石拱桥与桥中段的岩柱。
 *
 * 参照 `concept-v03-rock-03.png` 左图与 rock-02 俯视：
 *
 * - **要塞**：几乎占满礁岛顶面的方形堡，厚墙带城垛、四角各一座棱堡、朝桥开一道拱门，
 *   院里一栋红瓦小楼和一面旗。低矮厚实——让礁岛的岩体仍是主体。
 * - **石拱桥**：桥面与崖顶齐平（`GROUND_Y`），以后能接上玩家的道路；桥身是一段段挖了
 *   拱洞的墙板，墩子落到海床，两侧矮护墙。
 * - **岩柱**：桥在中途转折处靠着的一根大岩柱，顶上长草——概念图里桥"绕着它拐弯"。
 *
 * 要塞按**地标组的局部坐标**建（组原点在 `CLIFF_FORTRESS_LANDMARKS` 的 cliff-fort 处，
 * 地面 y = 0），这样场景编辑器挪动要塞时整座堡一起走；桥和岩柱在原点组里按世界坐标建。
 */

const STONE = new THREE.Color(0xd6c29c)
const STONE_DARK = new THREE.Color(0xb49d78)
const STONE_CAP = new THREE.Color(0xe4d4b2)
const GATE = new THREE.Color(0x3b3029)
const COURTYARD = new THREE.Color(0xcbb994)

/** 给一块几何上单色（按面朝向做一点明暗），非索引、去 uv，便于合并。 */
function paint(geometry: THREE.BufferGeometry, colour: THREE.Color): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  const normal = g.getAttribute('normal')
  const colors = new Float32Array(normal.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < normal.count; i++) {
    const ny = normal.getY(i)
    c.copy(colour).multiplyScalar(ny > 0.6 ? 1.08 : ny < -0.6 ? 0.7 : 0.95)
    colors.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

function box(
  parts: THREE.BufferGeometry[],
  colour: THREE.Color,
  size: readonly [number, number, number],
  position: readonly [number, number, number],
  yaw = 0,
): void {
  const g = new THREE.BoxGeometry(size[0], size[1], size[2])
  g.rotateY(yaw)
  g.translate(position[0], position[1], position[2])
  parts.push(paint(g, colour))
}

const BRIDGE: readonly (readonly number[])[] = CLIFF_LAYOUT.bridge

/**
 * 要塞平面：正六边形（1.17.0：要塞改成海防工事区，六边形更贴"要塞塔"的形制，也方便把炮位
 * 均匀摆在院里），局部坐标（x 横、z 纵）。六个角在极角 60°·k 处；整体绕礁岛主轴转 `yaw`。
 */
/**
 * 要塞地标组在世界里的**实际**摆位。必须读场景编辑器写出的 `CLIFF_FORTRESS_LANDMARKS`
 * （世界里 `placeLandmark` 用的就是它），不能读 `cliffFortressLayout.json` 里的初始值——
 * 编辑器把要塞从 (53, 27) 挪到了 (53.58, 24.95)，炮位按旧原点算，六个全偏 2.1 个单位。
 */
const FORT_PLACEMENT: LandmarkPlacement = CLIFF_FORTRESS_LANDMARKS.find(
  (landmark) => landmark.id === 'cliff-fort',
)!
const FORT_ORIGIN = FORT_PLACEMENT.position
/** 地标组自带的转角与缩放（编辑器可改）。 */
const GROUP_YAW = FORT_PLACEMENT.rotationY ?? 0
const GROUP_SCALE = FORT_PLACEMENT.scale ?? 1
/**
 * 几何内的转角：让第 0 条边（极角 30° 的那面墙）在世界里正对桥尾，门就开在那一面。
 * 地标组若自带转角，几何里先扣掉，世界朝向不变。
 */
const GATE_YAW =
  Math.PI / 6 -
  Math.atan2(BRIDGE.at(-1)![1]! - FORT_ORIGIN[2], BRIDGE.at(-1)![0]! - FORT_ORIGIN[0]) -
  GROUP_YAW
export const FORT_PLAN = { radius: 7.6, yaw: GATE_YAW, wall: 4.2, thickness: 1.3 }

/** 六个角的局部坐标。 */
export function fortCorners(): [number, number][] {
  return Array.from({ length: 6 }, (_, k) => [
    FORT_PLAN.radius * Math.cos((Math.PI / 3) * k),
    FORT_PLAN.radius * Math.sin((Math.PI / 3) * k),
  ])
}

/**
 * 局部坐标 → 世界坐标，给炮位、测试与植被避让用。与世界里的变换链一致：
 * 几何 `rotateY(FORT_PLAN.yaw)` → 地标组 `rotation.y` / `scale` → 地标组 `position`。
 */
export function fortToWorld(x: number, z: number): [number, number] {
  const [ox, , oz] = FORT_ORIGIN
  const yaw = FORT_PLAN.yaw + GROUP_YAW
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw)
  return [ox + GROUP_SCALE * (x * cos + z * sin), oz + GROUP_SCALE * (-x * sin + z * cos)]
}

/** 要塞局部高度 → 相对崖顶 `GROUND_Y` 的高度（地标组的 y 与缩放都算进去）。 */
export function fortLiftToWorld(y: number): number {
  return FORT_ORIGIN[1] - GROUND_Y + GROUP_SCALE * y
}

/** 世界坐标 → 要塞局部坐标（`fortToWorld` 的逆）。 */
export function worldToFort(x: number, z: number): [number, number] {
  const dx = (x - FORT_ORIGIN[0]) / GROUP_SCALE,
    dz = (z - FORT_ORIGIN[2]) / GROUP_SCALE
  const yaw = FORT_PLAN.yaw + GROUP_YAW
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw)
  return [cos * dx - sin * dz, sin * dx + cos * dz]
}

/** 一道带城垛的墙：从 (ax, az) 到 (bx, bz)，局部坐标。 */
function crenellatedWall(
  parts: THREE.BufferGeometry[],
  ax: number,
  az: number,
  bx: number,
  bz: number,
  height: number,
  thickness: number,
  gateAt?: number,
): void {
  const length = Math.hypot(bx - ax, bz - az)
  const yaw = Math.atan2(bx - ax, bz - az)
  const ux = (bx - ax) / length,
    uz = (bz - az) / length
  const segment = (from: number, to: number) => {
    const mid = (from + to) / 2
    box(
      parts,
      STONE,
      [thickness, height, to - from],
      [ax + ux * mid, height / 2, az + uz * mid],
      yaw,
    )
  }
  if (gateAt === undefined) segment(0, length)
  else {
    // 拱门：墙在门两侧断开，门洞上方留一道过梁。
    const half = 1.3
    segment(0, gateAt - half)
    segment(gateAt + half, length)
    box(
      parts,
      STONE,
      [thickness, height - 2.6, half * 2],
      [ax + ux * gateAt, 2.6 + (height - 2.6) / 2, az + uz * gateAt],
      yaw,
    )
    box(
      parts,
      GATE,
      [thickness * 0.6, 2.6, half * 2 - 0.3],
      [ax + ux * gateAt, 1.3, az + uz * gateAt],
      yaw,
    )
    // 拱顶：过梁两面各露出一道暗色半圆，与门洞连成拱门的剪影。半圆柱的轴沿墙的法向，
    // 比墙厚 0.06，两面各凸出 0.03（不共面，不闪）。
    const arch = new THREE.CylinderGeometry(
      half,
      half,
      thickness + 0.06,
      8,
      1,
      false,
      -Math.PI / 2,
      Math.PI,
    )
    arch.rotateX(-Math.PI / 2)
    arch.rotateY(Math.PI / 2)
    arch.rotateY(yaw)
    arch.translate(ax + ux * gateAt, 2.6, az + uz * gateAt)
    parts.push(paint(arch, GATE))
    // 门两侧的扶壁，让门脸比两边的墙厚一层。
    for (const side of [-1, 1]) {
      const t = gateAt + side * (half + 0.35)
      box(
        parts,
        STONE_DARK,
        [thickness + 0.5, height + 0.3, 0.7],
        [ax + ux * t, (height + 0.3) / 2, az + uz * t],
        yaw,
      )
    }
  }
  // 墙顶压顶与城垛。
  box(
    parts,
    STONE_CAP,
    [thickness + 0.2, 0.22, length],
    [ax + (ux * length) / 2, height + 0.11, az + (uz * length) / 2],
    yaw,
  )
  const merlons = Math.floor(length / 1.3)
  for (let k = 0; k < merlons; k++) {
    const t = (k + 0.5) * (length / merlons)
    box(
      parts,
      STONE_CAP,
      [0.42, 0.6, 0.62],
      [
        ax + ux * t - uz * (thickness / 2 - 0.2),
        height + 0.52,
        az + uz * t + ux * (thickness / 2 - 0.2),
      ],
      yaw,
    )
  }
}

/**
 * 圆形角楼的尺寸（局部单位）。`segments` 段的低多边形圆柱；顶盖半径 `cap`，城垛内缘
 * `cap - 0.45` 以内是炮位台面，要能完整放下缩放后的炮座与贴花（见 `defensePads.ts`）。
 */
export const BASTION = {
  segments: 10,
  /** 塔身比墙高多少。 */
  rise: 1.6,
  body: 2.0,
  plinth: 2.5,
  corbel: 2.18,
  cap: 2.22,
  /** 顶盖厚度：顶盖上表面就是炮位台面。 */
  capThickness: 0.24,
  merlons: 10,
} as const

/** 角楼顶面比地面高多少（炮位台面，要塞局部高度）。 */
export const BASTION_TOP = FORT_PLAN.wall + BASTION.rise + BASTION.capThickness

/** 低多边形圆台：`segments` 段，第一个顶点落在 +z（与 `CylinderGeometry` 默认一致）。 */
function drum(
  parts: THREE.BufferGeometry[],
  colour: THREE.Color,
  top: number,
  bottom: number,
  height: number,
  x: number,
  y: number,
  z: number,
  segments: number = BASTION.segments,
  openEnded = false,
): void {
  const g = new THREE.CylinderGeometry(top, bottom, height, segments, 1, openEnded)
  g.translate(x, y, z)
  parts.push(paint(g, colour))
}

/**
 * 角上的圆形角楼：外扩的石基圆台（下宽上窄的护脚）、圆柱塔身、塔顶一圈出挑的托石带、
 * 顶盖圆盘，盘沿一圈小垛口；朝外一侧开一道箭窗。墙的端头整根插进塔身（墙厚 1.3 < 塔径），
 * 衔接处不露缝。
 */
function bastion(
  parts: THREE.BufferGeometry[],
  x: number,
  z: number,
  height: number,
  outward: number,
): void {
  const { body, plinth, corbel, cap, capThickness, merlons } = BASTION
  drum(parts, STONE_DARK, body + 0.12, plinth, 1.3, x, 0.65, z)
  drum(parts, STONE, body, body + 0.04, height, x, height / 2, z, BASTION.segments, true)
  drum(parts, STONE_DARK, corbel, body, 0.42, x, height - 0.21, z)
  drum(parts, STONE_CAP, cap, cap, capThickness, x, height + capThickness / 2, z)
  // 垛口：落在圆柱的顶点角上（极角 2πk/n，x = r·sinθ，z = r·cosθ），外缘不出顶盖的面。
  const top = height + capThickness
  for (let k = 0; k < merlons; k++) {
    const theta = (Math.PI * 2 * k) / merlons
    const r = cap - 0.3
    box(
      parts,
      STONE_CAP,
      [0.52, 0.56, 0.34],
      [x + r * Math.sin(theta), top + 0.28, z + r * Math.cos(theta)],
      theta,
    )
  }
  // 朝外的箭窗：一道窄长的暗缝贴在塔身外表面。
  const ox = Math.cos(outward),
    oz = Math.sin(outward)
  box(
    parts,
    GATE,
    [0.3, 1.1, 0.12],
    [x + ox * (body * 0.98), height * 0.58, z + oz * (body * 0.98)],
    Math.atan2(ox, oz),
  )
}

/** 朝桥尾那一面墙是第几条边（第 k 条边连接第 k 与 k+1 号角）。 */
export function fortGateEdge(): number {
  const end = BRIDGE.at(-1)!
  const [lx, lz] = worldToFort(end[0]!, end[1]!)
  const want = Math.atan2(lz, lx)
  let best = 0,
    bestDiff = Infinity
  for (let k = 0; k < 6; k++) {
    const mid = (Math.PI / 3) * k + Math.PI / 6
    const diff = Math.abs(Math.atan2(Math.sin(mid - want), Math.cos(mid - want)))
    if (diff < bestDiff) {
      bestDiff = diff
      best = k
    }
  }
  return best
}

/** 六边形薄板：圆柱 6 段，转 90° 让顶点落在极角 0°、60°…… 与六个角对齐。 */
function hexSlab(
  parts: THREE.BufferGeometry[],
  colour: THREE.Color,
  radius: number,
  height: number,
  y: number,
): void {
  const g = new THREE.CylinderGeometry(radius, radius, height, 6)
  g.rotateY(Math.PI / 2)
  g.translate(0, y, 0)
  parts.push(paint(g, colour))
}

/**
 * 要塞（局部坐标，地面 y = 0，整体按 `FORT_PLAN.yaw` 转）：六边形城墙，六角各一座棱堡，
 * 朝桥那面开门。**院里不再有红瓦小楼**——那块地是工事区：中央一座低矮的指挥台与旗杆，
 * 六个角楼顶各是一个炮位（见 `defensePads.ts`）。
 */
export function buildFort(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const { radius, wall, thickness } = FORT_PLAN
  const corners = fortCorners()
  const gate = fortGateEdge()
  // 院子地面与墙脚外扩的石基（连续裙摆）。
  hexSlab(parts, COURTYARD, radius - 0.5, 0.12, 0.06)
  hexSlab(parts, STONE_DARK, radius + 0.7, 0.9, 0.45)
  for (let k = 0; k < 6; k++) {
    const [ax, az] = corners[k]!,
      [bx, bz] = corners[(k + 1) % 6]!
    const length = Math.hypot(bx - ax, bz - az)
    crenellatedWall(parts, ax, az, bx, bz, wall, thickness, k === gate ? length / 2 : undefined)
  }
  corners.forEach(([x, z], k) => bastion(parts, x, z, wall + BASTION.rise, (Math.PI / 3) * k))
  // 总部：院子正中的指挥塔楼（海盗唯一的军事目标）。六边形石台基 → 两层塔身（门朝要塞大门，
  // 一圈窄窗）→ 挑出的垛口檐 → 红瓦六角攒尖顶 → 顶上旗杆与红底白条旗。比城墙（4.2）高一截，
  // 远远就能认出来；台基半径 2.8，离六个角楼的炮位都有一圈空地。
  hexSlab(parts, STONE_DARK, 2.9, 0.6, 0.3)
  hexSlab(parts, STONE_CAP, 2.6, 0.14, 0.67)
  drum(parts, STONE, 1.85, 2.05, 3.8, 0, 0.74 + 1.9, 0, 6)
  drum(parts, STONE_DARK, 2.08, 2.08, 0.18, 0, 2.3, 0, 6)
  drum(parts, STONE_CAP, 2.3, 2.1, 0.4, 0, 4.74, 0, 6)
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 3) * k + Math.PI / 6
    box(parts, STONE_CAP, [0.42, 0.45, 0.42], [2.12 * Math.cos(a), 5.16, 2.12 * Math.sin(a)], -a)
    // 窄窗：上下两层。
    if (k !== gate)
      for (const y of [1.7, 3.5])
        box(parts, GATE, [0.12, 0.7, 0.36], [1.93 * Math.cos(a), y, 1.93 * Math.sin(a)], -a)
  }
  {
    const a = (Math.PI / 3) * gate + Math.PI / 6
    box(parts, GATE, [0.14, 1.5, 0.9], [2.0 * Math.cos(a), 1.5, 2.0 * Math.sin(a)], -a)
    box(parts, STONE_CAP, [0.3, 0.18, 1.2], [2.05 * Math.cos(a), 2.32, 2.05 * Math.sin(a)], -a)
  }
  const roof = new THREE.ConeGeometry(2.0, 1.9, 6)
  roof.translate(0, 4.94 + 0.95, 0)
  parts.push(paint(roof, new THREE.Color(0xb5402f)))
  const flagPole = new THREE.Color(0xe8e2d6)
  drum(parts, flagPole, 0.06, 0.08, 3.2, 0, 6.8 + 1.6, 0, 6)
  drum(parts, new THREE.Color(0xd9b04a), 0.13, 0.13, 0.16, 0, 10.06, 0, 6)
  box(parts, new THREE.Color(0xc2362d), [0.05, 1.0, 1.6], [0, 9.4, 0.82])
  box(parts, new THREE.Color(0xf1ead8), [0.1, 0.2, 1.6], [0, 9.4, 0.82])
  const merged = mergeGeometries(parts)!
  merged.rotateY(FORT_PLAN.yaw)
  return merged
}

/** 桥面宽度与桥面顶高。 */
export const BRIDGE_WIDTH = 2.8
/**
 * 桥面略高出崖顶 0.05：桥头一段压在平顶上，正好齐平就是两张共面的大平面，会闪；
 * 0.05 的台阶在这个镜头下看不出来，道路照样接得上。
 */
export const BRIDGE_DECK_Y = GROUND_Y + 0.05

/**
 * 石拱桥：沿 `layout.bridge` 的每一段，桥身是一块挖了拱洞的墙板（Shape 带洞挤出），
 * 墩子间距约 5.5；桥面板、两侧矮护墙压在上面。
 */
export function buildBridge(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const deckBottom = BRIDGE_DECK_Y - 0.7
  for (let i = 0; i < BRIDGE.length - 1; i++) {
    const [ax, az] = BRIDGE[i]!,
      [bx, bz] = BRIDGE[i + 1]!
    const length = Math.hypot(bx! - ax!, bz! - az!)
    const yaw = Math.atan2(bx! - ax!, bz! - az!)
    const spans = Math.max(1, Math.round(length / 5.5))
    const span = length / spans
    // 桥身墙板：在 (u, y) 平面里画，u 沿桥走向。
    const shape = new THREE.Shape()
    shape.moveTo(0, COLUMN_FOOT_Y)
    shape.lineTo(length, COLUMN_FOOT_Y)
    shape.lineTo(length, deckBottom)
    shape.lineTo(0, deckBottom)
    shape.lineTo(0, COLUMN_FOOT_Y)
    for (let s = 0; s < spans; s++) {
      const pier = Math.min(1.3, span * 0.28)
      const left = s * span + pier / 2,
        right = (s + 1) * span - pier / 2
      const radius = (right - left) / 2
      // 拱脚随桥面高度走：桥面抬到 12 之后，拱若还停在 3 高，拱上会压一大片实墙。
      const springing = Math.min(deckBottom - radius - 0.8, deckBottom * 0.48)
      const arch = new THREE.Path()
      arch.moveTo(left, COLUMN_FOOT_Y + 0.01)
      arch.lineTo(right, COLUMN_FOOT_Y + 0.01)
      arch.lineTo(right, springing)
      arch.absarc(left + radius, springing, radius, 0, Math.PI, false)
      arch.lineTo(left, COLUMN_FOOT_Y + 0.01)
      shape.holes.push(arch)
    }
    const wall = new THREE.ExtrudeGeometry(shape, {
      depth: BRIDGE_WIDTH - 0.3,
      bevelEnabled: false,
      curveSegments: 6,
    })
    // Shape 在 xy 平面、沿 z 挤出：x → 沿桥，z → 横向。摆正后绕 y 转到桥的走向。
    wall.translate(0, 0, -(BRIDGE_WIDTH - 0.3) / 2)
    wall.rotateY(yaw - Math.PI / 2)
    wall.translate(ax!, 0, az!)
    parts.push(paint(wall, STONE))
    // 桥面板与护墙。
    const mx = (ax! + bx!) / 2,
      mz = (az! + bz!) / 2
    box(parts, STONE_CAP, [BRIDGE_WIDTH, 0.3, length + 0.6], [mx, BRIDGE_DECK_Y - 0.15, mz], yaw)
    for (const side of [-1, 1]) {
      const ox = Math.cos(yaw) * side * (BRIDGE_WIDTH / 2 - 0.15)
      const oz = -Math.sin(yaw) * side * (BRIDGE_WIDTH / 2 - 0.15)
      box(parts, STONE, [0.3, 0.55, length + 0.4], [mx + ox, BRIDGE_DECK_Y + 0.27, mz + oz], yaw)
    }
    // 桥头：崖顶上的一块石砌落脚台，比桥面宽一圈，桥从平地上自然起步。
    if (i === 0) {
      box(
        parts,
        STONE_DARK,
        [BRIDGE_WIDTH + 1.6, 0.5, BRIDGE_WIDTH + 1.6],
        [ax!, BRIDGE_DECK_Y - 0.25, az!],
        yaw,
      )
      box(
        parts,
        STONE_CAP,
        [BRIDGE_WIDTH + 1.2, 0.12, BRIDGE_WIDTH + 1.2],
        [ax!, BRIDGE_DECK_Y + 0.02, az!],
        yaw,
      )
    }
    // 转折处的方墩：把两段桥接起来，不露缝。
    if (i > 0) {
      box(
        parts,
        STONE_DARK,
        [BRIDGE_WIDTH + 0.6, deckBottom - COLUMN_FOOT_Y, BRIDGE_WIDTH + 0.6],
        [ax!, (deckBottom + COLUMN_FOOT_Y) / 2, az!],
        yaw,
      )
      box(
        parts,
        STONE_CAP,
        [BRIDGE_WIDTH + 0.2, 0.3, BRIDGE_WIDTH + 0.2],
        [ax!, BRIDGE_DECK_Y - 0.15, az!],
        yaw,
      )
    }
  }
  return mergeGeometries(parts)!
}

/**
 * 桥中段那根大岩柱：层层叠起的石块，比桥面略高，顶上长草。站在桥第二个转角的**内侧**，
 * 离两段桥面都 4 个单位以上——桥读成绕着它拐弯，而不是被它挡断。
 */
export const PILLAR = { x: 33.4, z: 23.0, radius: 2.6, top: GROUND_Y + 3.4 }

export function pillarChunks(): RockChunk[] {
  const chunks: RockChunk[] = []
  const layers = 6
  const layerHeight = (PILLAR.top - COLUMN_FOOT_Y) / layers
  const tints = [0xcfae82, 0xc7a379, 0xd8bc93].map((c) => new THREE.Color(c))
  for (let k = 0; k < layers; k++) {
    const t = k / (layers - 1)
    const seed = 777 + k * 13.1
    // 底块不比柱身宽：宽出来的一圈平台会整片落在岩柱与桥面的阴影里，读成一个黑块。
    const radius = PILLAR.radius * (k === 0 ? 0.95 : 1.05 - t * 0.22)
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, seedUnit(seed) * Math.PI, 0))
    const tint = tints[k % tints.length]!.clone()
    chunks.push({
      position: [
        PILLAR.x + (seedUnit(seed + 1) - 0.5) * 0.5,
        COLUMN_FOOT_Y + layerHeight * (k + 0.5),
        PILLAR.z + (seedUnit(seed + 2) - 0.5) * 0.5,
      ],
      size: [radius * 2, layerHeight * 1.15, radius * 1.85],
      quaternion: [q.x, q.y, q.z, q.w],
      variant: Math.floor(seedUnit(seed + 3) * ROCK_VARIANTS),
      tint,
    })
  }
  return chunks
}

/** 岩柱顶上的一撮草和两团灌木（概念图里柱顶是绿的）。 */
export function pillarCap(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const top = PILLAR.top + 0.05
  const turf = new THREE.CylinderGeometry(PILLAR.radius * 0.72, PILLAR.radius * 0.8, 0.3, 7)
  turf.translate(PILLAR.x, top, PILLAR.z)
  parts.push(paint(turf, new THREE.Color(0x6f8f34)))
  for (const [dx, dz, r] of [
    [-0.5, 0.3, 0.8],
    [0.6, -0.4, 0.65],
    [0.2, 0.9, 0.5],
  ] as const) {
    const bush = new THREE.IcosahedronGeometry(r, 0)
    bush.scale(1, 0.75, 1)
    bush.translate(PILLAR.x + dx, top + r * 0.55, PILLAR.z + dz)
    parts.push(paint(bush, new THREE.Color(0x456f2b)))
  }
  return mergeGeometries(parts)!
}
