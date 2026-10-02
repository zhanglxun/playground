import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { seedUnit } from '../shared/proceduralMath'
import { COLUMN_FOOT_Y, ROCK_VARIANTS, type RockChunk } from './cliffFortressColumns'
import { GROUND_Y } from './cliffFortressLand'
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
const PLASTER = new THREE.Color(0xf1ebdf)
const ROOF = new THREE.Color(0xc0572f)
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

/** 要塞平面：以礁岛主轴为长边的矩形，局部坐标（x 横、z 纵）。 */
/** 礁岛主轴从西南 (44, 12) 斜向东北 (60, 40)，要塞沿它转 0.36 弧度。 */
export const FORT_PLAN = { halfX: 5.6, halfZ: 8.2, yaw: 0.36, wall: 4.2, thickness: 1.3 }

/** 局部坐标 → 世界坐标，给测试与植被避让用。 */
export function fortToWorld(x: number, z: number): [number, number] {
  const [ox, , oz] = FORT_ORIGIN
  const cos = Math.cos(FORT_PLAN.yaw),
    sin = Math.sin(FORT_PLAN.yaw)
  return [ox! + x * cos + z * sin, oz! - x * sin + z * cos]
}
const FORT_ORIGIN = CLIFF_LAYOUT.landmarks.find((landmark) => landmark.id === 'cliff-fort')!
  .position as readonly number[]

/** 世界坐标 → 要塞局部坐标（`fortToWorld` 的逆）。 */
export function worldToFort(x: number, z: number): [number, number] {
  const dx = x - FORT_ORIGIN[0]!,
    dz = z - FORT_ORIGIN[2]!
  const cos = Math.cos(FORT_PLAN.yaw),
    sin = Math.sin(FORT_PLAN.yaw)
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

/** 角上的棱堡：比墙高一截的方塔，四边城垛。 */
function bastion(parts: THREE.BufferGeometry[], x: number, z: number, height: number): void {
  const size = 3.2
  box(parts, STONE_DARK, [size + 0.5, 1.2, size + 0.5], [x, 0.6, z])
  box(parts, STONE, [size, height, size], [x, height / 2, z])
  box(parts, STONE_CAP, [size + 0.25, 0.24, size + 0.25], [x, height + 0.12, z])
  for (const [dx, dz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ] as const)
    box(
      parts,
      STONE_CAP,
      [0.55, 0.62, 0.55],
      [x + dx * (size / 2 - 0.3), height + 0.55, z + dz * (size / 2 - 0.3)],
    )
}

/**
 * 要塞（局部坐标，地面 y = 0，整体按 `FORT_PLAN.yaw` 转）。
 * 门开在朝桥的西侧长墙上，院里一栋红瓦小楼、一根旗杆。
 */
export function buildFort(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const { halfX, halfZ, wall, thickness } = FORT_PLAN
  const [, gateZ] = worldToFort(BRIDGE.at(-1)![0]!, BRIDGE.at(-1)![1]!)
  // 院子地面：夯土色的一块，盖住礁岛顶上的草。
  box(parts, COURTYARD, [halfX * 2 - 0.5, 0.12, halfZ * 2 - 0.5], [0, 0.06, 0])
  // 墙体脚下一圈外扩的石基（连续裙摆）。
  box(parts, STONE_DARK, [halfX * 2 + 1.1, 0.9, halfZ * 2 + 1.1], [0, 0.45, 0])
  const corners = [
    [-halfX, -halfZ],
    [halfX, -halfZ],
    [halfX, halfZ],
    [-halfX, halfZ],
  ] as const
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k]!,
      [bx, bz] = corners[(k + 1) % 4]!
    // 西墙（-x 那条，k = 3：从 (-halfX, halfZ) 到 (-halfX, -halfZ)）开门，正对桥尾。
    crenellatedWall(parts, ax, az, bx, bz, wall, thickness, k === 3 ? halfZ - gateZ : undefined)
  }
  for (const [x, z] of corners) bastion(parts, x, z, wall + 1.6)
  // 院里的小楼：两层白墙、四坡红瓦。
  box(parts, PLASTER, [4.2, 3, 3.4], [1.2, 1.5, 1.5])
  const roof = new THREE.ConeGeometry(3.1, 1.3, 4)
  roof.rotateY(Math.PI / 4)
  roof.scale(1.05, 1, 0.86)
  roof.translate(1.2, 3.65, 1.5)
  parts.push(paint(roof, ROOF))
  box(parts, GATE, [0.9, 1.5, 0.05], [1.2, 0.75, 3.22])
  // 旗杆与旗。
  box(parts, new THREE.Color(0xe8e2d6), [0.12, 5, 0.12], [-3.5, 2.5, -4.5])
  box(parts, new THREE.Color(0xc2362d), [0.05, 0.9, 1.5], [-3.5, 4.5, -3.85])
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
