import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * 废弃钻井平台（规划 1.15.0，第四轮重做）：一座**现代半潜式**平台，而不是老式四角四柱的架子。
 *
 * - 水下：两条红色的浮筒，上面立柱子——柱子**内收**，不在甲板的四个角上（四根粗柱 + 中间两根细柱）。
 * - 甲板：比柱子圈出来的范围宽得多，两端和背面往外伸出「露台」，还有一层挂在半空的夹层。
 * - 上面三层：生活区（白 / 蓝 / 青 / 橙四层叠起来，带窗）、钻塔（红白格构）、彩色集装箱和罐、
 *   两台黄色吊机、斜伸出去的火炬臂（带火焰）、救生艇。
 * - 一角挑出去一个**直升机停机坪**（深绿圆盘、黄圈、白 H、一圈边灯和防护网、风向袋）。
 *
 * 全部是一张顶点色网格、一次绘制；坐标是平台自己的局部坐标，水面 y = 0，中心在原点。
 * 夜里的灯在 `RIG_LAMPS` 里，由世界交给水下的柔光球批次画，不多一次绘制。
 */

/**
 * 整座平台相对「建模尺寸」的缩放。建模时按 1 做（下面所有数字都是建模尺寸），出口统一乘它：
 * 2026-11-06 用户觉得偏大，按地标比例测算后定 0.8（见规划文档 §21）——甲板上看得见的占地和
 * 沉船差不多（约 320 对 294），塔高 24→19。
 */
export const RIG_SCALE = 0.8

/** 钓点圈半径（钓场框架用）。 */
export const RIG_SPOT_RING = 13.5
/** 浮筒 + 柱子 + 甲板主体的半宽（船不能开进来的范围 = 这个加 `RIG_BOAT_CLEARANCE`）。 */
export const RIG_HALF_X = 9.5 * RIG_SCALE
export const RIG_HALF_Z = 6.5 * RIG_SCALE
export const RIG_BOAT_CLEARANCE = 2.3

/** 建模尺寸下的停机坪（挑出甲板的一个角）。 */
const HELI = { x: 7.5, z: 9.5, radius: 4.3, height: 9.1 } as const
/** 直升机停机坪：圆心、半径、台面高度（已缩放）。船不能开到它底下去。 */
export const RIG_HELIDECK = {
  x: HELI.x * RIG_SCALE,
  z: HELI.z * RIG_SCALE,
  radius: HELI.radius * RIG_SCALE,
  height: HELI.height * RIG_SCALE,
} as const

/** 停机坪台面（涂了黄圈和 H 的那一层）的高度，直升机的起落架停在这上面。 */
export const RIG_HELIPAD_TOP = (HELI.height + 0.15) * RIG_SCALE

/**
 * 火箭发射甲板（规划 1.16.0 R1，第二版）：从背面（-z）露台再往外挑出去的一整块，和停机坪一个做法；
 * 发射座在它中央，服务塔立在一侧。建模尺寸（出口乘 `RIG_SCALE`）。
 */
const LAUNCH = { x: -2.5, z: -14.6, halfX: 5.2, halfZ: 5, mountTop: 8.6 } as const
/** 发射座中心（平台局部坐标，已缩放）、甲板半宽半深、发射座顶面高度。火箭从这里起飞。 */
export const RIG_LAUNCH = {
  x: LAUNCH.x * RIG_SCALE,
  z: LAUNCH.z * RIG_SCALE,
  halfX: LAUNCH.halfX * RIG_SCALE,
  halfZ: LAUNCH.halfZ * RIG_SCALE,
  mountTop: LAUNCH.mountTop * RIG_SCALE,
} as const

/**
 * 水里的柱子（x, z, 半径）：鱼群绕着它们游，不穿过去。四根粗柱内收在甲板角里面，
 * 中间两根细柱。
 */
const COLUMNS: readonly (readonly [number, number, number])[] = [
  [-5.2, -4.4, 1.15],
  [5.2, -4.4, 1.15],
  [-5.2, 4.4, 1.15],
  [5.2, 4.4, 1.15],
  [0, -4.4, 0.7],
  [0, 4.4, 0.7],
]
export const RIG_COLUMNS: readonly (readonly [number, number, number])[] = COLUMNS.map(
  ([x, z, r]) => [x * RIG_SCALE, z * RIG_SCALE, r * RIG_SCALE] as const,
)

export function rigBlocks(site: { x: number; z: number }, x: number, z: number): boolean {
  const dx = x - site.x,
    dz = z - site.z
  if (Math.abs(dx) < RIG_HALF_X + RIG_BOAT_CLEARANCE && Math.abs(dz) < RIG_HALF_Z + RIG_BOAT_CLEARANCE)
    return true
  // 发射甲板挑在背面外面，底下的水面同样不让船开进去。
  if (
    Math.abs(dx - RIG_LAUNCH.x) < RIG_LAUNCH.halfX + RIG_BOAT_CLEARANCE &&
    Math.abs(dz - RIG_LAUNCH.z) < RIG_LAUNCH.halfZ + RIG_BOAT_CLEARANCE
  )
    return true
  // 停机坪挑在甲板外面，底下的水面也不让船开进去（正交俯视，船会被盖住）。
  return (
    Math.hypot(dx - RIG_HELIDECK.x, dz - RIG_HELIDECK.z) < RIG_HELIDECK.radius + RIG_BOAT_CLEARANCE
  )
}

/** 夜里的灯（平台局部坐标）：红色航空障碍灯会闪，火焰会跳，其余常亮。 */
export interface RigLamp {
  x: number
  y: number
  z: number
  color: string
  size: number
  kind: 'steady' | 'blink' | 'flicker'
  /** 闪烁的相位（秒），错开几盏，免得一起亮一起灭。 */
  phase: number
}

const lamp = (
  x: number,
  y: number,
  z: number,
  color: string,
  size: number,
  kind: RigLamp['kind'] = 'steady',
  phase = 0,
): RigLamp => ({ x, y, z, color, size, kind, phase })

const RAW_LAMPS: readonly RigLamp[] = (() => {
  const lamps: RigLamp[] = [
    // 钻塔顶、通信桅杆、两台吊机的臂尖：红色障碍灯，闪。
    lamp(3, 23.3, 0, '#ff392f', 1.0, 'blink'),
    lamp(-6.6, 18.9, -0.3, '#ff392f', 0.75, 'blink', 0.6),
    lamp(-13.6, 14.4, 8.8, '#ff392f', 0.6, 'blink', 1.1),
    lamp(12.4, 13.9, -9.6, '#ff392f', 0.6, 'blink', 1.6),
    // 火炬臂尖的火焰：橙色，跳。
    lamp(-16.6, 18.2, -11.6, '#ff8a2b', 1.5, 'flicker'),
    lamp(-16.6, 17.2, -11.6, '#ffd24a', 0.8, 'flicker', 0.4),
    // 甲板四角的航行灯：左红右绿，另两盏白。
    lamp(-10, 7.9, 6.9, '#ff4a3a', 0.55),
    lamp(10, 7.9, 6.9, '#3df08a', 0.55),
    lamp(-10, 7.9, -6.9, '#ffffff', 0.5),
    lamp(10, 7.9, -6.9, '#ffffff', 0.5),
    // 甲板底下四根粗柱旁的探照灯。
    lamp(-5.2, 6.1, -4.4, '#fff1c8', 0.8),
    lamp(5.2, 6.1, -4.4, '#fff1c8', 0.8),
    lamp(-5.2, 6.1, 4.4, '#fff1c8', 0.8),
    lamp(5.2, 6.1, 4.4, '#fff1c8', 0.8),
    // 钻塔底部的工作灯。
    lamp(1.4, 10.6, 0, '#fff1c8', 0.7),
    lamp(4.6, 10.6, 0, '#fff1c8', 0.7),
    // 生活区的窗户：暖黄。
    lamp(-6.2, 8.9, 3.1, '#ffd98a', 0.45),
    lamp(-4.2, 8.9, 3.1, '#ffd98a', 0.45),
    lamp(-6.4, 10.9, 2.4, '#ffd98a', 0.45),
    lamp(-6.6, 12.9, 1.8, '#ffd98a', 0.45),
    lamp(-6.6, 14.3, 1.2, '#ffd98a', 0.45),
    lamp(-3.4, 8.9, -0.3, '#ffd98a', 0.45),
  ]
  // 发射甲板：服务塔顶的障碍灯闪，发射座四周的泛光灯把火箭照亮，甲板角上航行灯。
  lamps.push(
    lamp(LAUNCH.x + 3.9, 23.0, LAUNCH.z, '#ff392f', 0.9, 'blink', 0.3),
    lamp(LAUNCH.x + 3.4, 9.7, LAUNCH.z + 3.4, '#fff1c8', 0.9),
    lamp(LAUNCH.x - 3.4, 9.7, LAUNCH.z + 3.4, '#fff1c8', 0.9),
    lamp(LAUNCH.x + 3.4, 9.7, LAUNCH.z - 3.4, '#fff1c8', 0.9),
    lamp(LAUNCH.x - 3.4, 9.7, LAUNCH.z - 3.4, '#fff1c8', 0.9),
    lamp(LAUNCH.x - LAUNCH.halfX, 8.4, LAUNCH.z - LAUNCH.halfZ, '#ff4a3a', 0.5),
    lamp(LAUNCH.x + LAUNCH.halfX, 8.4, LAUNCH.z - LAUNCH.halfZ, '#3df08a', 0.5),
  )
  // 停机坪一圈边灯：琥珀色，常亮。
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    lamps.push(
      lamp(
        HELI.x + Math.cos(a) * (HELI.radius - 0.2),
        HELI.height + 0.55,
        HELI.z + Math.sin(a) * (HELI.radius - 0.2),
        '#ffc94a',
        0.4,
      ),
    )
  }
  return lamps
})()
export const RIG_LAMPS: readonly RigLamp[] = RAW_LAMPS.map((one) => ({
  ...one,
  x: one.x * RIG_SCALE,
  y: one.y * RIG_SCALE,
  z: one.z * RIG_SCALE,
  size: one.size * Math.sqrt(RIG_SCALE),
}))

/** One vertex-coloured mesh: floats, columns, decks, towers, helideck, weathering and waterline foam. */
export function rigGeometry(floor: number | ((x: number, z: number) => number)): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  function add(g: THREE.BufferGeometry, color: number) {
    const c = new THREE.Color(color)
    const colors = new Float32Array(g.getAttribute('position').count * 3)
    for (let i = 0; i < colors.length; i += 3) {
      colors[i] = c.r
      colors[i + 1] = c.g
      colors[i + 2] = c.b
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(g)
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    const g = new THREE.BoxGeometry(w, h, d)
    g.translate(x, y, z)
    add(g, color)
  }
  function beam(a: THREE.Vector3, b: THREE.Vector3, width: number, color: number) {
    const delta = b.clone().sub(a)
    const g = new THREE.BoxGeometry(width, delta.length(), width)
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()),
    )
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    add(g, color)
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  /** 竖着的圆柱：y0 到 y1。 */
  function cyl(x: number, z: number, y0: number, y1: number, rTop: number, rBot: number, color: number, seg = 10) {
    const g = new THREE.CylinderGeometry(rTop, rBot, y1 - y0, seg)
    g.translate(x, (y0 + y1) / 2, z)
    add(g, color)
  }
  /** 横着的圆柱（罐、救生艇、管子）：沿 x 或 z。 */
  function hcyl(x: number, y: number, z: number, r: number, len: number, axis: 'x' | 'z', color: number) {
    const g = new THREE.CylinderGeometry(r, r, len, 10)
    if (axis === 'x') g.rotateZ(Math.PI / 2)
    else g.rotateX(Math.PI / 2)
    g.translate(x, y, z)
    add(g, color)
  }
  function cone(x: number, y: number, z: number, r: number, h: number, color: number, seg = 8) {
    const g = new THREE.ConeGeometry(r, h, seg)
    g.translate(x, y + h / 2, z)
    add(g, color)
  }
  function flat(g: THREE.BufferGeometry, x: number, y: number, z: number, color: number) {
    g.rotateX(-Math.PI / 2)
    g.translate(x, y, z)
    add(g, color)
  }

  const white = 0xeef2f4,
    blue = 0x2a6fb5,
    deepBlue = 0x1d4f86,
    teal = 0x1fa39a,
    orange = 0xf08a24,
    yellow = 0xf2c230,
    red = 0xd9473a,
    darkRed = 0xa83428,
    grey = 0x6f7f8c,
    darkGrey = 0x434d56,
    glass = 0x1b3a52,
    green = 0x35574a,
    moss = 0x52766b,
    shell = 0xb4a891
  const DECK = 6.6,
    TOP = 7.12
  // 海床深度按真实（缩放后）坐标取，再换回建模尺寸：柱脚才会正好落在海床上。
  const floorAt = (x: number, z: number) =>
    (typeof floor === 'function' ? floor(x * RIG_SCALE, z * RIG_SCALE) : floor) / RIG_SCALE

  // ———— 水下：两条浮筒，鼻部各有一块斜板，中间有横撑 ————
  for (const z of [-4.4, 4.4]) {
    box(0, -2.4, z, 19, 2, 3.2, red)
    box(0, -1.36, z, 19.1, 0.12, 3.3, yellow)
    for (const x of [-9.8, 9.8]) box(x, -2.5, z, 0.8, 1.5, 2.5, darkRed)
  }
  for (const x of [-6, 6]) box(x, -2.4, 0, 1.4, 1.2, 5.6, darkRed)

  // ———— 柱子：内收；粗柱分段上色（红 / 黄 / 黑 / 白），下面接到海床的脚 ————
  for (const [x, z, r] of COLUMNS) {
    const big = r > 1
    if (big) {
      cyl(x, z, -1.4, 0.4, r, r, red, 10)
      cyl(x, z, 0.4, 1.4, r + 0.03, r + 0.03, yellow, 10)
      cyl(x, z, 1.4, 1.9, r + 0.03, r + 0.03, darkGrey, 10)
      cyl(x, z, 1.9, DECK, r, r, white, 10)
      const bottom = floorAt(x, z) - 0.3
      if (bottom < -3.6) cyl(x, z, bottom, -3.4, 0.85, 1.0, darkGrey, 8)
      // 水线上下零星的贝类。
      for (let i = 0; i < 4; i++) {
        const a = i * 2.4
        box(x + Math.cos(a) * (r + 0.05), -1.0 + (i % 4) * 0.4, z + Math.sin(a) * (r + 0.05), 0.3, 0.2, 0.3, i % 3 ? shell : moss)
      }
    } else {
      cyl(x, z, -1.4, 0.4, r, r, red, 10)
      cyl(x, z, 0.4, DECK, r, r, white, 10)
    }
    const ring = new THREE.RingGeometry(r + 0.08, r + 0.34, 14)
    flat(ring, x, 0.05, z, 0xd8e4d7)
  }

  // ———— 斜撑和横撑（橙 / 白） ————
  for (const z of [-4.4, 4.4]) {
    beam(v(-5.2, -1.2, z), v(0, 5.6, z), 0.24, orange)
    beam(v(5.2, -1.2, z), v(0, 5.6, z), 0.24, orange)
    beam(v(-5.2, 3.4, z), v(5.2, 3.4, z), 0.22, white)
  }
  for (const x of [-5.2, 5.2]) beam(v(x, 3.4, -4.4), v(x, 3.4, 4.4), 0.22, white)

  // ———— 主甲板：比柱子圈宽得多，下面有桁架，边上一圈橙色裙边 ————
  box(0, DECK, 0, 20, 0.9, 13.6, grey)
  box(0, TOP - 0.03, 0, 19.6, 0.1, 13.2, 0x7d8a95)
  for (const z of [-5, 0, 5]) box(0, DECK - 0.7, z, 19.6, 0.5, 0.3, darkGrey)
  for (const z of [-6.85, 6.85]) box(0, DECK + 0.35, z, 20.1, 0.28, 0.12, orange)
  for (const x of [-10.05, 10.05]) box(x, DECK + 0.35, 0, 0.12, 0.28, 13.7, orange)

  // 露台：两端各一块往外伸（青色），背面一块长的（蓝色）；下面有斜撑托着。
  for (const s of [-1, 1]) {
    box(s * 11.3, DECK - 0.05, 0, 2.6, 0.5, 9, teal)
    box(s * 11.3, DECK + 0.25, 0, 2.6, 0.1, 9, 0x8fd6cf)
    beam(v(s * 5.2, 4.6, 3.8), v(s * 12.4, DECK - 0.3, 3.8), 0.2, darkGrey)
    beam(v(s * 5.2, 4.6, -3.8), v(s * 12.4, DECK - 0.3, -3.8), 0.2, darkGrey)
    box(s * 12.55, TOP + 1.0, 0, 0.1, 0.1, 9, yellow)
  }
  box(-1.5, DECK - 0.05, -8.2, 13, 0.5, 2.6, blue)
  box(-1.5, DECK + 0.25, -8.2, 13, 0.1, 2.6, 0x8fb7e0)
  box(-1.2, TOP + 1.0, -9.45, 12.8, 0.1, 0.1, yellow)
  // 半空的夹层（第二层露台）：挂在 +x 端下面，用拉杆吊着。
  box(11.2, 4.5, 0, 2.2, 0.3, 6.4, yellow)
  for (const z of [-3, 3]) beam(v(11.2, 4.5, z), v(11.2, DECK - 0.2, z), 0.1, darkGrey)
  box(12.25, 5.1, 0, 0.08, 0.9, 6.4, white)

  // 甲板边的栏杆（黄色立柱 + 横杆），只围住主甲板两个长边。
  for (const z of [-6.85, 6.85]) box(0, TOP + 1.1, z, 19.4, 0.1, 0.1, yellow)

  // ———— 生活区：四层叠起来，白 / 蓝 / 青 / 橙，带窗，顶上桅杆和雷达 ————
  box(-6.2, 8.52, -0.3, 5.6, 2.8, 6.4, white)
  box(-6.2, 7.95, -0.3, 5.66, 0.45, 6.46, blue)
  box(-6.4, 10.72, -0.3, 4.6, 2.2, 5.2, teal)
  box(-6.6, 12.72, -0.3, 3.6, 1.8, 4.0, orange)
  box(-6.6, 14.14, -0.3, 2.4, 1.0, 2.8, white)
  box(-6.6, 14.7, -0.3, 2.9, 0.18, 3.3, deepBlue)
  // 窗：每层 +z / -z / +x 三面各一条深色窗带，再点几块亮窗。
  const windows: [number, number, number, number, number][] = [
    [-6.2, 8.9, 2.92, 4.6, 0.45],
    [-6.4, 10.9, 2.32, 3.8, 0.45],
    [-6.6, 12.9, 1.72, 2.8, 0.4],
    [-6.6, 14.2, 1.12, 1.8, 0.35],
  ]
  for (const [x, y, z, w, h] of windows) {
    box(x, y, z, w, h, 0.05, glass)
  }
  for (const [x, y, d] of [
    [-3.38, 8.9, 3.1],
    [-4.08, 10.9, 2.6],
    [-4.78, 12.9, 2.0],
  ] as const)
    box(x, y, -0.3, 0.05, 0.4, d, glass)
  // 桅杆、雷达、通风烟囱。
  beam(v(-6.6, 14.7, -0.3), v(-6.6, 18.7, -0.3), 0.12, grey)
  box(-6.6, 17.2, -0.3, 1.6, 0.08, 0.08, grey)
  box(-6.6, 16.2, -0.3, 1.1, 0.08, 0.08, grey)
  cyl(-5.4, -2.2, 15, 15.25, 0.8, 0.8, white, 10)
  cyl(-5.4, -2.2, 14.7, 15.1, 0.12, 0.12, grey, 6)
  for (const z of [-2.8, 2.4]) {
    cyl(-8.4, z, TOP, 11.8, 0.32, 0.38, grey, 8)
    cyl(-8.4, z, 11.8, 12.1, 0.38, 0.38, red, 8)
  }

  // ———— 钻塔：红色四腿、白色横撑和交叉撑，越往上越收；底下是钻台和值班房 ————
  const baseHalf = 1.8,
    topHalf = 0.7,
    bottom = TOP + 0.2,
    topY = 22
  const halfAt = (y: number) => baseHalf + (topHalf - baseHalf) * ((y - bottom) / (topY - bottom))
  const dx = 3
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      beam(
        v(dx + sx * baseHalf, bottom, sz * baseHalf),
        v(dx + sx * topHalf, topY, sz * topHalf),
        0.26,
        red,
      )
  const levels = [bottom, 11.5, 15.8, 19.9, topY]
  for (let i = 0; i < levels.length; i++) {
    const h = halfAt(levels[i]!)
    const y = levels[i]!
    beam(v(dx - h, y, -h), v(dx + h, y, -h), 0.18, white)
    beam(v(dx - h, y, h), v(dx + h, y, h), 0.18, white)
    beam(v(dx - h, y, -h), v(dx - h, y, h), 0.18, white)
    beam(v(dx + h, y, -h), v(dx + h, y, h), 0.18, white)
    if (i === levels.length - 1) break
    const y2 = levels[i + 1]!
    const h2 = halfAt(y2)
    // 四个面的交叉撑（一面一根，交替方向）。
    beam(v(dx - h, y, -h), v(dx + h2, y2, -h2), 0.12, i % 2 ? white : orange)
    beam(v(dx + h, y, h), v(dx - h2, y2, h2), 0.12, i % 2 ? white : orange)
    beam(v(dx - h, y, h), v(dx - h2, y2, -h2), 0.12, i % 2 ? orange : white)
    beam(v(dx + h, y, -h), v(dx + h2, y2, h2), 0.12, i % 2 ? orange : white)
  }
  box(dx, topY + 0.6, 0, 1.9, 0.9, 1.9, orange)
  box(dx, topY + 1.35, 0, 0.9, 0.6, 0.9, darkGrey)
  beam(v(dx, topY + 1.6, 0), v(dx, topY + 2.4, 0), 0.1, grey)
  box(dx, 9.05, 0, 4.6, 0.3, 4.6, grey)
  box(dx + 3.1, 8.55, -0.4, 2.2, 2.0, 2.8, orange)
  box(dx + 3.1, 9.65, -0.4, 2.4, 0.2, 3.0, darkRed)
  box(dx + 3.1, 8.65, 1.02, 1.6, 0.5, 0.05, glass)

  // ———— 甲板上的东西：彩色集装箱堆、横着的罐、管架 ————
  const boxColors = [orange, blue, yellow, red, teal, white]
  let ci = 0
  for (let i = 0; i < 3; i++)
    for (let layer = 0; layer < 2; layer++) {
      if (layer === 1 && i === 1) continue
      box(5.2 + i * 2.7, TOP + 0.7 + layer * 1.42, -4.6, 2.5, 1.35, 1.25, boxColors[ci++ % boxColors.length]!)
    }
  for (let i = 0; i < 3; i++) {
    hcyl(5.2 + i * 1.9, 8.1, 4.6, 0.85, 3.6, 'z', i === 1 ? orange : white)
    box(5.2 + i * 1.9, TOP + 0.1, 4.6, 1.5, 0.2, 3.2, darkGrey)
  }
  hcyl(-1.6, 7.9, 3.0, 0.22, 6, 'x', grey)
  hcyl(-1.6, 7.9, 4.1, 0.22, 6, 'x', yellow)

  // ———— 两台吊机：黄色，一台 +x -z 角，一台 -x +z 角，吊臂伸出去 ————
  const crane = (x: number, z: number, tx: number, ty: number, tz: number) => {
    cyl(x, z, TOP, TOP + 2.4, 0.65, 0.75, yellow, 10)
    box(x, TOP + 3.1, z, 1.7, 1.4, 1.7, yellow)
    box(x, TOP + 3.3, z + 0.9, 1.0, 0.7, 0.05, glass)
    beam(v(x, TOP + 3.2, z), v(tx, ty, tz), 0.4, yellow)
    beam(v(x, TOP + 3.9, z), v(tx, ty + 0.15, tz), 0.12, white)
    beam(v(tx, ty, tz), v(tx, ty - 3.2, tz), 0.06, darkGrey)
    box(tx, ty - 3.35, tz, 0.3, 0.3, 0.3, red)
  }
  crane(8.2, -5.7, 12.4, 13.7, -9.6)
  crane(-8.4, 5.4, -13.6, 14.2, 8.8)

  // ———— 火炬臂：从 -x -z 角斜伸出去，尖上一团火焰 ————
  beam(v(-9.6, 7.4, -5.8), v(-16.6, 17.2, -11.6), 0.5, grey)
  beam(v(-9.2, 7.4, -3.8), v(-15.8, 16.4, -11.2), 0.18, orange)
  beam(v(-6.0, 7.4, -6.2), v(-16.0, 16.6, -11.4), 0.18, orange)
  cone(-16.6, 17.2, -11.6, 0.9, 2.6, 0xff8a2b, 8)
  cone(-16.6, 17.2, -11.6, 0.5, 1.7, 0xffd24a, 6)

  // ———— 救生艇：两只橙色的，挂在 +x 端的甲板边上 ————
  for (const z of [-1.4, 0.8]) {
    hcyl(9.0, TOP + 1.0, z, 0.6, 3.0, 'x', orange)
    box(9.0, TOP + 0.35, z, 3.1, 0.15, 0.7, darkGrey)
  }

  // ———— 直升机停机坪：挑在 +x +z 角外面，下面桁架托着 ————
  const { x: hx, z: hz, radius: hr, height: hy } = HELI
  for (const [fx, fz] of [
    [4.5, 6.4],
    [8.0, 6.4],
    [9.6, 4.6],
  ] as const)
    beam(v(fx, DECK, fz), v(hx + (fx - hx) * 0.45, hy - 0.15, hz + (fz - hz) * 0.45), 0.24, darkGrey)
  beam(v(hx - 1.5, hy - 0.15, hz), v(hx + 1.5, hy - 0.15, hz), 0.22, darkGrey)
  beam(v(hx, hy - 0.15, hz - 1.5), v(hx, hy - 0.15, hz + 1.5), 0.22, darkGrey)
  cyl(hx, hz, hy - 0.2, hy + 0.1, hr, hr, green, 20)
  flat(new THREE.RingGeometry(hr - 0.7, hr - 0.5, 20), hx, hy + 0.13, hz, yellow)
  flat(new THREE.RingGeometry(hr + 0.1, hr + 0.55, 20), hx, hy - 0.05, hz, orange)
  for (const s of [-1, 1]) box(hx + s * 0.55, hy + 0.13, hz, 0.28, 0.03, 1.6, white)
  box(hx, hy + 0.13, hz, 0.9, 0.03, 0.28, white)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    box(hx + Math.cos(a) * (hr - 0.2), hy + 0.22, hz + Math.sin(a) * (hr - 0.2), 0.2, 0.16, 0.2, 0xffc94a)
  }
  // 风向袋：一根杆，一个橙白相间的袋。
  beam(v(hx + 2.7, hy + 0.1, hz - 2.2), v(hx + 2.7, hy + 2.0, hz - 2.2), 0.08, grey)
  const sock = new THREE.ConeGeometry(0.28, 1.2, 6)
  sock.rotateZ(Math.PI / 2)
  sock.translate(hx + 3.2, hy + 1.9, hz - 2.2)
  add(sock, orange)
  box(hx + 2.7, hy + 1.9, hz - 2.2, 0.22, 0.22, 0.22, white)

  // ———— 火箭发射甲板：从背面露台再往外挑出去，下面桁架托着；中央发射座，一侧服务塔 ————
  {
    const { x: lx, z: lz, halfX: lhx, halfZ: lhz, mountTop } = LAUNCH
    box(lx, DECK, lz, lhx * 2, 0.9, lhz * 2, grey)
    box(lx, TOP - 0.03, lz, lhx * 2 - 0.4, 0.1, lhz * 2 - 0.4, 0x7d8a95)
    for (const s of [-1, 1]) {
      box(lx + s * lhx, DECK + 0.35, lz, 0.12, 0.28, lhz * 2 + 0.1, orange)
      beam(v(lx + s * (lhx - 1.2), 3.4, -4.4), v(lx + s * (lhx - 0.5), DECK - 0.4, lz - lhz + 0.8), 0.24, darkGrey)
    }
    box(lx, DECK + 0.35, lz - lhz, lhx * 2 + 0.1, 0.28, 0.12, orange)
    for (const z of [lz - 3.2, lz + 0.4]) box(lx, DECK - 0.7, z, lhx * 2 - 0.2, 0.5, 0.3, darkGrey)
    beam(v(lx - lhx + 0.5, DECK - 0.4, lz + lhz - 0.6), v(lx + lhx - 0.5, DECK - 0.4, lz - lhz + 0.6), 0.2, darkGrey)
    // 发射座：圆台 + 黄色警示环 + 导流槽。
    cyl(lx, lz, TOP, mountTop, 2.6, 3.0, grey, 16)
    cyl(lx, lz, mountTop - 0.05, mountTop, 2.7, 2.7, 0x555f69, 16)
    flat(new THREE.RingGeometry(2.7, 3.2, 20), lx, mountTop + 0.02, lz, yellow)
    box(lx, TOP + 0.04, lz - 1.5, 1.2, 0.08, lhz * 2 - 3, darkGrey)
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5])
      box(lx + Math.cos(a) * 2.2, mountTop + 0.5, lz + Math.sin(a) * 2.2, 0.3, 1.0, 0.3, red)
    // 服务塔：格构，顶上一根旋转臂伸向火箭。
    const tx = lx + 3.9
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) beam(v(tx + sx * 1.0, TOP, lz + sz * 1.0), v(tx + sx * 0.7, 22, lz + sz * 0.7), 0.26, red)
    for (const y of [TOP + 0.4, 11.5, 15.8, 20]) {
      const h = 1.0 - ((y - TOP) / 15) * 0.3
      beam(v(tx - h, y, lz - h), v(tx + h, y, lz - h), 0.18, white)
      beam(v(tx - h, y, lz + h), v(tx + h, y, lz + h), 0.18, white)
      beam(v(tx - h, y, lz - h), v(tx - h, y, lz + h), 0.18, white)
      beam(v(tx + h, y, lz - h), v(tx + h, y, lz + h), 0.18, white)
    }
    for (const y of [TOP + 0.4, 11.5, 15.8]) {
      beam(v(tx - 0.9, y, lz - 0.9), v(tx + 0.7, y + 4.2, lz - 0.7), 0.12, orange)
      beam(v(tx + 0.9, y, lz + 0.9), v(tx - 0.7, y + 4.2, lz + 0.7), 0.12, orange)
    }
    box(tx, 22.4, lz, 1.7, 0.8, 1.7, orange)
    beam(v(tx - 0.9, 17.5, lz), v(lx + 1.1, 17.5, lz), 0.3, yellow)
    beam(v(tx - 0.9, 12.5, lz), v(lx + 1.1, 12.5, lz), 0.3, yellow)
    // 另一侧：燃料罐、小控制间和两只集装箱。
    for (let i = 0; i < 2; i++) hcyl(lx - 3.4, TOP + 0.85 + i * 0.1, lz + 2.2 + i * 1.8, 0.8, 3, 'x', i ? orange : white)
    box(lx - 3.2, TOP + 1.2, lz - 2.6, 2.6, 2.2, 2.4, white)
    box(lx - 3.2, TOP + 0.55, lz - 2.6, 2.66, 0.35, 2.46, blue)
    box(lx - 3.2, TOP + 1.6, lz - 1.37, 1.8, 0.4, 0.05, glass)
    box(lx + 1.8, TOP + 0.7, lz + 3.6, 2.4, 1.3, 1.2, orange)
    box(lx + 4.2, TOP + 0.7, lz + 3.6, 2.4, 1.3, 1.2, teal)
  }

  // 水线一圈白沫（浮筒四周）。
  for (const z of [-4.4, 4.4]) flat(new THREE.RingGeometry(1.7, 1.85, 16), 0, 0.04, z, 0xe8f3f0)

  const merged = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  if (!merged) throw new Error('rig geometry merge failed')
  merged.scale(RIG_SCALE, RIG_SCALE, RIG_SCALE)
  return merged
}
