import * as THREE from 'three'

import { smoothstep, wobble } from '../shared/proceduralMath'
import { createRandom } from './tidalCreeks'
import { Kit, createTideUniforms, tideMarkedMaterial, type TideUniforms } from './tidalKit'
import type { TideState } from './tidalTide'
import {
  GROUND_Y,
  HIGH_TIDE,
  ISLET,
  LIGHTHOUSE,
  creekCarve,
  inTramCorridor,
  dikeZ,
  flatLength,
  marshEnd,
  shoreAt,
  tidalHeight,
  zoneWeights,
} from './tidalTerrain'

/**
 * 潮汐滩涂的布景（T3）：竹桩阵、高脚木栈道与观潮亭、礁石小岛（灯塔、水尺、礁石）、
 * 盐沼植被（碱蓬簇、芦苇）。
 *
 * 色板见设计稿 §4.2：木头是风化的银灰，高潮线以下一截深色水渍；亭子和灯塔的红顶是
 * 全场 10% 点缀色的一部分，呼应盐沼的绯红。
 */

const WOOD = 0x8c8478
const WOOD_DARK = 0x6f675c
const ROOF_RED = 0x9b4a36
const PAINT_WHITE = 0xe9e4d8
const ROCK = 0x7d756c

/** 栈道的中线（世界 x, z）：从海堤顶出发，弯两下穿过盐沼，伸到上段泥滩的观潮亭。 */
export const BOARDWALK_PATH: readonly (readonly [number, number])[] = (() => {
  const x0 = 22
  const crest = dikeZ(x0)
  return [
    [22, crest + 0.4],
    [25, crest + 13],
    [19.5, crest + 27],
    [23.5, crest + 39],
    [24, crest + 47],
  ]
})()
export const PAVILION = (() => {
  const [x, z] = BOARDWALK_PATH[BOARDWALK_PATH.length - 1]!
  return { x, z: z + 4.5, width: 9, depth: 7 }
})()
/** 栈道面板高度：离开海堤以后保持在高潮位以上 1.1。 */
const DECK_Y = HIGH_TIDE + 1.15

/** 离栈道中线多远（用来让竹桩、芦苇让开栈道）。 */
export function distanceToBoardwalk(x: number, z: number): number {
  let best = Infinity
  for (let i = 0; i < BOARDWALK_PATH.length - 1; i++) {
    const [ax, az] = BOARDWALK_PATH[i]!
    const [bx, bz] = BOARDWALK_PATH[i + 1]!
    const vx = bx - ax,
      vz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)))
    best = Math.min(best, Math.hypot(x - (ax + vx * t), z - (az + vz * t)))
  }
  const dx = Math.max(0, Math.abs(x - PAVILION.x) - PAVILION.width / 2)
  const dz = Math.max(0, Math.abs(z - PAVILION.z) - PAVILION.depth / 2)
  return Math.min(best, Math.hypot(dx, dz))
}

export function deckHeightAt(x: number, z: number): number {
  // 海堤上一段斜坡从堤顶落到栈道高度。
  const s = shoreAt(x, z)
  return GROUND_Y + (DECK_Y - GROUND_Y) * smoothstep(s, 0.5, 7)
}

function buildBoardwalk(
  kit: Kit,
  wood: THREE.Material,
  roof: THREE.Material,
  random: () => number,
) {
  const halfWidth = 0.95
  const v = new THREE.Vector3()
  for (let i = 0; i < BOARDWALK_PATH.length - 1; i++) {
    const [ax, az] = BOARDWALK_PATH[i]!
    const [bx, bz] = BOARDWALK_PATH[i + 1]!
    const length = Math.hypot(bx - ax, bz - az)
    const yaw = Math.atan2(bx - ax, bz - az)
    const sideX = Math.cos(yaw),
      sideZ = -Math.sin(yaw)
    // 面板：横铺的木板，每块深浅、长短略有不同（Kit 的顶点色抖动）。
    const planks = Math.floor(length / 0.32)
    for (let k = 0; k < planks; k++) {
      const t = (k + 0.5) / planks
      const x = ax + (bx - ax) * t,
        z = az + (bz - az) * t
      const y = deckHeightAt(x, z)
      const tilt = (random() - 0.5) * 0.04
      kit.box(
        wood,
        [x + sideX * tilt, y, z + sideZ * tilt],
        [halfWidth * 2 + (random() - 0.5) * 0.12, 0.07, 0.28],
        yaw,
        WOOD,
        0.12,
      )
    }
    // 桩：每 2.2 一对，从泥里插上来（桩脚埋 0.4）；纵梁、栏杆。
    const posts = Math.max(1, Math.round(length / 2.2))
    for (let k = 0; k <= posts; k++) {
      if (i > 0 && k === 0) continue
      const t = k / posts
      const x = ax + (bx - ax) * t,
        z = az + (bz - az) * t
      const deck = deckHeightAt(x, z)
      for (const side of [-1, 1]) {
        const px = x + sideX * side * halfWidth,
          pz = z + sideZ * side * halfWidth
        const ground = tidalHeight(px, pz)
        if (deck - ground > 0.15)
          kit.rod(
            wood,
            v.set(px, ground - 0.4, pz),
            new THREE.Vector3(px, deck - 0.04, pz),
            0.11,
            WOOD_DARK,
            6,
            0.1,
          )
        // 栏杆柱。
        kit.rod(
          wood,
          new THREE.Vector3(px, deck, pz),
          new THREE.Vector3(px, deck + 0.95, pz),
          0.06,
          WOOD,
          5,
        )
      }
    }
    for (const side of [-1, 1]) {
      const offX = sideX * side * halfWidth,
        offZ = sideZ * side * halfWidth
      const a = new THREE.Vector3(ax + offX, deckHeightAt(ax, az), az + offZ)
      const b = new THREE.Vector3(bx + offX, deckHeightAt(bx, bz), bz + offZ)
      // 纵梁（面板下）与扶手。
      kit.rod(wood, a.clone().setY(a.y - 0.1), b.clone().setY(b.y - 0.1), 0.07, WOOD_DARK, 4)
      kit.rod(wood, a.clone().setY(a.y + 0.95), b.clone().setY(b.y + 0.95), 0.05, WOOD, 4)
      kit.rod(wood, a.clone().setY(a.y + 0.5), b.clone().setY(b.y + 0.5), 0.035, WOOD, 4)
    }
  }
  // 观潮平台 + 亭子。
  const { x: cx, z: cz, width, depth } = PAVILION
  for (let k = 0; k < Math.floor(depth / 0.32); k++) {
    const z = cz - depth / 2 + (k + 0.5) * 0.32
    kit.box(
      wood,
      [cx + (random() - 0.5) * 0.05, DECK_Y, z],
      [width + (random() - 0.5) * 0.1, 0.07, 0.28],
      0,
      WOOD,
      0.12,
    )
  }
  for (const [dx, dz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ] as const) {
    const px = cx + (dx * width) / 2,
      pz = cz + (dz * depth) / 2
    kit.rod(
      wood,
      new THREE.Vector3(px, tidalHeight(px, pz) - 0.4, pz),
      new THREE.Vector3(px, DECK_Y, pz),
      0.14,
      WOOD_DARK,
      6,
    )
  }
  // 平台三面栏杆（靠岸一面留给栈道进来）。
  const rail = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.6))
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n,
        z = az + ((bz - az) * k) / n
      kit.rod(
        wood,
        new THREE.Vector3(x, DECK_Y, z),
        new THREE.Vector3(x, DECK_Y + 0.95, z),
        0.06,
        WOOD,
        5,
      )
    }
    kit.rod(
      wood,
      new THREE.Vector3(ax, DECK_Y + 0.95, az),
      new THREE.Vector3(bx, DECK_Y + 0.95, bz),
      0.05,
      WOOD,
      4,
    )
    kit.rod(
      wood,
      new THREE.Vector3(ax, DECK_Y + 0.5, az),
      new THREE.Vector3(bx, DECK_Y + 0.5, bz),
      0.035,
      WOOD,
      4,
    )
  }
  const x0 = cx - width / 2,
    x1 = cx + width / 2,
    z0 = cz - depth / 2,
    z1 = cz + depth / 2
  rail(x0, z0, x0, z1)
  rail(x0, z1, x1, z1)
  rail(x1, z1, x1, z0)
  rail(x1, z0, cx + 1.3, z0)
  rail(x0, z0, cx - 1.3, z0)
  // 亭子：四根柱、四坡红顶，偏在平台海侧。
  const px = cx + 1.2,
    pz = cz + 0.6
  for (const [dx, dz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    kit.rod(
      wood,
      new THREE.Vector3(px + dx * 1.9, DECK_Y, pz + dz * 1.6),
      new THREE.Vector3(px + dx * 1.9, DECK_Y + 2.6, pz + dz * 1.6),
      0.12,
      WOOD_DARK,
      6,
    )
  const roofGeometry = new THREE.ConeGeometry(3.4, 1.5, 4, 1)
  roofGeometry.rotateY(Math.PI / 4)
  roofGeometry.scale(1.1, 1, 0.95)
  kit.add(
    roof,
    roofGeometry,
    new THREE.Matrix4().makeTranslation(px, DECK_Y + 3.3, pz),
    ROOF_RED,
    0.04,
  )
  // 檐口一圈深色封檐板 + 顶上的宝顶。
  const eave = new THREE.CylinderGeometry(3.4 * 1.06, 3.4 * 1.08, 0.16, 4, 1, true)
  eave.rotateY(Math.PI / 4)
  eave.scale(1.1, 1, 0.95)
  kit.add(roof, eave, new THREE.Matrix4().makeTranslation(px, DECK_Y + 2.6, pz), 0x6e3226, 0.02)
  kit.add(
    roof,
    new THREE.SphereGeometry(0.2, 8, 6),
    new THREE.Matrix4().makeTranslation(px, DECK_Y + 4.1, pz),
    0x6e3226,
    0.02,
  )
  // 长凳。
  kit.box(wood, [px, DECK_Y + 0.45, pz + 1.2], [2.8, 0.08, 0.45], 0, WOOD, 0.1)
  for (const dx of [-1.2, 1.2])
    kit.box(wood, [px + dx, DECK_Y + 0.22, pz + 1.2], [0.1, 0.42, 0.4], 0, WOOD_DARK, 0.05)
}

/** 一块低模礁石：二十面体细分（大石两级、小石一级），顶点按噪声推拉，底部压平。 */
function rockGeometry(
  random: () => number,
  radius: number,
  squash: number,
  detail = 1,
): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(radius, detail)
  const position = geometry.getAttribute('position')
  const seed = random() * 100
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const k =
      1 + 0.22 * wobble(x * 2 + seed, z * 2 - seed, 1.3) + 0.1 * wobble(y * 3, x * 3 + seed, 2.1)
    position.setXYZ(i, x * k, Math.max(-radius * 0.25, y * k * squash), z * k)
  }
  return geometry
}

function buildIslet(
  kit: Kit,
  rockMaterial: THREE.Material,
  paint: THREE.Material,
  glass: THREE.Material,
  random: () => number,
) {
  // 礁石：岛脚一圈大石，礁石台上散一些小石，高低错落。
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2 + (random() - 0.5) * 0.3
    const r = ISLET.radius + 1.5 + random() * 5
    const x = ISLET.x + Math.cos(angle) * r,
      z = ISLET.z + Math.sin(angle) * r
    const size = 0.7 + random() * 1.4 * (1 - (r - ISLET.radius) / 9)
    const m = new THREE.Matrix4()
      .makeRotationY(random() * Math.PI * 2)
      .setPosition(x, tidalHeight(x, z) - size * 0.15, z)
    kit.add(rockMaterial, rockGeometry(random, size, 0.6 + random() * 0.3, 2), m, ROCK, 0.14)
  }
  for (let i = 0; i < 40; i++) {
    const angle = random() * Math.PI * 2
    const r = ISLET.radius + 4 + random() * 7
    const x = ISLET.x + Math.cos(angle) * r,
      z = ISLET.z + Math.sin(angle) * r
    const size = 0.18 + random() * 0.35
    const m = new THREE.Matrix4()
      .makeRotationY(random() * 6)
      .setPosition(x, tidalHeight(x, z) - 0.05, z)
    kit.add(rockMaterial, rockGeometry(random, size, 0.55), m, ROCK, 0.18)
  }
  // 小灯塔：白身红环，十六边，矮胖（儿童向，不是细高的真实比例）。
  const tx = LIGHTHOUSE.x,
    tz = LIGHTHOUSE.z
  const base = tidalHeight(tx, tz) - 0.1
  const SIDES = 16
  const layers: [h0: number, h1: number, r0: number, r1: number, hex: number][] = [
    [0, 0.35, 1.85, 1.8, 0x8d8a82],
    [0.35, 0.6, 1.8, 1.62, 0x7c7972],
    [0.6, 2.2, 1.38, 1.24, PAINT_WHITE],
    [2.2, 2.3, 1.27, 1.26, 0x9a3f33],
    [2.3, 2.85, 1.24, 1.19, ROOF_RED],
    [2.85, 2.95, 1.2, 1.19, 0x9a3f33],
    [2.95, 4.45, 1.18, 1.03, PAINT_WHITE],
    // 外挑的走廊平台（上下两层，下层是托檐）。
    [4.3, 4.5, 1.08, 1.5, PAINT_WHITE],
    [4.5, 4.66, 1.52, 1.52, 0x3c3f44],
  ]
  for (const [h0, h1, r0, r1, hex] of layers) {
    const g = new THREE.CylinderGeometry(r1, r0, h1 - h0, SIDES, 1)
    kit.add(paint, g, new THREE.Matrix4().makeTranslation(tx, base + (h0 + h1) / 2, tz), hex, 0.02)
  }
  // 门（朝镜头所在的南边）与两扇小窗。
  kit.box(paint, [tx, base + 1.15, tz + 1.3], [0.62, 1.05, 0.12], 0, 0x3a4048, 0.02)
  kit.box(paint, [tx, base + 1.72, tz + 1.3], [0.74, 0.08, 0.14], 0, 0x9a3f33, 0.02)
  for (const [h, a] of [
    [1.8, 2.3],
    [3.7, -0.6],
  ] as const)
    kit.box(
      paint,
      [tx + Math.sin(a) * 1.16, base + h, tz + Math.cos(a) * 1.16],
      [0.34, 0.46, 0.1],
      a,
      0x3a4048,
      0.02,
    )
  // 走廊栏杆：十六根细栏杆 + 一圈扶手。
  for (let k = 0; k < SIDES; k++) {
    const a = (k / SIDES) * Math.PI * 2
    kit.rod(
      paint,
      new THREE.Vector3(tx + Math.cos(a) * 1.44, base + 4.66, tz + Math.sin(a) * 1.44),
      new THREE.Vector3(tx + Math.cos(a) * 1.44, base + 5.2, tz + Math.sin(a) * 1.44),
      0.03,
      0x3c3f44,
      4,
      0,
    )
  }
  const rail = new THREE.TorusGeometry(1.44, 0.04, 4, SIDES * 2)
  rail.rotateX(Math.PI / 2)
  kit.add(paint, rail, new THREE.Matrix4().makeTranslation(tx, base + 5.2, tz), 0x3c3f44, 0)
  // 灯室：玻璃 + 八根窗棂，上面一圈檐、红色穹顶、通风球。
  kit.add(
    glass,
    new THREE.CylinderGeometry(0.78, 0.78, 1.05, SIDES, 1),
    new THREE.Matrix4().makeTranslation(tx, base + 5.2, tz),
    0xfff1c4,
    0,
  )
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8
    kit.rod(
      paint,
      new THREE.Vector3(tx + Math.cos(a) * 0.8, base + 4.68, tz + Math.sin(a) * 0.8),
      new THREE.Vector3(tx + Math.cos(a) * 0.8, base + 5.72, tz + Math.sin(a) * 0.8),
      0.035,
      0x3c3f44,
      4,
      0,
    )
  }
  kit.add(
    paint,
    new THREE.CylinderGeometry(0.98, 0.9, 0.12, SIDES, 1),
    new THREE.Matrix4().makeTranslation(tx, base + 5.78, tz),
    0x3c3f44,
    0,
  )
  const dome = new THREE.SphereGeometry(0.92, SIDES, 6, 0, Math.PI * 2, 0, Math.PI / 2)
  dome.scale(1, 0.75, 1)
  kit.add(paint, dome, new THREE.Matrix4().makeTranslation(tx, base + 5.84, tz), ROOF_RED, 0.02)
  kit.add(
    paint,
    new THREE.SphereGeometry(0.14, 8, 6),
    new THREE.Matrix4().makeTranslation(tx, base + 6.62, tz),
    0x3c3f44,
    0,
  )
  kit.rod(
    paint,
    new THREE.Vector3(tx, base + 6.7, tz),
    new THREE.Vector3(tx, base + 7.15, tz),
    0.025,
    0x3c3f44,
    4,
    0,
  )
}

/**
 * 水尺：礁石台边一根白底红格的标尺，每 0.2 米一格。涨潮时水一格一格往上爬——
 * 不用读字就能看出潮位（"引导不靠读字"）。
 */
export const TIDE_STAFF = { x: ISLET.x - ISLET.shelf + 1, z: ISLET.z + 2 } as const

function buildTideStaff(kit: Kit, paint: THREE.Material, wood: THREE.Material) {
  const { x, z } = TIDE_STAFF
  const ground = tidalHeight(x, z)
  kit.rod(
    wood,
    new THREE.Vector3(x, ground - 0.5, z - 0.12),
    new THREE.Vector3(x, HIGH_TIDE + 0.9, z - 0.12),
    0.09,
    WOOD_DARK,
    6,
  )
  for (let y = Math.floor((ground - 0.1) / 0.2) * 0.2; y < HIGH_TIDE + 0.6; y += 0.2) {
    const red = Math.round(y / 0.2) % 2 === 0
    kit.box(paint, [x, y + 0.1, z], [0.3, 0.19, 0.04], 0, red ? 0xb5473a : PAINT_WHITE, 0.02)
  }
}

/** 竹桩阵：几列长长伸向海的竹桩，加一片矮的蛎桩田。 */
export function stakePositions(): {
  x: number
  z: number
  height: number
  lean: number
  yaw: number
}[] {
  const random = createRandom(4242)
  const stakes: { x: number; z: number; height: number; lean: number; yaw: number }[] = []
  const ok = (x: number, z: number) =>
    creekCarve(x, z) < 0.04 &&
    distanceToBoardwalk(x, z) > 3 &&
    Math.hypot(x - ISLET.x, z - ISLET.z) > ISLET.shelf + 2
  // 长列：在泥滩西段，从盐沼外缘往海里伸，线略弯。
  for (const lineX of [-128, -121.5, -96, -62, -56]) {
    const start = marshEnd(lineX) + 8 + random() * 6
    const end = start + flatLength(lineX) * (0.45 + random() * 0.15)
    const bend = (random() - 0.5) * 0.12
    for (let s = start; s < end; s += 1.5 + random() * 0.4) {
      const x = lineX + bend * (s - start) + (random() - 0.5) * 0.25
      const z = dikeZ(x) + s
      if (!ok(x, z)) continue
      stakes.push({
        x,
        z,
        height: 2.1 + random() * 0.8,
        lean: (random() - 0.5) * 0.09,
        yaw: random() * Math.PI * 2,
      })
    }
  }
  // 蛎桩田：东段一片矮桩的方阵，行列略歪。
  const fieldX = 118,
    fieldS = marshEnd(118) + 34
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 14; col++) {
      const x = fieldX + col * 1.3 + row * 0.18 + (random() - 0.5) * 0.2
      const z = dikeZ(x) + fieldS + row * 1.25 + (random() - 0.5) * 0.2
      if (!ok(x, z) || random() < 0.06) continue
      stakes.push({
        x,
        z,
        height: 0.75 + random() * 0.35,
        lean: (random() - 0.5) * 0.12,
        yaw: random() * Math.PI * 2,
      })
    }
  return stakes
}

function buildStakes(material: THREE.Material): THREE.InstancedMesh {
  const stakes = stakePositions()
  // 桩高 1、底在 0 的细圆柱，实例矩阵负责缩放与倾斜；桩脚埋进泥里 0.35。
  const geometry = new THREE.CylinderGeometry(0.06, 0.075, 1, 8, 1)
  geometry.translate(0, 0.5, 0)
  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(
      new Array(geometry.getAttribute('position').count * 3).fill(1),
      3,
    ),
  )
  const mesh = new THREE.InstancedMesh(geometry, material, stakes.length)
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler()
  const colour = new THREE.Color()
  const random = createRandom(77)
  stakes.forEach((stake, i) => {
    e.set(stake.lean, stake.yaw, stake.lean * 0.6)
    q.setFromEuler(e)
    const ground = tidalHeight(stake.x, stake.z) - 0.35
    m.compose(
      new THREE.Vector3(stake.x, ground, stake.z),
      q,
      new THREE.Vector3(1, stake.height + 0.35, 1),
    )
    mesh.setMatrixAt(i, m)
    mesh.setColorAt(
      i,
      colour.setHex(random() < 0.3 ? 0x9a8f78 : WOOD).multiplyScalar(0.9 + random() * 0.2),
    )
  })
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.name = '竹桩阵'
  return mesh
}

/** 碱蓬簇：压扁的八面体小垫，实例色取盐沼位置上的颜色再抖一点。 */
export function suaedaPositions(): { x: number; z: number; size: number }[] {
  const random = createRandom(9001)
  const result: { x: number; z: number; size: number }[] = []
  for (let tries = 0; tries < 26000 && result.length < 1700; tries++) {
    const x = -176 + random() * 352
    const s = 4 + random() * 40
    const z = dikeZ(x) + s
    const mEnd = marshEnd(x)
    const t = (s - 4) / (mEnd - 4)
    // 红色带（t > 0.3）里成丛；外缘以外几米还有零星的先锋丛。
    const inRed = t > 0.32 && t < 1.02
    const pioneer = s > mEnd && s < mEnd + 9 && random() < 0.35 * (1 - (s - mEnd) / 9)
    if (!inRed && !pioneer) continue
    if (creekCarve(x, z) > 0.05 || distanceToBoardwalk(x, z) < 1.6) continue
    // 成片：用低频场让碱蓬一片密、一片稀。
    if (inRed && wobble(x, z, 0.09) * 0.5 + 0.5 < random() * 0.9) continue
    result.push({ x, z, size: pioneer ? 0.35 + random() * 0.25 : 0.45 + random() * 0.45 })
  }
  return result
}

function marshTuftColour(target: THREE.Color, x: number, z: number, random: () => number) {
  const s = shoreAt(x, z)
  const t = THREE.MathUtils.clamp((s - 4) / (marshEnd(x) - 4), 0, 1.3)
  target.setHex(0x77294a).lerp(new THREE.Color(0xa3303a), smoothstep(t, 0.35, 0.65))
  target.lerp(new THREE.Color(0xc4573c), smoothstep(t, 0.85, 1.05))
  // 簇顶受光，比地表的碱蓬色亮一档；每丛色相略有不同。
  return target.offsetHSL(
    (random() - 0.5) * 0.025,
    (random() - 0.5) * 0.08,
    0.04 + (random() - 0.5) * 0.06,
  )
}

function buildSuaeda(): THREE.InstancedMesh {
  const positions = suaedaPositions()
  // 一丛碱蓬：起伏的半扁球（二十面体按方向推拉），顶面亮、底面暗，比八面体圆润得多。
  const geometry = new THREE.IcosahedronGeometry(1, 0).toNonIndexed()
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const k = 1 + 0.18 * wobble(x * 3.1, z * 3.1, 1.2)
    position.setXYZ(i, x * k, Math.max(-0.1, y * k * 0.5) + 0.1, z * k)
  }
  geometry.computeVertexNormals()
  const normal = geometry.getAttribute('normal')
  const shades = new Float32Array(normal.count * 3)
  for (let i = 0; i < normal.count; i++) {
    const up = normal.getY(i)
    shades.fill(up > 0.6 ? 1.1 : up < 0 ? 0.62 : 0.86, i * 3, i * 3 + 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(shades, 3))
  const material = new THREE.MeshStandardMaterial({
    name: '碱蓬',
    vertexColors: true,
    roughness: 0.82,
    flatShading: true,
  })
  const mesh = new THREE.InstancedMesh(geometry, material, positions.length)
  const random = createRandom(31)
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    colour = new THREE.Color()
  positions.forEach(({ x, z, size }, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * Math.PI)
    m.compose(
      new THREE.Vector3(x, tidalHeight(x, z), z),
      q,
      new THREE.Vector3(size, size * (0.7 + random() * 0.6), size * (0.75 + random() * 0.5)),
    )
    mesh.setMatrixAt(i, m)
    mesh.setColorAt(i, marshTuftColour(colour, x, z, random))
  })
  mesh.receiveShadow = true
  mesh.name = '碱蓬簇'
  return mesh
}

/** 芦苇：海堤脚下一带。一丛是七根细叶 + 三支花穗，风吹时由顶点着色器让上半截摆动。 */
export function reedPositions(): { x: number; z: number; scale: number }[] {
  const random = createRandom(515)
  const result: { x: number; z: number; scale: number }[] = []
  for (let tries = 0; tries < 9000 && result.length < 800; tries++) {
    const x = -176 + random() * 352
    const t = random() * 0.17
    const s = 4.2 + t * (marshEnd(x) - 4)
    const z = dikeZ(x) + s
    if (creekCarve(x, z) > 0.05 || distanceToBoardwalk(x, z) < 2 || inTramCorridor(x, z)) continue
    if (zoneWeights(x, z).marsh < 0.5) continue
    // 成片：芦苇是一片一片的，片与片之间留空。
    if (wobble(x, z, 0.07) < -0.15) continue
    result.push({ x, z, scale: 0.75 + random() * 0.55 })
  }
  return result
}

function reedClumpGeometry(): THREE.BufferGeometry {
  const random = createRandom(12)
  const positions: number[] = [],
    colours: number[] = []
  const base = new THREE.Color(0x6f7046),
    mid = new THREE.Color(0xc6a76a),
    tip = new THREE.Color(0xd8bd80),
    plume = new THREE.Color(0xe2c88e)
  const push = (p: number[], c: THREE.Color) => {
    positions.push(...p)
    colours.push(c.r, c.g, c.b)
  }
  for (let k = 0; k < 7; k++) {
    const a = random() * Math.PI * 2
    const r = random() * 0.25
    const bx = Math.cos(a) * r,
      bz = Math.sin(a) * r
    const height = 1.5 + random() * 0.8
    const leanA = random() * Math.PI * 2
    const lean = 0.15 + random() * 0.3
    const tx = bx + Math.cos(leanA) * lean,
      tz = bz + Math.sin(leanA) * lean
    const w = 0.05
    const sx = Math.cos(a + Math.PI / 2) * w,
      sz = Math.sin(a + Math.PI / 2) * w
    // 一根叶子：底宽顶尖的两个三角形（中段一个折点）。
    const mx = (bx + tx) / 2,
      mz = (bz + tz) / 2,
      my = height * 0.55
    push([bx - sx, 0, bz - sz], base)
    push([bx + sx, 0, bz + sz], base)
    push([mx, my, mz], mid)
    push([mx - sx * 0.6, my, mz - sz * 0.6], mid)
    push([mx + sx * 0.6, my, mz + sz * 0.6], mid)
    push([tx, height, tz], tip)
  }
  for (let k = 0; k < 3; k++) {
    const a = random() * Math.PI * 2
    const x = Math.cos(a) * 0.3,
      z = Math.sin(a) * 0.3
    const y = 2.0 + random() * 0.45
    // 花穗：一片竖着的小菱形，向一侧垂。
    const dx = Math.cos(a) * 0.12,
      dz = Math.sin(a) * 0.12
    push([x, y - 0.35, z], plume)
    push([x + dx + 0.06, y - 0.05, z + dz], plume)
    push([x + dx * 1.6, y + 0.12, z + dz * 1.6], plume)
    push([x, y - 0.35, z], plume)
    push([x + dx * 1.6, y + 0.12, z + dz * 1.6], plume)
    push([x + dx - 0.06, y - 0.05, z + dz], plume)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  geometry.computeVertexNormals()
  return geometry
}

function buildReeds(uniforms: TideUniforms): THREE.InstancedMesh {
  const positions = reedPositions()
  const geometry = reedClumpGeometry()
  const material = new THREE.MeshStandardMaterial({
    name: '芦苇',
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.85,
  })
  // 研究报告 §8：运动由着色器按时间与实例位置算，不在 CPU 上逐帧改矩阵。
  // 只摆上半截（位移 ∝ 高度²），根部不动；相位按位置错开，一阵风从西往东推过去。
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tfTime = uniforms.tfTime
    shader.vertexShader =
      'uniform float tfTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec3 rootPos = vec3(0.0);
          #ifdef USE_INSTANCING
          rootPos = instanceMatrix[3].xyz;
          #endif
          float bend = transformed.y * transformed.y * 0.045;
          float gust = sin(tfTime * 1.5 - rootPos.x * 0.09 + rootPos.z * 0.05) * 0.7 + sin(tfTime * 3.7 + rootPos.x * 0.6) * 0.3;
          transformed.x += bend * (0.6 + gust);
          transformed.z += bend * 0.25 * gust;
        }`,
      )
  }
  material.customProgramCacheKey = () => 'tidal-reeds-v1'
  const mesh = new THREE.InstancedMesh(geometry, material, positions.length)
  const random = createRandom(88)
  const m = new THREE.Matrix4()
  positions.forEach(({ x, z, scale }, i) => {
    m.compose(
      new THREE.Vector3(x, tidalHeight(x, z) - 0.05, z),
      new THREE.Quaternion(),
      new THREE.Vector3(scale * (0.9 + random() * 0.2), scale, scale * (0.9 + random() * 0.2)),
    )
    mesh.setMatrixAt(i, m)
  })
  mesh.castShadow = true
  mesh.name = '芦苇'
  return mesh
}

export interface TidalScenery {
  group: THREE.Group
  /** 礁石小岛上的布景（挂在小岛地标组下面）。 */
  isletParts: THREE.Object3D[]
  update(state: TideState, time: number, night: number): void
  dispose(): void
}

export function createTidalScenery(isletOrigin: THREE.Vector3): TidalScenery {
  const uniforms = createTideUniforms()
  const random = createRandom(2026)
  const wood = tideMarkedMaterial('风化木', uniforms)
  const stakeMaterial = tideMarkedMaterial('竹桩', uniforms, { instanced: true })
  const rock = tideMarkedMaterial('礁石', uniforms, { roughness: 0.95, facetted: true })
  const roof = new THREE.MeshStandardMaterial({
    name: '红顶',
    vertexColors: true,
    roughness: 0.75,
    flatShading: true,
  })
  const paint = new THREE.MeshStandardMaterial({
    name: '漆面',
    vertexColors: true,
    roughness: 0.6,
    flatShading: true,
  })
  const glass = new THREE.MeshStandardMaterial({
    name: '灯室',
    vertexColors: true,
    roughness: 0.2,
    emissive: new THREE.Color(0xffc46b),
    emissiveIntensity: 0,
  })
  const group = new THREE.Group()
  group.name = '潮汐滩涂布景'

  const walk = new Kit(random)
  buildBoardwalk(walk, wood, roof, random)
  const boardwalk = new THREE.Group()
  boardwalk.name = '高脚木栈道与观潮亭'
  boardwalk.userData.sceneElementId = 'tidal-flats-boardwalk'
  boardwalk.add(...walk.build('栈道'))
  group.add(boardwalk)

  const stakes = buildStakes(stakeMaterial)
  stakes.userData.sceneElementId = 'tidal-flats-stakes'
  const suaeda = buildSuaeda()
  suaeda.userData.sceneElementId = 'tidal-flats-marsh'
  const reeds = buildReeds(uniforms)
  group.add(stakes, suaeda, reeds)

  // 小岛：在世界坐标里搭好，再整体平移到地标组的局部坐标。
  const isle = new Kit(random)
  buildIslet(isle, rock, paint, glass, random)
  buildTideStaff(isle, paint, wood)
  const isletParts = isle.build('礁石小岛')
  for (const mesh of isletParts)
    mesh.geometry.translate(-isletOrigin.x, -isletOrigin.y, -isletOrigin.z)

  const materials = [
    wood,
    stakeMaterial,
    rock,
    roof,
    paint,
    glass,
    suaeda.material as THREE.Material,
    reeds.material as THREE.Material,
  ]
  return {
    group,
    isletParts,
    update(state, time, night) {
      uniforms.tfTide.value = state.level
      uniforms.tfTime.value = time
      uniforms.tfNight.value = night
      glass.emissiveIntensity = 0.15 + 2.2 * night
    },
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      for (const mesh of isletParts) (mesh as THREE.Mesh).geometry.dispose()
      for (const material of materials) material.dispose()
    },
  }
}
