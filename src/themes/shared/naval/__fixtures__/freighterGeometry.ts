import * as THREE from 'three'
import { MeshKit, type V3 } from '../../../coralArchipelago/blindBox/meshKit'
import { CONTAINER_SIZE, DECK_Y, HULL_HALF_LENGTH, HULL_HALF_WIDTH } from '../../../coralArchipelago/blindBox/freighterShape'

/**
 * 货轮和集装箱的几何（规划 1.15.0 F1、§12.3）：鲜艳分色、顶点色、平面着色。
 *
 * - 船体：红色船底（水线下）+ 白色水线带 + 深蓝船壳 + 白色舷边；绿色甲板、蓝色舱盖；
 *   白色船桥（四层、窗带、驾驶台两翼、雷达桅）、黄红蓝条纹烟囱、橙色救生艇、黄色吊机、
 *   船头楼和锚、栏杆、锈迹、吃水线一圈白色浮沫。
 * - 集装箱：长边是波纹肋条（12 道，深浅交替）、角柱、上下边梁、八个角件；门那一头有门缝、
 *   四根锁杆和把手；箱顶单独一块（开箱时弹开），顶边提亮一档（高光）。
 *
 * 船体局部坐标同 `freighterShape.ts`：+z 船头，y = 0 水线。
 */

const RED_BOTTOM = '#c0392b'
const BOOT_WHITE = '#f4f2ec'
const NAVY = '#1f4a8a'
const NAVY_DARK = '#173a6e'
const NAVY_PLATE = '#22508f'
const GUNWALE = '#f4f2ec'
const DECK_GREEN = '#4f9a63'
const HATCH_BLUE = '#3b86c4'
const BRIDGE_WHITE = '#f6f5ef'
const BRIDGE_SHADE = '#dfe2e2'
const WINDOW = '#2b4a6d'
const CRANE_YELLOW = '#f2c230'
const LIFEBOAT = '#f08a2b'
const RUST = '#8a3b22'
const FOAM = '#f7fbfb'
const DARK = '#2a2d33'

/** 船头尖端的 z（船头比船体矩形略长一点，挡路的矩形已经留了余量）。 */
const BOW_TIP = HULL_HALF_LENGTH + 0.4
const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t))
  return k * k * (3 - 2 * k)
}

/** 某个 z 处船体的半宽：船尾略收、中段平直、船头尖下去。 */
export function hullHalfWidthAt(z: number): number {
  if (z < -14) return 3.55 + (HULL_HALF_WIDTH - 3.55) * smooth((z + HULL_HALF_LENGTH) / 4)
  if (z <= 8) return HULL_HALF_WIDTH
  const t = Math.min(1, (z - 8) / (BOW_TIP - 8))
  return Math.max(0.12, HULL_HALF_WIDTH * (1 - t ** 2.2) ** 0.6)
}

/** 某个 z 处的甲板高：船头楼一带往上翘。 */
function deckAt(z: number): number {
  return DECK_Y + (z < -16 ? 0.1 : 0) + (z > 10 ? 0.9 * ((z - 10) / (BOW_TIP - 10)) ** 1.5 : 0)
}

const STATION_Z = [
  -HULL_HALF_LENGTH, -17.4, -16.6, -15.6, -14, -11, -8, -4, 0, 4, 8, 10, 11.5, 12.8, 14, 15, 15.9, 16.7, 17.4,
  17.9, BOW_TIP,
]

/** 横截面（右舷，从龙骨到甲板）：[x, y]；船头一段往外张一点（外飘）。各段的颜色。 */
function section(z: number): { points: [number, number][]; colors: string[] } {
  const w = hullHalfWidthAt(z),
    deck = deckAt(z)
  const flare = z > 10 ? 0.28 * Math.min(1, (z - 10) / 6) * Math.min(1, w / 1.2) : 0
  const mid = (0.48 + deck - 0.22) / 2
  return {
    points: [
      [0, -1.0],
      [w * 0.45, -0.98],
      [w * 0.78, -0.86],
      [w * 0.95, -0.6],
      [w, -0.3],
      [w, 0.22],
      [w, 0.48],
      [w + flare * 0.4, mid],
      [w + flare, deck - 0.22],
      [w * 1.01 + flare, deck],
    ],
    colors: [RED_BOTTOM, RED_BOTTOM, RED_BOTTOM, RED_BOTTOM, RED_BOTTOM, BOOT_WHITE, NAVY, NAVY_PLATE, GUNWALE],
  }
}

function hull(kit: MeshKit): void {
  const sections = STATION_Z.map((z) => ({ z, deck: deckAt(z), w: hullHalfWidthAt(z), ...section(z) }))
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i]!,
      b = sections[i + 1]!
    for (let k = 0; k < a.points.length - 1; k++) {
      const color = a.colors[k]!
      // 深蓝船壳在船尾一段略深，读得出船尾的弧面。
      const tint = (color === NAVY || color === NAVY_PLATE) && i <= 1 ? NAVY_DARK : color
      for (const side of [1, -1]) {
        const p = (s: typeof a, j: number): V3 => [s.points[j]![0] * side, s.points[j]![1], s.z]
        // 逆时针朝外（背面剔除）：右舷和左舷的顶点顺序相反。
        if (side > 0) kit.quad(p(a, k + 1), p(b, k + 1), p(b, k), p(a, k), tint)
        else kit.quad(p(a, k), p(b, k), p(b, k + 1), p(a, k + 1), tint)
      }
    }
    // 甲板（到舷边外飘的那一圈）。
    const edge = (s: typeof a) => s.points[s.points.length - 1]![0]
    kit.quad([edge(a), a.deck, a.z], [-edge(a), a.deck, a.z], [-edge(b), b.deck, b.z], [edge(b), b.deck, b.z], DECK_GREEN)
  }
  // 船尾板：一整面，按横截面的颜色分层。
  const stern = sections[0]!
  for (let k = 0; k < stern.points.length - 1; k++) {
    const [x0, y0] = stern.points[k]!,
      [x1, y1] = stern.points[k + 1]!
    kit.quad([x0, y0, stern.z], [-x0, y0, stern.z], [-x1, y1, stern.z], [x1, y1, stern.z], stern.colors[k]!)
  }
  // 球鼻艏（水下，透过浅水看得见一点红）。
  kit.sphere([0, -0.55, BOW_TIP - 0.6], [0.55, 0.45, 1.3], RED_BOTTOM, 3, 8)
  // 吃水线一圈白色浮沫：贴着水面、比船体宽一点的一条带子。
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i]!,
      b = sections[i + 1]!
    for (const side of [1, -1]) {
      const inner = (s: typeof a): V3 => [s.w * side, 0.04, s.z]
      const outer = (s: typeof a, grow: number): V3 => [(s.w + grow) * side, 0.04, s.z]
      if (side > 0) kit.quad(inner(b), outer(b, 0.55), outer(a, 0.55), inner(a), FOAM)
      else kit.quad(inner(a), outer(a, 0.55), outer(b, 0.55), inner(b), FOAM)
    }
  }
  kit.quad([-stern.w, 0.04, stern.z], [stern.w, 0.04, stern.z], [stern.w + 0.5, 0.04, stern.z - 0.9], [-stern.w - 0.5, 0.04, stern.z - 0.9], FOAM)
  // 船头劈开的浪：船头前一个白色的楔子。
  kit.quad([0, 0.04, BOW_TIP + 1.1], [0.9, 0.04, BOW_TIP - 0.6], [0.2, 0.04, BOW_TIP - 0.2], [-0.2, 0.04, BOW_TIP - 0.2], FOAM)
  kit.tri([0, 0.04, BOW_TIP + 1.1], [-0.2, 0.04, BOW_TIP - 0.2], [-0.9, 0.04, BOW_TIP - 0.6], FOAM)
  // 锈迹：船壳上几道往下流的锈痕（锚链孔下、排水口下）。
  for (const [z, length] of [[15.2, 1.4], [9.5, 0.9], [3, 1.2], [-4.5, 1], [-11, 1.3]] as const)
    for (const side of [1, -1]) {
      const x = (hullHalfWidthAt(z) + 0.03 + (z > 10 ? 0.2 : 0)) * side
      const top = deckAt(z) - 0.3
      if (side > 0) kit.quad([x, top - length, z + 0.08], [x, top - length, z - 0.08], [x, top, z - 0.12], [x, top, z + 0.12], RUST)
      else kit.quad([x, top - length, z - 0.08], [x, top - length, z + 0.08], [x, top, z + 0.12], [x, top, z - 0.12], RUST)
    }
  // 吃水标记：船头、船尾两侧几道白色短线。
  for (const z of [-16.9, 12.4])
    for (const side of [1, -1])
      for (let i = 0; i < 4; i++) {
        const x = (hullHalfWidthAt(z) + 0.03) * side
        const y = -0.2 + i * 0.42
        if (side > 0) kit.quad([x, y, z + 0.18], [x, y, z - 0.18], [x, y + 0.08, z - 0.18], [x, y + 0.08, z + 0.18], BOOT_WHITE)
        else kit.quad([x, y, z - 0.18], [x, y, z + 0.18], [x, y + 0.08, z + 0.18], [x, y + 0.08, z - 0.18], BOOT_WHITE)
      }
}

/** 只画朝外那一面的小方块（舷窗、窗格、标记）：`normal` 是朝外的方向。 */
function plate(kit: MeshKit, center: V3, size: readonly [number, number], color: string, facing: 'x+' | 'x-' | 'z+' | 'z-') {
  const [a, b] = [size[0] / 2, size[1] / 2]
  const [x, y, z] = center
  if (facing === 'z+') kit.quad([x - a, y - b, z], [x + a, y - b, z], [x + a, y + b, z], [x - a, y + b, z], color)
  else if (facing === 'z-') kit.quad([x + a, y - b, z], [x - a, y - b, z], [x - a, y + b, z], [x + a, y + b, z], color)
  else if (facing === 'x+') kit.quad([x, y - b, z + a], [x, y - b, z - a], [x, y + b, z - a], [x, y + b, z + a], color)
  else kit.quad([x, y - b, z - a], [x, y - b, z + a], [x, y + b, z + a], [x, y + b, z - a], color)
}

function bridge(kit: MeshKit): void {
  const levels: readonly (readonly [number, number, number])[] = [
    // [半宽, 高, 前后长]
    [3.4, 1.2, 6.2],
    [3.2, 1.1, 5.6],
    [3.0, 1.1, 5.0],
    [2.8, 1.15, 4.4],
  ]
  let y = DECK_Y
  const back = -16.6
  levels.forEach(([w, h, depth], level) => {
    const z = back + depth / 2
    kit.box([0, y + h / 2, z], [w * 2, h, depth], level % 2 ? BRIDGE_SHADE : BRIDGE_WHITE, {
      skip: ['bottom'],
      top: BRIDGE_WHITE,
    })
    // 一格一格的窗：前面一排，两侧各一排；最上一层（驾驶台）是一整条大窗。
    const front = z + depth / 2 + 0.012
    if (level === levels.length - 1) {
      for (let i = 0; i < 9; i++) plate(kit, [-w + 0.35 + (i * (w * 2 - 0.7)) / 8, y + h * 0.6, front], [0.5, h * 0.42], WINDOW, 'z+')
    } else
      for (let i = 0; i < 8; i++) plate(kit, [-w + 0.45 + (i * (w * 2 - 0.9)) / 7, y + h * 0.58, front], [0.36, h * 0.3], WINDOW, 'z+')
    for (const side of [1, -1])
      for (let i = 0; i < 5; i++)
        plate(kit, [side * (w + 0.012), y + h * 0.58, z - depth / 2 + 0.6 + (i * (depth - 1.2)) / 4], [0.34, h * 0.28], WINDOW, side > 0 ? 'x+' : 'x-')
    // 每层的檐（一道浅灰的线）。
    kit.box([0, y + h - 0.03, z + 0.02], [w * 2 + 0.12, 0.06, depth + 0.12], BRIDGE_SHADE, { skip: ['bottom'] })
    y += h
  })
  // 驾驶台两翼（带窗）、前面的遮阳檐。
  kit.box([0, y - 0.3, back + 4.0], [8.6, 0.16, 0.9], BRIDGE_WHITE)
  for (const side of [1, -1]) {
    kit.box([side * 4.1, y - 0.65, back + 4.0], [0.14, 0.6, 0.8], BRIDGE_WHITE)
    plate(kit, [side * 4.18, y - 0.62, back + 4.0], [0.5, 0.3], WINDOW, side > 0 ? 'x+' : 'x-')
  }
  kit.box([0, y + 0.02, back + 4.55], [5.8, 0.06, 0.4], BRIDGE_SHADE)
  // 救生圈：船桥两侧各两只，橙白相间。
  for (const side of [1, -1])
    for (const dz of [0.9, 3.4]) {
      kit.cylinder([side * 3.42, DECK_Y + 1.7, back + dz], 0.24, 0.24, 0.07, 8, LIFEBOAT, { axis: 'x', cap: BRIDGE_WHITE })
    }
  // 雷达桅：白杆、横桁、雷达。
  kit.box([0, y + 1.1, back + 2.6], [0.16, 2.2, 0.16], BRIDGE_WHITE)
  kit.box([0, y + 1.9, back + 2.6], [2.4, 0.1, 0.12], BRIDGE_WHITE)
  kit.box([0, y + 2.35, back + 2.6], [1.2, 0.08, 0.3], DARK)
  kit.box([0.9, y + 1.6, back + 2.6], [0.2, 0.2, 0.2], '#e04a3a')
  // 烟囱：黄身、红蓝两道、黑顶（「彩色条纹烟囱」）。
  const funnelBase = DECK_Y + 2.3
  const fz = back + 1.3
  const bands: readonly [string, number][] = [
    [CRANE_YELLOW, 1.0],
    ['#e04a3a', 0.45],
    [CRANE_YELLOW, 0.25],
    ['#2f7fd1', 0.45],
    [CRANE_YELLOW, 0.35],
    [DARK, 0.4],
  ]
  let fy = funnelBase
  for (const [color, h] of bands) {
    kit.cylinder([0, fy + h / 2, fz], 0.95, 1.0, h, 14, color, { cap: color === DARK ? DARK : null })
    fy += h
  }
  // 烟囱顶上两根排气管。
  for (const x of [-0.3, 0.3]) kit.cylinder([x, fy + 0.3, fz - 0.1], 0.14, 0.14, 0.6, 6, DARK)
  // 船尾旗杆和一面小红旗。
  kit.box([0, DECK_Y + 1.1, -HULL_HALF_LENGTH + 0.3], [0.08, 1.8, 0.08], BRIDGE_WHITE)
  kit.quad([0, DECK_Y + 1.5, -HULL_HALF_LENGTH + 0.3], [0, DECK_Y + 1.5, -HULL_HALF_LENGTH - 0.6], [0, DECK_Y + 2.0, -HULL_HALF_LENGTH - 0.6], [0, DECK_Y + 2.0, -HULL_HALF_LENGTH + 0.3], '#e04a3a')
  kit.quad([0, DECK_Y + 1.5, -HULL_HALF_LENGTH - 0.6], [0, DECK_Y + 1.5, -HULL_HALF_LENGTH + 0.3], [0, DECK_Y + 2.0, -HULL_HALF_LENGTH + 0.3], [0, DECK_Y + 2.0, -HULL_HALF_LENGTH - 0.6], '#e04a3a')
  // 船尾的系缆绞车。
  for (const x of [-2.2, 2.2]) kit.cylinder([x, DECK_Y + 0.35, -17.2], 0.3, 0.3, 0.7, 8, '#c0392b', { axis: 'x' })
  // 救生艇：两侧各一只橙色的，挂在吊艇架上。
  for (const side of [1, -1]) {
    kit.sphere([side * 3.75, DECK_Y + 2.0, back + 3.2], [0.45, 0.4, 1.3], LIFEBOAT, 3, 8)
    for (const dz of [-0.8, 0.8]) kit.box([side * 3.6, DECK_Y + 2.55, back + 3.2 + dz], [0.6, 0.08, 0.08], BRIDGE_WHITE)
  }
}

function deckGear(kit: MeshKit): void {
  // 舱盖（船头那半条船是空着的：「半船集装箱」），盖板上一道道加强筋。
  for (const z of [3.6, 8.2]) {
    kit.box([0, DECK_Y + 0.22, z], [6.4, 0.44, 3.8], HATCH_BLUE, { skip: ['bottom'] })
    for (let i = 0; i < 6; i++)
      kit.box([0, DECK_Y + 0.47, z - 1.6 + i * 0.64], [6.2, 0.06, 0.08], '#2f6ea3', { skip: ['bottom'] })
    for (const x of [-1.6, 1.6]) kit.box([x, DECK_Y + 0.47, z], [0.06, 0.05, 3.7], '#2f6ea3', { skip: ['bottom'] })
  }
  // 集装箱的绑扎桥：黄色的立柱和横梁，夹在两排箱子前后。
  for (const z of [-7.55, -1.15]) {
    for (const x of [-3.05, 3.05]) kit.box([x, DECK_Y + 1.45, z], [0.12, 2.9, 0.12], CRANE_YELLOW, { skip: ['bottom'] })
    kit.box([0, DECK_Y + 2.95, z], [6.2, 0.1, 0.12], CRANE_YELLOW)
  }
  // 通风筒（蘑菇头）和系缆桩。
  for (const [x, z] of [[-2.8, 1.8], [2.8, 1.8], [-2.8, 11.2], [2.8, 11.2]] as const) {
    kit.cylinder([x, DECK_Y + 0.4, z], 0.16, 0.16, 0.8, 6, BRIDGE_WHITE)
    kit.cylinder([x, DECK_Y + 0.85, z], 0.28, 0.3, 0.14, 6, BRIDGE_WHITE)
  }
  for (const z of [-12.5, -9.5, 5.8, 12])
    for (const side of [1, -1])
      for (const dz of [-0.25, 0.25]) kit.cylinder([side * 3.3, DECK_Y + 0.2, z + dz], 0.13, 0.13, 0.4, 6, DARK)
  // 集装箱底下的舱盖。
  kit.box([0, DECK_Y + 0.1, -4.3], [6.4, 0.2, 7], HATCH_BLUE, { skip: ['bottom'] })
  // 吊机：黄色基座 + 斜着的吊臂。
  for (const z of [0.9, 10.6]) {
    kit.cylinder([0, DECK_Y + 1.1, z], 0.45, 0.55, 2.2, 8, CRANE_YELLOW)
    kit.box([0, DECK_Y + 2.4, z], [1.1, 0.7, 1.1], CRANE_YELLOW, { skip: ['bottom'] })
    kit.box([0.25, DECK_Y + 2.45, z + 0.1], [0.4, 0.3, 0.5], WINDOW, { skip: ['bottom'] })
    kit.group([0, DECK_Y + 2.6, z], [-0.55, 0.35, 0], () => {
      kit.box([0, 0, 2.6], [0.32, 0.32, 5.2], CRANE_YELLOW)
      kit.box([0, -0.4, 5.1], [0.05, 0.8, 0.05], DARK)
      kit.box([0, -0.85, 5.1], [0.3, 0.15, 0.3], DARK)
    })
  }
  // 船头楼：抬高的一截甲板、锚机、船头小桅。
  kit.box([0, DECK_Y + 0.85, 14.6], [5.2, 0.5, 3.4], DECK_GREEN, { skip: ['bottom'], side: GUNWALE })
  kit.cylinder([0, DECK_Y + 1.3, 14.4], 0.35, 0.35, 0.6, 8, '#c0392b')
  kit.box([0, DECK_Y + 2.6, 16.2], [0.14, 3, 0.14], BRIDGE_WHITE)
  kit.box([0, DECK_Y + 3.6, 16.2], [0.24, 0.24, 0.24], '#ffd84a')
  // 锚：船头两侧。
  for (const side of [1, -1]) {
    kit.box([side * 2.75, DECK_Y - 0.4, 15.6], [0.1, 0.6, 0.45], DARK)
    kit.box([side * 2.7, DECK_Y - 0.75, 15.6], [0.12, 0.12, 0.8], DARK)
  }
  // 栏杆：两舷一根白色扶手、一排立柱。
  for (const side of [1, -1]) {
    kit.box([side * (HULL_HALF_WIDTH - 0.05), DECK_Y + 0.55, -2], [0.06, 0.06, 26], BRIDGE_WHITE)
    for (let z = -14.5; z <= 11; z += 1.25)
      kit.box([side * (HULL_HALF_WIDTH - 0.05), DECK_Y + 0.28, z], [0.05, 0.5, 0.05], BRIDGE_WHITE, {
        skip: ['top', 'bottom'],
      })
  }
  // 船头楼两侧的舷窗。
  for (const side of [1, -1])
    for (let i = 0; i < 5; i++) {
      const z = 12.4 + i * 0.9
      plate(kit, [side * (hullHalfWidthAt(z) + 0.24 * Math.min(1, (z - 10) / 6) + 0.03), DECK_Y + 0.15, z], [0.22, 0.22], '#dfe9f2', side > 0 ? 'x+' : 'x-')
    }
  // 吊机的钢索、驾驶室窗。
  for (const z of [0.9, 10.6]) {
    plate(kit, [0.25, DECK_Y + 2.47, z + 0.36], [0.3, 0.2], '#8fd3ff', 'z+')
  }
}

/** 货轮本体（不含甲板上的集装箱：那些是库存，单独画、会一只一只掉下去）。 */
export function freighterHullKit(): MeshKit {
  const kit = new MeshKit()
  hull(kit)
  bridge(kit)
  deckGear(kit)
  return kit
}

const shade = (hex: string, amount: number) => {
  const color = new THREE.Color(hex)
  if (amount > 0) color.lerp(new THREE.Color('#ffffff'), amount)
  else color.multiplyScalar(1 + amount)
  return `#${color.getHexString()}`
}

/**
 * 一只集装箱：`body`（四壁、角件、门）和 `roof`（箱顶，开箱时弹开）。局部原点在箱子正中，
 * 长边沿 z。约 190 面。
 */
export function containerKits(color: string): { body: MeshKit; roof: MeshKit } {
  const [width, height, length] = CONTAINER_SIZE
  const w = width / 2,
    h = height / 2,
    l = length / 2
  const body = new MeshKit()
  const light = shade(color, 0.12),
    dark = shade(color, -0.22),
    frame = shade(color, -0.38)
  // 长边：12 道波纹，深浅交替，侧光下读得出一道一道的肋条。
  const ribs = 12
  for (const side of [1, -1]) {
    for (let k = 0; k < ribs; k++) {
      const z0 = -l + 0.08 + ((length - 0.16) * k) / ribs,
        z1 = -l + 0.08 + ((length - 0.16) * (k + 1)) / ribs
      const x0 = (w - (k % 2 ? 0.05 : 0)) * side,
        x1 = (w - ((k + 1) % 2 ? 0.05 : 0)) * side
      const tint = k % 2 ? dark : light
      if (side > 0) kit4(body, [x1, -h + 0.08, z1], [x0, -h + 0.08, z0], [x0, h - 0.08, z0], [x1, h - 0.08, z1], tint)
      else kit4(body, [x0, -h + 0.08, z0], [x1, -h + 0.08, z1], [x1, h - 0.08, z1], [x0, h - 0.08, z0], tint)
    }
    // 上下边梁（只画朝外的面）。
    body.box([side * (w + 0.005), h - 0.04, 0], [0.04, 0.08, length], frame, { skip: ['bottom', 'front', 'back'] })
    body.box([side * (w + 0.005), -h + 0.04, 0], [0.04, 0.08, length], frame, { skip: ['top', 'front', 'back'] })
  }
  // 箱头（+z）一整面；门那一头（-z）两扇门、门缝、四根锁杆、把手。
  body.quad([-w, -h, l], [w, -h, l], [w, h, l], [-w, h, l], color)
  body.quad([w, -h, -l], [-w, -h, -l], [-w, h, -l], [w, h, -l], dark)
  body.box([0, 0, -l - 0.01], [0.03, height - 0.1, 0.02], frame, { skip: ['back', 'top', 'bottom', 'left', 'right'] })
  for (const x of [-0.5, -0.2, 0.2, 0.5]) {
    body.box([x * w * 2 * 0.5, 0, -l - 0.025], [0.04, height - 0.14, 0.04], '#c8ccd4', { skip: ['back', 'top', 'bottom'] })
    body.box([x * w * 2 * 0.5 + 0.05, -0.15, -l - 0.05], [0.1, 0.04, 0.03], '#c8ccd4', { skip: ['back', 'top', 'bottom', 'left', 'right'] })
  }
  // 角柱和八个角件（加固件）。
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      body.box([x * (w - 0.04), 0, z * (l - 0.04)], [0.09, height - 0.12, 0.09], frame, {
        skip: ['top', 'bottom', x > 0 ? 'left' : 'right', z > 0 ? 'back' : 'front'],
      })
      for (const y of [-1, 1])
        body.box([x * (w - 0.05), y * (h - 0.05), z * (l - 0.06)], [0.13, 0.11, 0.15], '#d9dde2', {
          skip: [y > 0 ? 'bottom' : 'top', x > 0 ? 'left' : 'right', z > 0 ? 'back' : 'front'],
        })
    }
  // 箱顶：中间微微隆起的四块，比箱体亮一档（顶边的高光）。
  const roof = new MeshKit()
  const top = shade(color, 0.28)
  roof.quad([-w, h, l], [0, h + 0.04, l], [0, h + 0.04, -l], [-w, h, -l], top)
  roof.quad([0, h + 0.04, l], [w, h, l], [w, h, -l], [0, h + 0.04, -l], shade(color, 0.2))
  roof.box([0, h + 0.03, 0], [width * 0.98, 0.02, 0.06], light, { skip: ['bottom'] })
  return { body, roof }
}

function kit4(kit: MeshKit, a: V3, b: V3, c: V3, d: V3, color: string) {
  kit.quad(a, b, c, d, color)
}

/** 漂着的箱子底下一圈白浮沫（贴水面，不跟着箱子上下起伏）。 */
export function foamKit(): MeshKit {
  const kit = new MeshKit()
  const [width, , length] = CONTAINER_SIZE
  const rx = width / 2 + 0.55,
    rz = length / 2 + 0.55
  const segments = 14
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2,
      a1 = ((i + 1) / segments) * Math.PI * 2
    const ring = (a: number, grow: number): V3 => [Math.sin(a) * (rx * grow), 0, Math.cos(a) * (rz * grow)]
    kit.quad(ring(a0, 0.62), ring(a0, 1), ring(a1, 1), ring(a1, 0.62), i % 3 ? FOAM : '#dff1f2')
  }
  return kit
}

/**
 * 船尾的白沫（第二轮）：单位长度的一条带子（局部 z 从 0 往后到 -1，半宽从 0.55 张到 1），
 * 中间碎成一块一块、两边是连着的浪边；`variant` 换一种碎法，隔一会儿换着画就像在翻滚。
 * 摆的时候按船速缩放长和宽，停下来就收成零。
 */
export function sternWakeKit(variant: number): MeshKit {
  const kit = new MeshKit()
  const segments = 12
  const white = '#f7fbfb',
    aqua = '#d6f1f0',
    pale = '#bfe5e6'
  for (let i = 0; i < segments; i++) {
    const z0 = -i / segments,
      z1 = -(i + 1) / segments
    const w0 = 0.55 + 0.45 * (i / segments),
      w1 = 0.55 + 0.45 * ((i + 1) / segments)
    // 两边的浪边：一直连着，越往后越细。
    const edge0 = 0.22 * (1 - i / segments) + 0.05,
      edge1 = 0.22 * (1 - (i + 1) / segments) + 0.05
    for (const side of [1, -1]) {
      const a: V3 = [side * w0, 0, z0],
        b: V3 = [side * (w0 - edge0), 0, z0],
        c: V3 = [side * (w1 - edge1), 0, z1],
        d: V3 = [side * w1, 0, z1]
      if (side > 0) kit.quad(b, a, d, c, i % 2 ? white : aqua)
      else kit.quad(a, b, c, d, i % 2 ? white : aqua)
    }
    // 中间的碎沫：一块一块，有的格子空着（按 variant 错开）。
    const pieces = 3
    for (let k = 0; k < pieces; k++) {
      if ((i + k + variant) % 3 === 0) continue
      const x0 = -w0 * 0.7 + (k / pieces) * w0 * 1.4,
        x1 = -w0 * 0.7 + ((k + 0.75) / pieces) * w0 * 1.4
      const shrink = i / segments
      const zA = z0 - 0.01,
        zB = z1 + 0.02
      kit.quad(
        [x0 * (1 - shrink * 0.2), 0, zA],
        [x1 * (1 - shrink * 0.2), 0, zA],
        [x1, 0, zB],
        [x0, 0, zB],
        (k + i) % 2 ? pale : white,
      )
    }
  }
  return kit
}

/** 船头劈开的浪（八字）：从船头往两侧斜后方张开的两道白浪；单位长度，按船速缩放。 */
export function bowWaveKit(): MeshKit {
  const kit = new MeshKit()
  const steps = 8
  for (const side of [1, -1]) {
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps,
        t1 = (i + 1) / steps
      const p = (t: number, out: number): V3 => [side * (0.15 + t * 0.55 + out), 0, -t]
      const thick0 = 0.12 * (1 - t0) + 0.03,
        thick1 = 0.12 * (1 - t1) + 0.03
      const color = i % 2 ? '#f7fbfb' : '#d6f1f0'
      if (side > 0) kit.quad(p(t0, 0), p(t0, thick0), p(t1, thick1), p(t1, 0), color)
      else kit.quad(p(t1, 0), p(t1, thick1), p(t0, thick0), p(t0, 0), color)
    }
  }
  return kit
}

/** 抓钩的铁爪（甩出去以后在绳子那头画）：一根铁杆、四只爪子。 */
export function grappleHeadKit(): MeshKit {
  const kit = new MeshKit()
  kit.box([0, 0.25, 0], [0.12, 0.6, 0.12], '#8f9aa5')
  kit.cylinder([0, 0.6, 0], 0.1, 0.1, 0.06, 6, '#4a525a', { axis: 'x' })
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2
    kit.group([0, 0, 0], [0, a, 0], () => {
      kit.box([0, -0.02, 0.18], [0.09, 0.09, 0.36], '#8f9aa5')
      kit.box([0, 0.14, 0.34], [0.08, 0.32, 0.08], '#8f9aa5')
    })
  }
  return kit
}

/** 箱子头顶的小箭头（抓钩圈里能捞的那只）：朝下的金色尖。 */
export function markerKit(): MeshKit {
  const kit = new MeshKit()
  kit.cylinder([0, 0.35, 0], 0.42, 0, 0.7, 6, '#ffd84a', { cap: '#ffe58a' })
  return kit
}

/**
 * 一小丛碎白沫（第三轮）：几片大小不一的小六边形，散在一小块水面上。货轮每航行一小段就在船尾
 * 和船舷边「留」下几丛，**留在世界坐标里不跟着船走**，慢慢散开变小、消失——这才是一条会拖尾
 * 的浪，不是粘在船尾的一块硬板。正反两面都画（不挑朝向）。
 */
export function foamPatchKit(variant: number): MeshKit {
  const kit = new MeshKit()
  const noise = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
    return x - Math.floor(x)
  }
  const tints = [FOAM, '#e4f6f5', '#cdeceb']
  for (let i = 0; i < 5; i++) {
    const cx = (noise(variant * 13 + i * 3 + 1) - 0.5) * 1.9,
      cz = (noise(variant * 17 + i * 5 + 2) - 0.5) * 1.9
    const r = 0.32 + noise(variant * 19 + i * 7 + 3) * 0.42
    const color = tints[(i + variant) % tints.length]!
    const ring = (k: number): V3 => [cx + Math.sin((k * Math.PI) / 3) * r, 0, cz + Math.cos((k * Math.PI) / 3) * r * 1.3]
    const centre: V3 = [cx, 0, cz]
    for (const [a, b, d] of [
      [0, 1, 2],
      [2, 3, 4],
      [4, 5, 6],
    ] as const) {
      kit.quad(centre, ring(a), ring(b), ring(d), color)
      kit.quad(centre, ring(d), ring(b), ring(a), color)
    }
  }
  return kit
}

/**
 * 空投补给箱的降落伞（规划 1.16.0 H4）：原点在箱子中心。橙白相间的半球伞面（8 瓣、3 圈），
 * 四根吊绳从伞边拉到箱顶四个角。不透明、顶点色，和别的东西共用一种材质；
 * 落水后在水面上压扁（摆的时候把 y 缩小）。
 */
export function parachuteKit(): MeshKit {
  const kit = new MeshKit()
  const orange = '#f2762e',
    white = '#fbf5ea',
    rope = '#d8d2c4'
  const rings: readonly (readonly [number, number])[] = [
    [1.75, 2.55],
    [1.42, 3.15],
    [0.78, 3.62],
  ]
  const apex: V3 = [0, 3.8, 0]
  const segments = 8
  const at = (ring: number, i: number): V3 => {
    const [r, y] = rings[ring]!
    const a = (i / segments) * Math.PI * 2
    return [Math.cos(a) * r, y, Math.sin(a) * r]
  }
  for (let i = 0; i < segments; i++) {
    const color = i % 2 ? white : orange
    for (let ring = 0; ring < rings.length - 1; ring++) {
      kit.quad(at(ring, i), at(ring + 1, i), at(ring + 1, i + 1), at(ring, i + 1), color)
      // 伞面里面也要看得见（箱子在下面往上看）。
      kit.quad(at(ring, i + 1), at(ring + 1, i + 1), at(ring + 1, i), at(ring, i), color)
    }
    kit.tri(at(2, i), apex, at(2, i + 1), color)
    kit.tri(at(2, i + 1), apex, at(2, i), color)
  }
  // 吊绳：伞边每隔 2 瓣一根，落到箱顶的四个角（细长的双面四边形）。
  const corners: V3[] = [
    [0.6, 0.75, 1.3],
    [-0.6, 0.75, 1.3],
    [-0.6, 0.75, -1.3],
    [0.6, 0.75, -1.3],
  ]
  corners.forEach((corner, k) => {
    const top = at(0, k * 2 + 1)
    const w = 0.035
    kit.quad([top[0] - w, top[1], top[2]], [corner[0] - w, corner[1], corner[2]], [corner[0] + w, corner[1], corner[2]], [top[0] + w, top[1], top[2]], rope)
    kit.quad([top[0] + w, top[1], top[2]], [corner[0] + w, corner[1], corner[2]], [corner[0] - w, corner[1], corner[2]], [top[0] - w, top[1], top[2]], rope)
  })
  return kit
}

/**
 * 发射回收舱（规划 1.16.0 R3，§4.4 重做）：原点在舱底防热罩的上沿（漂在水上时正好压在水线）。
 *
 * 钝头圆锥返回舱：烧焦的深褐色防热大底（略微凸出水下）→ 防热罩边沿 → 下半截被烧成米灰色 →
 * 一圈橙红色回收标识环 → 白色锥身（两扇深蓝舷窗）→ 深色对接舱口 → 三只橙色扶正气囊、一根
 * 信标桅杆（顶上黄色灯头；闪光由柔光球画）。约 300 个三角面，顶点色。
 */
export const CAPSULE_TOP = 1.42
export const CAPSULE_BEACON: V3 = [0, 1.78, 0]

export function capsuleKit(): MeshKit {
  const k = new MeshKit()
  const sides = 10
  const ring = (y0: number, y1: number, rBottom: number, rTop: number, color: string, options: { cap?: string | null; bottomCap?: boolean } = {}) =>
    k.cylinder([0, (y0 + y1) / 2, 0], rTop, rBottom, y1 - y0, sides, color, { cap: null, ...options })
  // 防热大底（浅浅的碗）和边沿。
  ring(-0.26, 0, 0.55, 0.98, '#5b4033', { bottomCap: true })
  ring(0, 0.08, 0.98, 0.97, '#3b302a')
  // 舱身：烧焦的下半截 → 橙红环 → 白色锥身 → 深色舱口。
  ring(0.08, 0.5, 0.96, 0.82, '#b3a79c')
  ring(0.5, 0.58, 0.82, 0.785, '#e8452c')
  ring(0.58, 1.15, 0.785, 0.5, '#eef1f3')
  ring(1.15, 1.32, 0.5, 0.42, '#3a3e45')
  ring(1.32, CAPSULE_TOP, 0.3, 0.3, '#2d3036', { cap: '#8d949b' })
  // 两扇舷窗：贴着锥面（锥面朝上斜约 26°）。
  for (const a of [0.35, -0.35]) {
    k.group([Math.sin(a) * 0.69, 0.84, Math.cos(a) * 0.69], [0, a, 0], () =>
      k.box([0, 0, 0], [0.2, 0.16, 0.05], '#1b3a52', { rotation: [-0.45, 0, 0], skip: ['back'] }),
    )
  }
  // 三只扶正气囊（橙色小球），围着舱口。
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 3
    k.sphere([Math.sin(a) * 0.36, 1.4, Math.cos(a) * 0.36], [0.17, 0.15, 0.17], '#f28a1e', 3, 6)
  }
  // 信标桅杆和灯头。
  k.box([0, 1.58, 0], [0.04, 0.32, 0.04], '#8d949b', { skip: ['bottom'] })
  k.box([CAPSULE_BEACON[0], CAPSULE_BEACON[1], CAPSULE_BEACON[2]], [0.1, 0.08, 0.1], '#ffcf3a')
  return k
}

/** 回收舱主伞组里伞绳汇合的那一点（回收舱局部坐标）：下降时整组伞绕它摆、开伞时从它张开。 */
export const CAPSULE_RISER: V3 = [0, 2.3, 0]

/**
 * 回收舱的主伞组：**三顶**红白相间的伞（每顶 6 瓣、两圈 + 伞顶），朝外斜着撑开，伞绳汇到一点
 * 再一根吊带接到舱顶。原点同 `capsuleKit`。伞面双面（从下往上也看得见），不透明。
 */
export function capsuleChuteKit(): MeshKit {
  const k = new MeshKit()
  const red = '#e8452c',
    white = '#fbf5ea',
    rope = '#d8d2c4'
  const segments = 6
  const rings: readonly (readonly [number, number])[] = [
    [1.3, 0],
    [1.05, 0.48],
    [0.52, 0.8],
  ]
  const apexY = 0.9
  const local = (ringIndex: number, i: number): V3 => {
    const [r, y] = rings[ringIndex]!
    const a = (i / segments) * Math.PI * 2
    return [Math.cos(a) * r, y, Math.sin(a) * r]
  }
  const riser = new THREE.Vector3(...CAPSULE_RISER)
  const line = (a: THREE.Vector3, b: THREE.Vector3, w = 0.03) => {
    k.quad([a.x - w, a.y, a.z], [b.x - w, b.y, b.z], [b.x + w, b.y, b.z], [a.x + w, a.y, a.z], rope)
    k.quad([a.x + w, a.y, a.z], [b.x + w, b.y, b.z], [b.x - w, b.y, b.z], [a.x - w, a.y, a.z], rope)
  }
  for (let c = 0; c < 3; c++) {
    const yaw = (c / 3) * Math.PI * 2
    const centre = new THREE.Vector3(Math.sin(yaw) * 1.25, 5.3, Math.cos(yaw) * 1.25)
    const matrix = new THREE.Matrix4().compose(
      centre,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.38, yaw, 0, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    )
    k.group([centre.x, centre.y, centre.z], [0, yaw, 0], () =>
      k.group([0, 0, 0], [0.38, 0, 0], () => {
        for (let i = 0; i < segments; i++) {
          const color = (i + c) % 2 ? white : red
          for (let ring = 0; ring < rings.length - 1; ring++) {
            k.quad(local(ring, i), local(ring + 1, i), local(ring + 1, i + 1), local(ring, i + 1), color)
            k.quad(local(ring, i + 1), local(ring + 1, i + 1), local(ring + 1, i), local(ring, i), color)
          }
          k.tri(local(2, i), [0, apexY, 0], local(2, i + 1), color)
          k.tri(local(2, i + 1), [0, apexY, 0], local(2, i), color)
        }
      }),
    )
    // 每顶伞两根伞绳（伞边对面两点）汇到一点。
    for (const i of [0, 3]) {
      const edge = new THREE.Vector3(...local(0, i)).applyMatrix4(matrix)
      line(edge, riser)
    }
  }
  // 汇合点到舱顶的吊带。
  line(riser, new THREE.Vector3(0, CAPSULE_TOP, 0), 0.04)
  return k
}
