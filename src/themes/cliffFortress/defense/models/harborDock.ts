import * as THREE from 'three'
import { box, paint, pole, hullGeometry } from './legacy'
import { merge } from './towers'
import { beam } from './tiersCbGeometry'
import { crate, gables, radius, roof } from './logisticsGeometry'
import type { TierModel } from './contract'

/**
 * 打捞码头三级：小码头 → 船坞 → 港务站（码头位 dock-1，湾头东角的石砌码头台上）。
 *
 * **坐标**：原点 = 码头台台面正中（台面就是本模型的 y = 0）；栈桥沿 +x 伸向水面。渲染器按
 * 「码头位 → 海图上最近的水格」转到世界朝向，码头台（`cliffFortressBay.ts` 的 `HARBOR`）
 * 的朝向与它一致（`defensePads.test.ts` 核对）。
 *
 * **与码头台的接缝**（台子尺寸由 `HARBOR` 定，这里只用两个数，测试交叉核对）：
 * - 台子正面在 x = {@link QUAY_EDGE}；陆上部分（底座、房子、货堆、系缆桩）全在台面上：
 *   y ≥ 0、x ≤ QUAY_EDGE、半径 ≤ footprint；
 * - 水面在 y = {@link WATERLINE}（台面比水高 1.15）。木桩从水下 {@link PILE_FOOT} 立起，
 *   穿过水面撑住横梁、纵梁与桥面板，桥面顶 {@link DECK_TOP} 比台面略高一点（木板压在台边上）。
 *
 * **外观递进**：小码头是渔村木栈桥（网棚、木桶、吊杆）；船坞加一条斜船台、龙门吊和在修的
 * 小艇，岸上换成瓦顶工棚；港务站是石基白墙红瓦的两层港务楼（与湾头村落同一套颜色）、
 * 信号桅、T 形码头头部、旋臂吊和绿色港灯。
 *
 * 面数：三级都控制在 ~1000 以内（`logistics.test.ts` 上限 1500；`defenseRender.test.ts`
 * 的 57 座满级工事总预算 9 万里码头只占一座）。
 */

/** 码头台正面（台边）在模型局部的 x。 */
export const QUAY_EDGE = 2.4
/** 水面在模型局部的 y：码头台顶比水面高 1.15（`PIER_TOP_Y`）。 */
export const WATERLINE = -1.15
/** 桩脚（水下）。 */
const PILE_FOOT = -3.4
/** 栈桥桥面顶：比台面高 0.14，木板搭在台边上。 */
export const DECK_TOP = 0.14

const TIMBER = 0x8a6a48,
  TIMBER_DARK = 0x5f4a35,
  PLANK_A = 0xb0905f,
  PLANK_B = 0x9d7f52,
  PILE = 0x6b5440,
  IRON = 0x3b3936,
  ROPE = 0xc9b07a,
  FENDER = 0x2e2c2a,
  TILE = 0xb85833,
  TILE_DARK = 0x9f4a2c,
  PLASTER = 0xf2ece0,
  PLINTH = 0xbdae93,
  WINDOW = 0x2f6b7a

/** 少段数的圆柱（`pole` 固定 6 段；小件用 5 段更省）。 */
function peg(r: number, h: number, x: number, y: number, z: number, hex: number, seg = 5) {
  return paint(new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z), hex)
}

/**
 * 两坡屋顶 + 两端山墙，屋脊沿 x：屋面正好压在墙顶外沿上（`roof()` 的坡角固定 0.35），
 * 山墙尖顶在屋面下面——墙与屋檐之间不留缝。
 */
function pitched(
  lenX: number,
  depthZ: number,
  x: number,
  wallTop: number,
  z: number,
  roofHex: number,
  gableHex: number,
  overhang = 0.16,
): THREE.BufferGeometry[] {
  const ridge = wallTop + 0.06 + Math.tan(0.35) * (depthZ / 2)
  return [
    roof(lenX + overhang * 2, depthZ + overhang * 2, x, ridge, z, roofHex),
    gables(lenX, depthZ, x, wallTop, ridge - 0.05, gableHex),
  ]
}

/** 系缆桩：铸铁短桩 + 帽，立在 (x, y, z)。 */
function bollard(x: number, y: number, z: number) {
  return [peg(0.11, 0.3, x, y + 0.15, z, IRON, 5), peg(0.16, 0.07, x, y + 0.33, z, IRON, 5)]
}

/** 一捆盘好的缆绳。 */
function ropeCoil(x: number, y: number, z: number) {
  return peg(0.22, 0.09, x, y + 0.045, z, ROPE, 7)
}

/** 木桶。 */
function barrel(x: number, y: number, z: number, hex = 0x8f6a42) {
  return [peg(0.21, 0.5, x, y + 0.25, z, hex, 7), peg(0.225, 0.06, x, y + 0.3, z, TIMBER_DARK, 7)]
}

interface JettySpec {
  /** 桥面从哪里起（略压在台边上）到哪里止。 */
  start: number
  end: number
  /** 桥面宽、中线 z。 */
  width: number
  zc: number
  /** 排架（一对桩 + 盖梁 + 斜撑）的 x。 */
  bents: readonly number[]
  /** 桩伸出桥面多高（当系缆柱用）。 */
  postAbove: number
}

/**
 * 木栈桥：横铺的桥面板（两色错开、板间留细缝）压在两根纵梁上，纵梁落在一排排盖梁上，
 * 每排盖梁由一对木桩撑着、桩间一道斜撑；桩从水下一直立到桥面以上。
 */
function jetty(spec: JettySpec): THREE.BufferGeometry[] {
  const { start, end, width, zc, bents, postAbove } = spec
  const parts: THREE.BufferGeometry[] = []
  const pitch = 0.38
  const n = Math.max(2, Math.round((end - start) / pitch))
  const step = (end - start) / n
  for (let i = 0; i < n; i++)
    parts.push(
      box(step * 0.88, 0.08, width, start + (i + 0.5) * step, DECK_TOP - 0.04, zc, i % 3 === 1 ? PLANK_B : PLANK_A),
    )
  const stringerY = DECK_TOP - 0.08 - 0.08
  for (const side of [-1, 1])
    parts.push(box(end - start, 0.16, 0.14, (start + end) / 2, stringerY, zc + side * (width / 2 - 0.22), TIMBER))
  const capY = stringerY - 0.08 - 0.07
  for (const x of bents) {
    parts.push(box(0.18, 0.14, width + 0.26, x, capY, zc, TIMBER_DARK))
    const top = DECK_TOP + postAbove
    for (const side of [-1, 1])
      parts.push(
        pole(0.1, 0.12, top - PILE_FOOT, x, (top + PILE_FOOT) / 2, zc + side * (width / 2 + 0.04), PILE),
      )
    // 斜撑：一排一道，从盖梁下到近水面，方向逐排交替。
    const flip = bents.indexOf(x) % 2 ? 1 : -1
    parts.push(
      beam(
        [x, capY - 0.08, zc - flip * (width / 2)],
        [x, WATERLINE + 0.15, zc + flip * (width / 2)],
        0.045,
        TIMBER_DARK,
      ),
    )
  }
  return parts
}

/** 栈桥尽头的爬梯：两根扶手 + 三道踏棍，从水下爬上桥面。 */
function ladder(x: number, z: number) {
  const parts: THREE.BufferGeometry[] = []
  const bottom = WATERLINE - 0.35,
    top = DECK_TOP + 0.3
  for (const dz of [-0.2, 0.2]) parts.push(box(0.05, top - bottom, 0.05, x, (top + bottom) / 2, z + dz, IRON))
  for (const y of [WATERLINE + 0.05, WATERLINE + 0.45, WATERLINE + 0.85])
    parts.push(box(0.04, 0.04, 0.4, x, y, z, IRON))
  return parts
}

/** 挂在桩外侧的护舷：竖着的旧轮胎（低段数的扁圆柱，轴朝外）。 */
function tyre(x: number, y: number, z: number, outward: 1 | -1) {
  return paint(
    new THREE.CylinderGeometry(0.22, 0.22, 0.12, 6).rotateX(Math.PI / 2).translate(x, y, z + outward * 0.06),
    FENDER,
  )
}

/** 绳编护舷：竖挂的一截深色短柱。 */
function ropeFender(x: number, y: number, z: number) {
  return peg(0.09, 0.42, x, y, z, 0x4a4038, 5)
}

// ------------------------------------------------------------------------------------------
// 三级
// ------------------------------------------------------------------------------------------

/** 小码头：渔村木栈桥。岸上一间木网棚、两只木桶、一摞货箱和缆绳；栈桥尽头一根吊杆。 */
function pier(): { land: THREE.BufferGeometry[]; water: THREE.BufferGeometry[]; end: number } {
  const land: THREE.BufferGeometry[] = []
  // 网棚：靠台子里侧（-x）偏西（+z），门朝栈桥。
  const shed = { x: -0.85, z: 0.7, w: 1.4, d: 1.25, h: 1.15 }
  land.push(
    box(shed.w + 0.12, 0.1, shed.d + 0.12, shed.x, 0.05, shed.z, TIMBER_DARK),
    box(shed.w, shed.h, shed.d, shed.x, 0.1 + shed.h / 2, shed.z, 0xa8875a),
    ...pitched(shed.w, shed.d, shed.x, 0.1 + shed.h, shed.z, 0x6f5a40, 0xa8875a),
    box(0.04, 0.78, 0.5, shed.x + shed.w / 2 + 0.01, 0.49, shed.z, TIMBER_DARK),
  )
  // 墙板竖缝：三道深色压条。
  for (const dz of [-0.4, 0, 0.4])
    land.push(box(0.03, shed.h - 0.1, 0.05, shed.x + shed.w / 2 + 0.005, 0.1 + shed.h / 2, shed.z + dz, TIMBER_DARK))
  land.push(
    ...barrel(0.35, 0, 1.35),
    ...barrel(0.82, 0, 1.15, 0x7d5d3a),
    crate(-0.55, 0, -1.05, 0.55),
    crate(0.1, 0, -1.2, 0.5),
    crate(-0.5, 0.55, -1.05, 0.42),
    ropeCoil(1.3, 0, -0.85),
    ...bollard(1.95, 0, 1.0),
    ...bollard(1.95, 0, -1.0),
  )
  const end = 4.7
  const width = 1.6
  const water = jetty({ start: QUAY_EDGE - 0.25, end, width, zc: 0, bents: [3.45, end - 0.1], postAbove: 0.22 })
  // 吊杆：尽头一根桅，斜伸一根吊臂到水面上方，垂一道绳和一只吊篮。
  const mast: [number, number, number] = [end - 0.25, DECK_TOP, 0.55]
  water.push(
    pole(0.06, 0.07, 1.75, mast[0], DECK_TOP + 0.875, mast[2], TIMBER),
    beam([mast[0], DECK_TOP + 1.35, mast[2]], [end + 0.5, DECK_TOP + 1.6, 0.95], 0.045, TIMBER),
    beam([mast[0], DECK_TOP + 1.72, mast[2]], [end + 0.5, DECK_TOP + 1.6, 0.95], 0.02, ROPE),
    beam([end + 0.5, DECK_TOP + 1.6, 0.95], [end + 0.5, DECK_TOP + 0.55, 0.95], 0.015, ROPE),
    box(0.32, 0.22, 0.32, end + 0.5, DECK_TOP + 0.44, 0.95, 0x9d7f52),
    ...ladder(end + 0.04, -0.35),
    ropeFender(3.45, -0.35, -width / 2 - 0.16),
    ropeFender(end - 0.1, -0.35, -width / 2 - 0.16),
    ropeCoil(4.1, DECK_TOP, -0.4),
  )
  return { land, water, end }
}

/** 船坞：瓦顶工棚 + 木料堆 + 绞盘；水面上一条斜船台（在修的小艇坐在船台上）、龙门吊和一条侧栈桥。 */
function shipyard(): { land: THREE.BufferGeometry[]; water: THREE.BufferGeometry[]; end: number } {
  const land: THREE.BufferGeometry[] = []
  // 工棚：后墙 + 两侧墙，前面敞开对着船台；红瓦顶。
  const shop = { x: -1.05, z: 0.2, w: 1.5, d: 2.3, h: 1.6 }
  land.push(
    box(shop.w + 0.14, 0.12, shop.d + 0.14, shop.x, 0.06, shop.z, PLINTH),
    box(0.16, shop.h, shop.d, shop.x - shop.w / 2 + 0.08, 0.12 + shop.h / 2, shop.z, 0xa8875a),
  )
  for (const side of [-1, 1])
    land.push(box(shop.w, shop.h, 0.14, shop.x, 0.12 + shop.h / 2, shop.z + side * (shop.d / 2 - 0.07), 0xa8875a))
  // 敞口一侧两根立柱。
  for (const side of [-1, 1])
    land.push(box(0.16, shop.h, 0.16, shop.x + shop.w / 2 - 0.08, 0.12 + shop.h / 2, shop.z + side * 0.45, TIMBER))
  // 屋脊沿 z（顺着工棚长边）：在原点按 x 向建好，再绕 y 转 90°。
  for (const g of pitched(shop.d, shop.w, 0, 0.12 + shop.h, 0, TILE, 0xa8875a))
    land.push(g.rotateY(Math.PI / 2).translate(shop.x, 0, shop.z))
  // 木料堆：三层长木方。
  for (let k = 0; k < 3; k++)
    land.push(box(1.5, 0.14, 0.62 - k * 0.12, 0.65, 0.07 + k * 0.14, -1.55, k % 2 ? 0xc0a171 : 0xb0905f))
  // 船台头的绞盘：两块侧板 + 一只卧着的卷筒。
  for (const dz of [-0.3, 0.3]) land.push(box(0.36, 0.5, 0.07, 1.55, 0.25, 1.2 + dz, TIMBER_DARK))
  land.push(
    paint(new THREE.CylinderGeometry(0.15, 0.15, 0.56, 7).rotateX(Math.PI / 2).translate(1.55, 0.38, 1.2), ROPE),
    ...barrel(0.25, 0, -0.65),
    crate(-0.05, 0, 1.6, 0.48),
    ...bollard(1.98, 0, 0.36),
  )
  const end = 5.05
  const water: THREE.BufferGeometry[] = []
  // 侧栈桥（-z 一侧）。
  water.push(
    ...jetty({ start: QUAY_EDGE - 0.25, end, width: 1.4, zc: -0.6, bents: [3.6, end - 0.1], postAbove: 0.24 }),
    ...ladder(end + 0.04, -0.85),
    ropeFender(3.6, -0.35, -1.46),
    ropeFender(end - 0.1, -0.35, -1.46),
  )
  // 斜船台（+z 一侧）：从台边斜下水，两道导轨；船台下两对短桩。
  const slip = { z: 1.2, width: 1.3, x0: QUAY_EDGE - 0.1, x1: 5.45, y0: -0.02, y1: WATERLINE - 0.35 }
  const slope = Math.atan2(slip.y0 - slip.y1, slip.x1 - slip.x0)
  const run = Math.hypot(slip.x1 - slip.x0, slip.y0 - slip.y1)
  const midX = (slip.x0 + slip.x1) / 2,
    midY = (slip.y0 + slip.y1) / 2
  const tilt = (g: THREE.BufferGeometry, dy = 0) => g.rotateZ(-slope).translate(midX, midY + dy, slip.z)
  water.push(
    paint(tilt(new THREE.BoxGeometry(run, 0.12, slip.width), -0.06), 0x8b7553),
    paint(tilt(new THREE.BoxGeometry(run, 0.07, 0.09).translate(0, 0, -0.38), 0.035), IRON),
    paint(tilt(new THREE.BoxGeometry(run, 0.07, 0.09).translate(0, 0, 0.38), 0.035), IRON),
  )
  for (const t of [0.45, 0.92]) {
    const x = slip.x0 + (slip.x1 - slip.x0) * t,
      y = slip.y0 + (slip.y1 - slip.y0) * t - 0.12
    for (const dz of [-0.5, 0.5]) water.push(peg(0.09, y - PILE_FOOT, x, (y + PILE_FOOT) / 2, slip.z + dz, PILE, 5))
  }
  // 在修的小艇：坐在船台上半截（船头朝岸），顺着船台的坡。
  const boat = hullGeometry(
    2.5,
    0.5,
    [
      { u: 0, w: 0.72, sheer: 0.34, keel: -0.08 },
      { u: 0.3, w: 1, sheer: 0.4, keel: -0.2 },
      { u: 0.72, w: 0.86, sheer: 0.43, keel: -0.18 },
      { u: 1, w: 0, sheer: 0.62, keel: 0.12 },
    ],
    0.1,
    { hull: 0x2f6fa8, bottom: 0x7a3b2a, trim: 0xf1ead8, deck: 0xb49a6f, inner: 0x90734e },
  )
  // 船首（局部 +x）朝岸：转 180°，再顺坡倾斜，龙骨压在船台面上。
  const bx = slip.x0 + (slip.x1 - slip.x0) * 0.4
  const by = slip.y0 + (slip.y1 - slip.y0) * 0.4
  water.push(boat.rotateY(Math.PI).rotateZ(-slope).translate(bx, by + 0.22, slip.z))
  // 船台两侧的撑木（把艇卡住）。
  for (const dz of [-0.58, 0.58])
    water.push(beam([bx - 0.4, by + 0.32, slip.z + dz], [bx - 0.2, by - 0.05, slip.z + dz * 1.12], 0.035, TIMBER))
  // 龙门吊：跨在船台上方的两根立柱 + 横梁 + 滑车与吊链。
  const gx = 4.15
  const top = 2.75
  // 两条腿都是从水下立起的方木桩（船台两侧都是水），顶上用两道角撑接住横梁。
  for (const dz of [-0.95, 0.95]) {
    const legZ = slip.z + dz
    water.push(box(0.17, top - PILE_FOOT, 0.17, gx, (top + PILE_FOOT) / 2, legZ, TIMBER))
    water.push(beam([gx, top - 0.62, legZ], [gx, top - 0.02, legZ - Math.sign(dz) * 0.5], 0.045, TIMBER_DARK))
  }
  water.push(
    box(0.24, 0.2, 2.25, gx, top + 0.08, slip.z, 0x9e7d50),
    box(0.26, 0.16, 0.26, gx, top - 0.1, slip.z + 0.1, IRON),
    beam([gx, top - 0.18, slip.z + 0.1], [gx, by + 1.25, slip.z + 0.1], 0.018, IRON),
    box(0.12, 0.14, 0.2, gx, by + 1.18, slip.z + 0.1, IRON),
  )
  return { land, water, end }
}

/** 港务站：石基白墙红瓦的两层港务楼 + 信号桅；宽木码头带 T 形头部、旋臂吊、轮胎护舷和绿色港灯。 */
function portOffice(): { land: THREE.BufferGeometry[]; water: THREE.BufferGeometry[]; end: number } {
  const land: THREE.BufferGeometry[] = []
  const o = { x: -1.0, z: 0.5, w: 1.75, d: 1.65, h: 2.35 }
  land.push(
    box(o.w + 0.16, 0.32, o.d + 0.16, o.x, 0.16, o.z, PLINTH),
    box(o.w, o.h, o.d, o.x, 0.32 + o.h / 2, o.z, PLASTER),
    // 楼层腰线。
    box(o.w + 0.06, 0.08, o.d + 0.06, o.x, 0.32 + o.h * 0.48, o.z, PLINTH),
    ...pitched(o.w, o.d, o.x, 0.32 + o.h, o.z, TILE, PLASTER, 0.17),
  )
  // 朝水一面（+x）：门 + 上下两层窗；两个侧面各一列窗。
  const face = o.x + o.w / 2 + 0.01
  land.push(box(0.04, 0.82, 0.48, face, 0.32 + 0.41, o.z + 0.3, 0x6a4a32))
  for (const [y, dz] of [
    [0.32 + 0.62, -0.42],
    [0.32 + 1.72, -0.42],
    [0.32 + 1.72, 0.3],
  ] as const) {
    land.push(box(0.04, 0.42, 0.34, face, y, o.z + dz, WINDOW))
  }
  for (const side of [-1, 1])
    for (const [y, dx] of [
      [0.32 + 0.62, 0.35],
      [0.32 + 1.72, -0.1],
    ] as const)
      land.push(box(0.32, 0.42, 0.04, o.x + dx, y, o.z + side * (o.d / 2 + 0.01), WINDOW))
  // 门头小雨棚。
  land.push(box(0.36, 0.06, 0.7, face + 0.16, 0.32 + 0.92, o.z + 0.3, TILE_DARK))
  // 信号桅：楼侧立一根高桅，一道横桁、一面三角旗与两颗信号球。
  const mx = o.x + 0.25,
    mz = o.z - o.d / 2 - 0.32
  land.push(
    pole(0.06, 0.08, 4.6, mx, 2.3, mz, PLASTER),
    box(0.06, 0.06, 1.2, mx, 3.95, mz, PLASTER),
    paint(new THREE.IcosahedronGeometry(0.11, 0).translate(mx, 3.7, mz - 0.5), 0x2b2b2b),
  )
  {
    // 三角旗（双面）：挂在桅顶，朝 +x 飘。
    const g = new THREE.BufferGeometry()
    const p = [mx, 4.55, mz, mx, 4.2, mz, mx + 0.6, 4.4, mz]
    g.setAttribute('position', new THREE.Float32BufferAttribute([...p, p[0]!, p[1]!, p[2]!, p[6]!, p[7]!, p[8]!, p[3]!, p[4]!, p[5]!], 3))
    land.push(paint(g, 0xd24c35))
  }
  // 台边：三根系缆桩、一盏路灯；台面：一摞货箱和两只桶。
  land.push(
    ...bollard(1.9, 0, -1.25),
    ...bollard(1.9, 0, 1.25),
    pole(0.05, 0.07, 2.0, 1.55, 1.0, 1.5, IRON),
    box(0.24, 0.3, 0.24, 1.55, 2.1, 1.5, 0xf2d58a),
    box(0.32, 0.06, 0.32, 1.55, 2.28, 1.5, IRON),
    crate(0.15, 0, -1.55, 0.6, 0x5f8a9a),
    crate(0.15, 0.6, -1.55, 0.52, 0xb68a4d),
    box(0.55, 0.55, 0.55, -0.55, 0.275, -1.6, 0xa76e47),
  )
  const end = 5.4
  const width = 2.0
  const water: THREE.BufferGeometry[] = jetty({
    start: QUAY_EDGE - 0.25,
    end,
    width,
    zc: 0,
    bents: [3.3, 4.45, end - 0.1],
    postAbove: 0.18,
  })
  // T 形头部：尽头横铺一段更宽的桥面，两端再加一对桩。
  const head = { x0: 4.62, x1: end, half: 1.65 }
  const headN = 2
  for (let i = 0; i < headN; i++) {
    const w = (head.x1 - head.x0) / headN
    for (const side of [-1, 1])
      water.push(
        box(w * 0.88, 0.08, head.half - width / 2, head.x0 + (i + 0.5) * w, DECK_TOP - 0.04, side * (width / 2 + (head.half - width / 2) / 2), i % 2 ? PLANK_B : PLANK_A),
      )
  }
  for (const side of [-1, 1]) {
    water.push(box(head.x1 - head.x0, 0.16, 0.14, (head.x0 + head.x1) / 2, DECK_TOP - 0.16, side * (head.half - 0.15), TIMBER))
    water.push(pole(0.1, 0.12, DECK_TOP + 0.18 - PILE_FOOT, end - 0.1, (DECK_TOP + 0.18 + PILE_FOOT) / 2, side * (head.half + 0.02), PILE))
  }
  // 轮胎护舷：栈桥两侧与 T 头两端。
  for (const [x, z, out] of [
    [3.88, -width / 2 - 0.13, -1],
    [3.88, width / 2 + 0.13, 1],
    [4.98, -head.half - 0.13, -1],
    [4.98, head.half + 0.13, 1],
  ] as const)
    water.push(tyre(x, -0.28, z, out))
  // 旋臂吊（T 头 +z 端）：圆座、立柱、斜伸的吊臂与拉索、吊钩与一只吊着的货网。
  const cx = 4.98,
    cz = 1.2
  const jib: [number, number, number] = [6.35, 3.05, 1.55]
  water.push(
    peg(0.3, 0.26, cx, DECK_TOP + 0.13, cz, 0x56736d, 8),
    pole(0.1, 0.13, 2.8, cx, DECK_TOP + 0.26 + 1.4, cz, 0xc7a542),
    box(0.4, 0.34, 0.36, cx - 0.12, DECK_TOP + 0.9, cz, 0x56736d),
    beam([cx, DECK_TOP + 1.2, cz], jib, 0.07, 0xc7a542),
    beam([cx, DECK_TOP + 2.95, cz], jib, 0.02, IRON),
    beam(jib, [jib[0], 1.35, jib[2]], 0.016, IRON),
    box(0.46, 0.34, 0.46, jib[0], 1.12, jib[2], 0x8e6d43),
  )
  // 港灯（T 头 -z 端）：白色短柱 + 绿灯罩（入港右舷灯）。
  water.push(
    peg(0.11, 1.1, end - 0.2, DECK_TOP + 0.55, -1.3, PLASTER, 5),
    peg(0.15, 0.08, end - 0.2, DECK_TOP + 1.12, -1.3, IRON, 5),
    peg(0.11, 0.26, end - 0.2, DECK_TOP + 1.29, -1.3, 0x4fd18b, 5),
    peg(0.15, 0.06, end - 0.2, DECK_TOP + 1.45, -1.3, IRON, 5),
    ...ladder(end + 0.04, 0.6),
    ...bollard(end - 0.3, DECK_TOP, -0.5),
  )
  return { land, water, end }
}

const BUILDERS = [pier, shipyard, portOffice] as const

/**
 * 码头一级：陆上部分（台面上的东西）在前、水上部分在后，`base.userData.dock` 给出
 * `{ landVertexCount, launch, deckY, quayEdge, waterline }`。footprint 只按陆上部分算。
 */
export function harborDock(stage: 0 | 1 | 2): TierModel {
  const { land, water, end } = BUILDERS[stage]()
  const landGeometry = merge(land)
  const landVertexCount = landGeometry.getAttribute('position').count
  const footprint = radius(landGeometry)
  const base = merge([landGeometry, ...water])
  base.userData.dock = {
    landVertexCount,
    launch: [end, 0, 0],
    deckY: DECK_TOP,
    quayEdge: QUAY_EDGE,
    waterline: WATERLINE,
  }
  return { base, head: null, headY: 0, muzzle: null, footprint }
}
