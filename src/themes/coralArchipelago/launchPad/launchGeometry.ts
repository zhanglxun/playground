import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MeshKit } from '../blindBox/meshKit'
import { LAUNCH_SCALE } from './launchSite'

/**
 * 海上发射台（钻井平台二号，规划 1.16.0 R1）：沿用钻井平台的做法（两条红浮筒 + 内收立柱 + 宽甲板），
 * 甲板中央是发射座和导流槽，一侧立着格构服务塔，另一侧是控制室、燃料罐和彩色集装箱，角上有吊机。
 * 火箭**不在这张静态网格里**（它要升空），单独一份 `rocketKit`，由货轮那张共用网格每帧摆放。
 * 一张顶点色网格、一次绘制；建模按 1 做，出口乘 `LAUNCH_SCALE`。
 */

/** 发射座顶面的高度（建模尺寸）：火箭底部放在这上面。 */
export const MOUNT_TOP = 8.6

const white = 0xeef2f4,
  blue = 0x2a6fb5,
  teal = 0x1fa39a,
  orange = 0xf08a24,
  yellow = 0xf2c230,
  red = 0xd9473a,
  darkRed = 0xa83428,
  grey = 0x6f7f8c,
  darkGrey = 0x434d56,
  glass = 0x1b3a52

export function launchPadGeometry(floor: number | ((x: number, z: number) => number)): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = (g: THREE.BufferGeometry, color: number) => {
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
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number) => {
    const g = new THREE.BoxGeometry(w, h, d)
    g.translate(x, y, z)
    add(g, color)
  }
  const beam = (a: THREE.Vector3, b: THREE.Vector3, width: number, color: number) => {
    const delta = b.clone().sub(a)
    const g = new THREE.BoxGeometry(width, delta.length(), width)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()))
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    add(g, color)
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const cyl = (x: number, z: number, y0: number, y1: number, rTop: number, rBot: number, color: number, seg = 10) => {
    const g = new THREE.CylinderGeometry(rTop, rBot, y1 - y0, seg)
    g.translate(x, (y0 + y1) / 2, z)
    add(g, color)
  }
  const hcyl = (x: number, y: number, z: number, r: number, len: number, color: number) => {
    const g = new THREE.CylinderGeometry(r, r, len, 10)
    g.rotateX(Math.PI / 2)
    g.translate(x, y, z)
    add(g, color)
  }
  const floorAt = (x: number, z: number) =>
    (typeof floor === 'function' ? floor(x * LAUNCH_SCALE, z * LAUNCH_SCALE) : floor) / LAUNCH_SCALE
  const DECK = 6.6,
    TOP = 7.12

  // 水下：两条浮筒 + 内收的四根粗柱 + 中间两根细柱，柱脚落到海床。
  for (const z of [-4.2, 4.2]) {
    box(0, -2.4, z, 17, 2, 3, red)
    box(0, -1.36, z, 17.1, 0.12, 3.1, yellow)
    for (const x of [-8.7, 8.7]) box(x, -2.5, z, 0.8, 1.5, 2.3, darkRed)
  }
  for (const [x, z, r] of [
    [-4.6, -4.2, 1.1],
    [4.6, -4.2, 1.1],
    [-4.6, 4.2, 1.1],
    [4.6, 4.2, 1.1],
    [0, -4.2, 0.65],
    [0, 4.2, 0.65],
  ] as const) {
    if (r > 1) {
      cyl(x, z, -1.4, 0.4, r, r, red)
      cyl(x, z, 0.4, 1.4, r + 0.03, r + 0.03, yellow)
      cyl(x, z, 1.4, 1.9, r + 0.03, r + 0.03, darkGrey)
      cyl(x, z, 1.9, DECK, r, r, white)
      const bottom = floorAt(x, z) - 0.3
      if (bottom < -3.6) cyl(x, z, bottom, -3.4, 0.85, 1.0, darkGrey, 8)
    } else {
      cyl(x, z, -1.4, 0.4, r, r, red)
      cyl(x, z, 0.4, DECK, r, r, white)
    }
    const ring = new THREE.RingGeometry(r + 0.08, r + 0.34, 14)
    ring.rotateX(-Math.PI / 2)
    ring.translate(x, 0.05, z)
    add(ring, 0xd8e4d7)
  }
  for (const z of [-4.2, 4.2]) {
    beam(v(-4.6, -1.2, z), v(0, 5.6, z), 0.24, orange)
    beam(v(4.6, -1.2, z), v(0, 5.6, z), 0.24, orange)
    beam(v(-4.6, 3.4, z), v(4.6, 3.4, z), 0.22, white)
  }

  // 甲板和边上的露台。
  box(0, DECK, 0, 18, 0.9, 13, grey)
  box(0, TOP - 0.03, 0, 17.6, 0.1, 12.6, 0x7d8a95)
  for (const z of [-6.55, 6.55]) box(0, DECK + 0.35, z, 18.1, 0.28, 0.12, orange)
  for (const x of [-9.05, 9.05]) box(x, DECK + 0.35, 0, 0.12, 0.28, 13.1, orange)
  for (const s of [-1, 1]) {
    box(s * 10.3, DECK - 0.05, 0, 2.6, 0.5, 8, teal)
    beam(v(s * 4.6, 4.6, 3.4), v(s * 11.4, DECK - 0.3, 3.4), 0.2, darkGrey)
    beam(v(s * 4.6, 4.6, -3.4), v(s * 11.4, DECK - 0.3, -3.4), 0.2, darkGrey)
  }

  // 发射座：甲板中央一座圆台，下面是导流槽（深色凹槽），四周黄黑警示环；火箭站在上面。
  cyl(0, 0, TOP, MOUNT_TOP, 2.6, 3.0, grey, 16)
  cyl(0, 0, MOUNT_TOP - 0.05, MOUNT_TOP, 2.7, 2.7, 0x555f69, 16)
  const warn = new THREE.RingGeometry(2.7, 3.2, 20)
  warn.rotateX(-Math.PI / 2)
  warn.translate(0, MOUNT_TOP + 0.02, 0)
  add(warn, yellow)
  box(0, TOP + 0.04, 0, 1.2, 0.08, 14, darkGrey)
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5])
    box(Math.cos(a) * 2.2, MOUNT_TOP + 0.5, Math.sin(a) * 2.2, 0.3, 1.0, 0.3, red)

  // 服务塔：格构塔，立在发射座一侧，顶上有一根旋转臂伸向火箭。
  const tx = 5.4
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) beam(v(tx + sx * 1.1, TOP, sz * 1.1), v(tx + sx * 0.8, 22, sz * 0.8), 0.26, red)
  for (const y of [TOP + 0.4, 11.5, 15.8, 20]) {
    const h = 1.1 - ((y - TOP) / 15) * 0.3
    beam(v(tx - h, y, -h), v(tx + h, y, -h), 0.18, white)
    beam(v(tx - h, y, h), v(tx + h, y, h), 0.18, white)
    beam(v(tx - h, y, -h), v(tx - h, y, h), 0.18, white)
    beam(v(tx + h, y, -h), v(tx + h, y, h), 0.18, white)
  }
  for (const y of [TOP + 0.4, 11.5, 15.8]) {
    beam(v(tx - 1, y, -1), v(tx + 0.8, y + 4.2, -0.8), 0.12, orange)
    beam(v(tx + 1, y, 1), v(tx - 0.8, y + 4.2, 0.8), 0.12, orange)
  }
  box(tx, 22.4, 0, 1.8, 0.8, 1.8, orange)
  beam(v(tx - 1, 17.5, 0), v(1.1, 17.5, 0), 0.3, yellow)
  beam(v(tx - 1, 12.5, 0), v(1.1, 12.5, 0), 0.3, yellow)

  // 另一侧：控制室（三层，白 / 蓝 / 橙，带窗）、燃料罐、彩色集装箱、吊机。
  box(-6, 8.5, -3, 4.6, 2.8, 4, white)
  box(-6, 7.95, -3, 4.66, 0.4, 4.06, blue)
  box(-6.2, 10.6, -3, 3.8, 1.8, 3.2, teal)
  box(-6.4, 12.1, -3, 2.6, 1.2, 2.2, orange)
  for (const [x, y, w] of [
    [-6, 8.9, 3.6],
    [-6.2, 10.7, 3],
  ] as const) box(x, y, -0.97, w, 0.45, 0.05, glass)
  box(-6.4, 12.1, -1.87, 2, 0.4, 0.05, glass)
  cyl(-6.4, -3, 12.7, 15.4, 0.1, 0.1, 0x8d949b, 6)
  box(-6.4, 14.4, -3, 1.2, 0.08, 0.08, 0x8d949b)
  for (let i = 0; i < 2; i++) hcyl(-7.2 + i * 2.2, 8.2, 3.6, 0.85, 3.4, i ? orange : white)
  const boxColors = [orange, blue, yellow, red, teal, white]
  for (let i = 0; i < 3; i++) box(-1.5 + i * 2.6, TOP + 0.7, 5.1, 2.5, 1.35, 1.25, boxColors[(i + 1) % boxColors.length]!)
  box(1.2, TOP + 2.1, 5.1, 2.5, 1.35, 1.25, boxColors[4]!)
  const crane = (x: number, z: number, tx2: number, ty: number, tz: number) => {
    cyl(x, z, TOP, TOP + 2.2, 0.6, 0.7, yellow)
    box(x, TOP + 2.9, z, 1.5, 1.3, 1.5, yellow)
    beam(v(x, TOP + 3, z), v(tx2, ty, tz), 0.36, yellow)
    beam(v(tx2, ty, tz), v(tx2, ty - 3, tz), 0.06, darkGrey)
  }
  crane(7.8, 5.2, 12.6, 12.5, 9)
  crane(-8.2, 5.2, -13, 12.5, 8.6)

  // 灯杆和避雷针：四角各一根。
  for (const [x, z] of [
    [-8.6, -6.2],
    [8.6, -6.2],
    [-8.6, 6.2],
    [8.6, 6.2],
  ] as const) {
    beam(v(x, TOP, z), v(x, TOP + 3.4, z), 0.12, grey)
    box(x, TOP + 3.5, z, 0.4, 0.2, 0.4, white)
  }

  const merged = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  if (!merged) throw new Error('launch pad geometry merge failed')
  merged.scale(LAUNCH_SCALE, LAUNCH_SCALE, LAUNCH_SCALE)
  return merged
}

/** 夜里的灯（发射台局部坐标，已缩放）。 */
export interface LaunchLamp {
  x: number
  y: number
  z: number
  color: string
  size: number
  kind: 'steady' | 'blink'
  phase: number
}
const lamp = (x: number, y: number, z: number, color: string, size: number, kind: LaunchLamp['kind'] = 'steady', phase = 0): LaunchLamp => ({
  x: x * LAUNCH_SCALE,
  y: y * LAUNCH_SCALE,
  z: z * LAUNCH_SCALE,
  color,
  size: size * Math.sqrt(LAUNCH_SCALE),
  kind,
  phase,
})
export const LAUNCH_LAMPS: readonly LaunchLamp[] = [
  lamp(5.4, 22.9, 0, '#ff392f', 0.95, 'blink'),
  lamp(12.6, 12.9, 9, '#ff392f', 0.6, 'blink', 1.1),
  lamp(-13, 12.9, 8.6, '#ff392f', 0.6, 'blink', 1.6),
  lamp(-8.6, 10.9, -6.2, '#ff4a3a', 0.55),
  lamp(8.6, 10.9, -6.2, '#3df08a', 0.55),
  lamp(-8.6, 10.9, 6.2, '#ffffff', 0.5),
  lamp(8.6, 10.9, 6.2, '#ffffff', 0.5),
  // 发射座四周的泛光灯：夜里把火箭照亮。
  lamp(3.4, 9.6, 3.4, '#fff1c8', 0.9),
  lamp(-3.4, 9.6, 3.4, '#fff1c8', 0.9),
  lamp(3.4, 9.6, -3.4, '#fff1c8', 0.9),
  lamp(-3.4, 9.6, -3.4, '#fff1c8', 0.9),
  // 控制室的窗光。
  lamp(-6, 8.9, -0.9, '#ffd98a', 0.45),
  lamp(-4.4, 8.9, -0.9, '#ffd98a', 0.45),
  lamp(-6.2, 10.7, -1.3, '#ffd98a', 0.45),
]

/**
 * 火箭的尺寸（建模尺寸，摆进世界时乘 `LAUNCH_SCALE`）：总高、箭体半径。
 * 2026-11-08 用户反馈火箭偏大：15 → 11.5，半径按比例 0.95 → 0.72（长细比约 16，接近真实两级箭）。
 */
export const ROCKET_HEIGHT = 11.5
export const ROCKET_RADIUS = 0.72

/**
 * 两级火箭（通用造型，不照搬任何真实公司的箭）：原点在发动机喷口底部中心，朝 +y。
 *
 * 自下而上：7 个发动机喷管（中间 1 + 外圈 6）→ 深色防热底座 → 一级箭体（下沿一圈烟熏灰、蓝红两道
 * 涂装环、侧面一条竖向蓝色标识带、一根灰色整流管道、四条收拢的着陆腿）→ 黑色级间段（四片栅格舵）→
 * 二级 → 外扩的整流罩（橙色分离线 + 四段收尖的卵形头锥）。
 *
 * 颜色分段都是**首尾相接**的独立柱段，不在箭体外面再套一层「环」：正交相机下两层几乎共面的面会闪。
 * 顶点色、不带索引，并进货轮那张共用网格逐帧摆放（不多绘制、不多材质）。
 */
export function rocketKit(): MeshKit {
  const k = new MeshKit()
  const white = '#f2f4f6',
    soot = '#b6bac0',
    blue = '#1d4f86',
    red = '#d9473a',
    black = '#25282d',
    metal = '#3a3e45',
    grey = '#9aa1a9',
    orange = '#f08a24'
  const r = ROCKET_RADIUS
  const sides = 12
  /** 一段箭体：从 y0 到 y1，上下半径可以不同（锥台），不封顶（上下都接着别的段）。 */
  const segment = (y0: number, y1: number, rBottom: number, rTop: number, color: string, bottomCap = false) =>
    k.cylinder([0, (y0 + y1) / 2, 0], rTop, rBottom, y1 - y0, sides, color, { cap: null, bottomCap })

  // 发动机：中间 1 个 + 外圈 6 个喷管（上细下粗）。
  k.cylinder([0, 0.2, 0], 0.1, 0.17, 0.4, 6, metal, { cap: null })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    k.cylinder([Math.cos(a) * 0.42, 0.2, Math.sin(a) * 0.42], 0.1, 0.16, 0.4, 6, metal, { cap: null })
  }
  // 防热底座（底面封上：从下往上看得见）。
  segment(0.38, 0.62, 0.66, r, black, true)
  // 一级：下沿烟熏、白、蓝环、红细环、白（一直到级间段）。
  segment(0.62, 1.3, r, r, soot)
  segment(1.3, 1.9, r, r, white)
  segment(1.9, 2.15, r, r, blue)
  segment(2.15, 2.27, r, r, red)
  segment(2.27, 7.2, r, r, white)
  // 侧面竖向的蓝色标识带、背面的整流管道（都凸出箭体一点点，不贴面）。
  k.box([0, 4.6, r + 0.005], [0.18, 3.0, 0.05], blue, { skip: ['back'] })
  k.box([-r - 0.02, 4.0, 0], [0.08, 6.2, 0.14], grey, { skip: ['right'] })
  // 四条收拢的着陆腿（贴着一级下段，深色碳纤维），腿根一个浅灰铰链。
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    k.group([Math.sin(a) * (r + 0.05), 0, Math.cos(a) * (r + 0.05)], [0, a, 0], () => {
      k.box([0, 1.55, 0], [0.24, 2.1, 0.08], black, { skip: ['back'] })
      k.box([0, 0.55, 0.02], [0.3, 0.12, 0.1], grey, { skip: ['back'] })
    })
  }
  // 级间段（黑）和四片栅格舵（横着伸出来的格子板）。
  segment(7.2, 8.0, r, r, black)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    k.group([Math.sin(a) * (r + 0.2), 7.78, Math.cos(a) * (r + 0.2)], [0, a, 0], () => {
      k.box([0, 0, 0], [0.42, 0.05, 0.4], metal)
      k.box([0, 0.045, 0], [0.04, 0.04, 0.4], grey, { skip: ['bottom'] })
    })
  }
  // 二级、整流罩（往外扩一点再收成卵形头锥），分离线一圈橙色。
  segment(8.0, 9.1, r, r, white)
  segment(9.1, 9.3, r, 0.8, white)
  segment(9.3, 9.36, 0.8, 0.8, orange)
  segment(9.36, 10.0, 0.8, 0.8, white)
  segment(10.0, 10.6, 0.8, 0.7, white)
  segment(10.6, 11.05, 0.7, 0.47, white)
  segment(11.05, 11.35, 0.47, 0.2, white)
  segment(11.35, ROCKET_HEIGHT, 0.2, 0, white)
  return k
}
