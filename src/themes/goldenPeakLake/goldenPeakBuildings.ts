import * as THREE from 'three'
import { type LowPolyModelContext, type Vec3 } from '../shared/lowPolyModelContext'
import { hashUnit } from '../shared/proceduralMath'

/**
 * 小镇与车站的建筑。参照因特拉肯、劳特布龙嫩、哈尔施塔特：
 *
 * - **木屋（chalet）**：伯尔尼高地式，山墙朝前，石砌/抹灰底层 + 木构上层，前脸一道挂满天竺葵的
 *   木阳台，深出檐的双坡屋顶下露出木山墙。
 * - **石墙屋（townhouse）**：哈尔施塔特式，窄而高的三层抹灰小楼，奶油、杏黄、粉、灰蓝，
 *   带色百叶窗，陡屋顶。
 * - **旅馆（hotel）**：湖边一两座大体量的四层老旅馆，长边朝湖，每层一道木阳台。
 * - **仓房（hut）**：深色原木小仓，石墩托起。
 *
 * 屋顶用两块板拼（不是实心三棱柱），出檐下的木山墙才露得出来。每栋的尺寸、墙色、屋顶色、
 * 百叶窗色都从种子里取，没有两栋一模一样。
 */

export interface BuildingKit {
  ctx: LowPolyModelContext
  /** 三棱柱：屋脊沿 x，底在 y=0，高 1、宽 1（`blackSandGeometry.gablePrism`）。 */
  gable: THREE.BufferGeometry
  cone: THREE.BufferGeometry
  boulder: THREE.BufferGeometry
}

export type HouseKind = 'chalet' | 'townhouse' | 'hotel' | 'hut'

const STUCCO = [0xf3ead2, 0xf2dcae, 0xeed6c8, 0xdfe5e2, 0xfbf7ee, 0xe9dcc0] as const
const PASTEL = [0xf2dcae, 0xeed1c3, 0xd8e2e2, 0xf3e7c9, 0xe4d2b3, 0xf7f1e4] as const
const WOOD = [0x6e4a33, 0x7d553a, 0x5d3e2c, 0x86603f] as const
const ROOF = [0x3f444b, 0x5b3a2b, 0x8a3b2b, 0x9d5236, 0x4b4440] as const
const SHUTTER = [0x3f6b4a, 0x8a3b2b, 0x5d3e2c, 0x45627a] as const
const STONE = 0xb4ad9c
const FLOWERS = [0xc8414f, 0xd9585e, 0xe58a3a, 0xd6475f] as const

function pick<T>(list: readonly T[], seed: number, salt: number): T {
  return list[Math.floor(hashUnit(seed, salt, 7.3) * list.length)]!
}

/** 粗略占地（世界单位，未旋转）：放房子时查平整与间距用。 */
export function houseFootprint(kind: HouseKind, seed: number): { w: number; d: number } {
  const k = hashUnit(seed, 1, 2.1)
  switch (kind) {
    case 'chalet':
      return { w: 5.2 + 1.4 * k, d: 4.8 + 1 * hashUnit(seed, 2, 2.1) }
    case 'townhouse':
      return { w: 4.4 + 0.9 * k, d: 5.6 + 1.2 * hashUnit(seed, 2, 2.1) }
    case 'hotel':
      return { w: 11 + 1.5 * k, d: 7.2 }
    case 'hut':
      return { w: 3.4 + 0.6 * k, d: 3.8 + 0.6 * hashUnit(seed, 2, 2.1) }
  }
}

/**
 * 双坡屋顶：两块板。`ridgeAlongZ` 为真时屋脊顺着进深（山墙朝 ±z）。`span` 是屋脊两侧的
 * 墙宽，`length` 是屋脊方向的墙长，`base` 是檐口高度，`rise` 是屋脊高出檐口多少。
 */
function roofSlabs(
  kit: BuildingKit,
  parent: THREE.Object3D,
  span: number,
  length: number,
  base: number,
  rise: number,
  overhang: number,
  color: number,
  ridgeAlongZ: boolean,
) {
  const half = span / 2 + overhang
  const pitch = Math.atan2(rise, span / 2)
  const slant = half / Math.cos(pitch)
  for (const side of [-1, 1]) {
    const across = (side * half) / 2
    const y = base + rise - (Math.tan(pitch) * half) / 2 + 0.12
    const tilt = -side * pitch
    if (ridgeAlongZ)
      kit.ctx.add(parent, kit.ctx.box, color, [across, y, 0], [slant + 0.1, 0.24, length + 2 * overhang], [0, 0, tilt])
    else
      kit.ctx.add(parent, kit.ctx.box, color, [0, y, across], [length + 2 * overhang, 0.24, slant + 0.1], [-tilt, 0, 0])
  }
}

/** 山墙三角（实心三棱柱）：屋脊顺着 z 时两端的三角朝 ±z。 */
function gableInfill(
  kit: BuildingKit,
  parent: THREE.Object3D,
  span: number,
  length: number,
  base: number,
  rise: number,
  color: number,
  ridgeAlongZ: boolean,
) {
  if (ridgeAlongZ)
    kit.ctx.add(parent, kit.gable, color, [0, base, 0], [length, rise, span], [0, Math.PI / 2, 0])
  else kit.ctx.add(parent, kit.gable, color, [0, base, 0], [length, rise, span])
}

/** 一扇窗：深色窗框 + 夜里亮的玻璃 + 两侧百叶。`face` 是墙面法向（+z 或 +x 方向）。 */
function windowAt(
  kit: BuildingKit,
  parent: THREE.Object3D,
  pos: Vec3,
  size: [number, number],
  face: 'z' | 'x',
  sign: number,
  shutter: number | null,
) {
  const [x, y, z] = pos
  const [w, h] = size
  const { ctx } = kit
  if (face === 'z') {
    ctx.add(parent, ctx.box, 0x3d352d, [x, y, z + sign * 0.04], [w + 0.2, h + 0.2, 0.1])
    ctx.add(parent, ctx.box, 0xffffff, [x, y, z + sign * 0.1], [w, h, 0.05], [0, 0, 0], ctx.glow)
    if (shutter !== null)
      for (const s of [-1, 1])
        ctx.add(parent, ctx.box, shutter, [x + s * (w / 2 + 0.3), y, z + sign * 0.08], [0.45, h + 0.1, 0.08])
  } else {
    ctx.add(parent, ctx.box, 0x3d352d, [x + sign * 0.04, y, z], [0.1, h + 0.2, w + 0.2])
    ctx.add(parent, ctx.box, 0xffffff, [x + sign * 0.1, y, z], [0.05, h, w], [0, 0, 0], ctx.glow)
    if (shutter !== null)
      for (const s of [-1, 1])
        ctx.add(parent, ctx.box, shutter, [x + sign * 0.08, y, z + s * (w / 2 + 0.3)], [0.08, h + 0.1, 0.45])
  }
}

/** 一溜花箱：红色天竺葵。 */
function flowerBox(kit: BuildingKit, parent: THREE.Object3D, x: number, y: number, z: number, length: number, seed: number) {
  const { ctx } = kit
  ctx.add(parent, ctx.box, 0x7b5638, [x, y, z], [length, 0.28, 0.36])
  const n = Math.max(2, Math.round(length / 0.32))
  for (let i = 0; i < n; i++)
    ctx.add(
      parent,
      ctx.sphere,
      pick(FLOWERS, seed + i, 3),
      [x - length / 2 + (i + 0.5) * (length / n), y + 0.22, z + 0.04],
      [0.2, 0.17, 0.2],
    )
}

/** 一栋房子：底在 (x, y, z)，正面朝局部 +z，绕 y 转 `rotation`。 */
export function buildHouse(
  kit: BuildingKit,
  parent: THREE.Object3D,
  kind: HouseKind,
  x: number,
  y: number,
  z: number,
  rotation: number,
  seed: number,
  /** 石基往下砌多深：坡地上的房子（山里的木屋）坐在一层高石基上，低的一侧露出石墙。 */
  plinth = 1.3,
) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  group.rotation.y = rotation
  parent.add(group)
  const { w, d } = houseFootprint(kind, seed)
  const { ctx } = kit
  const roof = pick(ROOF, seed, 1)
  const shutter = pick(SHUTTER, seed, 2)
  ctx.add(group, ctx.box, STONE, [0, 0.1 - (plinth + 0.2) / 2, 0], [w + 0.5, plinth + 0.2, d + 0.5])

  if (kind === 'chalet') {
    const wood = pick(WOOD, seed, 4)
    const base = pick(STUCCO, seed, 5)
    const stoneBase = hashUnit(seed, 6, 1) < 0.35
    const g = 2.4,
      u = 2.3,
      rise = 2.2 + 0.5 * hashUnit(seed, 7, 1)
    ctx.add(group, ctx.box, stoneBase ? 0xc9c1ad : base, [0, 0.1 + g / 2, 0], [w, g, d])
    ctx.add(group, ctx.box, wood, [0, 0.1 + g + u / 2, 0], [w, u, d])
    const eave = 0.1 + g + u
    gableInfill(kit, group, w, d, eave, rise, wood, true)
    roofSlabs(kit, group, w, d, eave, rise, 0.9, roof, true)
    // 前脸：阳台挂满花，上下各两三扇窗，山墙上一扇小窗。
    const cols = w > 6.6 ? [-w / 3.2, 0, w / 3.2] : [-w / 4.4, w / 4.4]
    for (const cx of cols) {
      windowAt(kit, group, [cx, 1.5, d / 2], [0.85, 1.05], 'z', 1, shutter)
      windowAt(kit, group, [cx, 3.65, d / 2], [0.8, 0.95], 'z', 1, null)
    }
    windowAt(kit, group, [0, eave + rise * 0.38, d / 2 + 0.02], [0.6, 0.7], 'z', 1, null)
    ctx.add(group, ctx.box, 0x8f6a46, [0, eave - u + 0.1, d / 2 + 0.6], [w - 0.4, 0.16, 1.1])
    ctx.add(group, ctx.box, wood, [0, eave - u + 0.7, d / 2 + 1.12], [w - 0.4, 0.9, 0.1])
    flowerBox(kit, group, 0, eave - u + 1.25, d / 2 + 1.2, w - 0.8, seed)
    // 侧面：窗与门。
    for (const s of [-1, 1]) windowAt(kit, group, [s * (w / 2), 1.5, d * 0.15], [0.8, 1], 'x', s, shutter)
    ctx.add(group, ctx.box, 0x4a3628, [w / 2 + 0.05, 1.1, -d * 0.22], [0.1, 1.9, 1])
    ctx.add(group, ctx.box, 0x77706a, [w * 0.22, eave + rise * 0.75, -d * 0.2], [0.55, 1.6, 0.55])
    // 背面：两层各两扇窗（从任何方向看都是住人的房子）。
    for (const cx of [-w / 4.4, w / 4.4]) {
      windowAt(kit, group, [cx, 1.5, -d / 2], [0.8, 1], 'z', -1, shutter)
      windowAt(kit, group, [cx, 3.65, -d / 2], [0.75, 0.9], 'z', -1, null)
    }
    return group
  }

  if (kind === 'townhouse') {
    const wall = pick(PASTEL, seed, 4)
    const h = 3 * 2.3,
      rise = 3 + 0.6 * hashUnit(seed, 7, 1)
    ctx.add(group, ctx.box, wall, [0, 0.1 + h / 2, 0], [w, h, d])
    // 底层一道深色墙裙。
    ctx.add(group, ctx.box, 0xb8ae9a, [0, 0.55, 0], [w + 0.06, 0.9, d + 0.06])
    gableInfill(kit, group, w, d, 0.1 + h, rise, wall, true)
    roofSlabs(kit, group, w, d, 0.1 + h, rise, 0.55, roof, true)
    for (let f = 0; f < 3; f++)
      for (const cx of [-w / 4.2, w / 4.2]) {
        if (f === 0 && cx < 0) continue
        windowAt(kit, group, [cx, 1.4 + f * 2.3, d / 2], [0.7, 1.05], 'z', 1, shutter)
      }
    ctx.add(group, ctx.box, 0x4a3628, [-w / 4.2, 1.15, d / 2 + 0.05], [0.95, 1.95, 0.1])
    windowAt(kit, group, [0, 0.1 + h + rise * 0.35, d / 2 + 0.02], [0.55, 0.65], 'z', 1, null)
    if (hashUnit(seed, 8, 1) < 0.6) flowerBox(kit, group, w / 4.2, 3.1, d / 2 + 0.25, 1.1, seed)
    for (const s of [-1, 1])
      for (let f = 1; f < 3; f++) windowAt(kit, group, [s * (w / 2), 1.4 + f * 2.3, 0], [0.7, 1], 'x', s, shutter)
    for (let f = 0; f < 3; f++)
      for (const cx of [-w / 4.2, w / 4.2]) windowAt(kit, group, [cx, 1.4 + f * 2.3, -d / 2], [0.7, 1.05], 'z', -1, shutter)
    return group
  }

  if (kind === 'hotel') {
    const wall = pick([0xf6efdc, 0xf0e2c0, 0xfbf8f0] as const, seed, 4)
    const h = 4 * 2.4,
      rise = 3.2
    ctx.add(group, ctx.box, wall, [0, 0.1 + h / 2, 0], [w, h, d])
    ctx.add(group, ctx.box, 0xc9bfa8, [0, 0.7, 0], [w + 0.06, 1.2, d + 0.06])
    gableInfill(kit, group, d, w, 0.1 + h, rise, wall, false)
    roofSlabs(kit, group, d, w, 0.1 + h, rise, 0.9, pick([0x8a3b2b, 0x6b3a2a, 0x3f444b] as const, seed, 1), false)
    const cols = [-4, -2.4, -0.8, 0.8, 2.4, 4].map((c) => (c * w) / 11)
    for (let f = 0; f < 4; f++)
      for (const cx of cols) windowAt(kit, group, [cx, 1.4 + f * 2.4, d / 2], [0.75, 1.15], 'z', 1, f === 0 ? null : shutter)
    // 二到四层通长木阳台。
    for (let f = 1; f < 4; f++) {
      const by = 0.4 + f * 2.4
      ctx.add(group, ctx.box, 0x7d553a, [0, by, d / 2 + 0.55], [w - 0.6, 0.16, 1.1])
      ctx.add(group, ctx.box, 0x7d553a, [0, by + 0.5, d / 2 + 1.08], [w - 0.6, 0.75, 0.08])
      if (f === 1) flowerBox(kit, group, 0, by + 1, d / 2 + 1.15, w - 1.2, seed + f)
    }
    // 店招挂在檐下的山花上，不在屋面上（屋面上两扇老虎窗加一块招牌会读成一张脸）。
    ctx.add(group, ctx.box, 0x6b3a2a, [0, 0.1 + h - 0.45, d / 2 + 0.06], [w * 0.42, 0.6, 0.08])
    ctx.add(group, ctx.box, 0xe8c76a, [0, 0.1 + h - 0.45, d / 2 + 0.11], [w * 0.36, 0.3, 0.04])
    return group
  }

  // hut：原木小仓，石墩托着。
  const wood = pick([0x5a3b28, 0x4d3424, 0x664430] as const, seed, 4)
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) ctx.add(group, ctx.box, 0x9d968a, [sx * (w / 2 - 0.3), 0.25, sz * (d / 2 - 0.3)], [0.6, 0.7, 0.6])
  ctx.add(group, ctx.box, wood, [0, 0.6 + 1.2, 0], [w, 2.4, d])
  gableInfill(kit, group, w, d, 3, 1.6, wood, true)
  roofSlabs(kit, group, w, d, 3, 1.6, 0.5, pick([0x6d6a66, 0x5b3a2b] as const, seed, 1), true)
  ctx.add(group, ctx.box, 0x3a2a1f, [0, 1.6, d / 2 + 0.05], [1.2, 1.7, 0.1])
  return group
}

/**
 * 瑞士山地车站（火车站兼索道谷底站），参照格林德瓦、文根一带的老站房：
 * 抹灰底层 + 木构二层，深出檐的红褐色大屋顶；屋脊正中一座小钟楼挂瑞士旗；朝镇子的一面
 * 一座带圆钟的十字山墙，朝轨道的一面同样一座山墙，缆车从它的大洞口进站；绿百叶、花箱、站牌。
 * 局部 x 顺着轨道，+z 朝镇子（开局镜头那面）。`cableHeight` 是缆线进站的高度（相对底面）。
 */
export function buildSwissStation(
  kit: BuildingKit,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  rotation: number,
  cableHeight: number,
) {
  const { ctx } = kit
  const group = new THREE.Group()
  group.position.set(x, y, z)
  group.rotation.y = rotation
  parent.add(group)
  const L = 14,
    D = 7.4,
    g = 3.3,
    u = 2.7,
    eave = 0.3 + g + u,
    rise = 3.2
  const wall = 0xf1e6c8,
    wood = 0x7a4e30,
    roof = 0x7a3326,
    shutter = 0x3f6b4a
  // 石砌基座：往下埋到坡里（站在台地边上，前半截是一段石墙）。
  ctx.add(group, ctx.box, 0xa8a090, [0, -1.4, 0], [L + 1, 3.6, D + 1])
  ctx.add(group, ctx.box, 0xc4bca8, [0, 0.38, 0], [L + 1.2, 0.2, D + 1.2])
  ctx.add(group, ctx.box, wall, [0, 0.3 + g / 2, 0], [L, g, D])
  ctx.add(group, ctx.box, wood, [0, 0.3 + g + u / 2, 0], [L, u, D])
  gableInfill(kit, group, D, L, eave, rise, wood, false)
  roofSlabs(kit, group, D, L, eave, rise, 1.4, roof, false)
  // 两端山墙上的小窗。
  for (const s of [-1, 1]) windowAt(kit, group, [s * (L / 2), eave + 1, 0], [0.8, 0.9], 'x', s, null)
  // 长边：底层高窗配绿百叶，二层小窗，二层窗下花箱。
  for (const side of [-1, 1]) {
    for (const cx of [-5.2, -2.6, 2.6, 5.2]) {
      windowAt(kit, group, [cx, 1.9, (side * D) / 2], [0.95, 1.7], 'z', side, shutter)
      windowAt(kit, group, [cx, 0.3 + g + 1.3, (side * D) / 2], [0.85, 1], 'z', side, null)
      flowerBox(kit, group, cx, 0.3 + g + 0.45, (side * D) / 2 + side * 0.25, 1.3, cx * 7 + side)
    }
    // 站牌：白底深框，挂在一层窗上方。
    ctx.add(group, ctx.box, 0x2f3438, [0, 0.3 + g - 0.25, (side * D) / 2 + side * 0.08], [4.4, 0.75, 0.1])
    ctx.add(group, ctx.box, 0xf7f4ea, [0, 0.3 + g - 0.25, (side * D) / 2 + side * 0.14], [4.1, 0.5, 0.06])
  }
  // 十字山墙：朝镇子一面带圆钟；朝轨道一面是缆车进站的大洞口。
  for (const side of [-1, 1]) {
    const cz = (side * D) / 2 + side * 0.9
    const front = new THREE.Group()
    front.position.set(0, 0, cz)
    group.add(front)
    ctx.add(front, ctx.box, wood, [0, eave + 0.4, 0], [5, 2.2, 2])
    gableInfill(kit, front, 5, 2, eave + 1.5, 2.4, wood, true)
    roofSlabs(kit, front, 5, 2.6, eave + 1.5, 2.4, 0.5, roof, true)
    if (side > 0) {
      ctx.add(front, ctx.cylinder, 0xf7f4ea, [0, eave + 1.9, 1.02], [0.85, 0.12, 0.85], [Math.PI / 2, 0, 0])
      ctx.add(front, ctx.box, 0x24262a, [0, eave + 2.15, 1.12], [0.08, 0.6, 0.04])
      ctx.add(front, ctx.box, 0x24262a, [0.18, eave + 1.9, 1.12], [0.42, 0.07, 0.04], [0, 0, 0.3])
      windowAt(kit, front, [0, eave + 0.3, 1], [1.6, 0.9], 'z', 1, null)
    } else {
      // 缆车进出的大洞口，对着缆线的高度。
      ctx.add(front, ctx.box, 0x22272a, [0, cableHeight - 0.2, -1.03], [3.2, 2.6, 0.12])
    }
  }
  // 屋脊正中的小钟楼 + 瑞士旗。
  const ridge = eave + rise
  ctx.add(group, ctx.box, 0xf7f4ea, [0, ridge + 0.6, 0], [1.4, 1.8, 1.4])
  ctx.add(group, ctx.box, 0x3d352d, [0, ridge + 0.8, 0.72], [0.5, 0.8, 0.05])
  ctx.add(group, kit.cone, roof, [0, ridge + 2.4, 0], [1.25, 1.9, 1.25], [0, Math.PI / 4, 0])
  ctx.add(group, ctx.box, 0x3d3a36, [0, ridge + 4.2, 0], [0.08, 1.8, 0.08])
  ctx.add(group, ctx.box, 0xd52b1e, [0.55, ridge + 4.7, 0], [1, 0.7, 0.05])
  ctx.add(group, ctx.box, 0xffffff, [0.55, ridge + 4.7, 0.03], [0.55, 0.15, 0.03])
  ctx.add(group, ctx.box, 0xffffff, [0.55, ridge + 4.7, 0.03], [0.15, 0.55, 0.03])
  // 两侧烟囱。
  for (const s of [-1, 1]) ctx.add(group, ctx.box, 0x77706a, [s * 4.4, ridge - 0.6, -1.2], [0.6, 1.8, 0.6])
  // 门前的花槽与长椅。
  for (const s of [-1, 1]) {
    ctx.add(group, ctx.box, 0x8a7a62, [s * 1.6, 0.75, D / 2 + 0.7], [1.1, 0.5, 0.6])
    for (let i = 0; i < 3; i++)
      ctx.add(group, ctx.sphere, pick(FLOWERS, i, s + 3), [s * 1.6 - 0.35 + i * 0.35, 1.1, D / 2 + 0.7], [0.24, 0.2, 0.24])
  }
  ctx.add(group, ctx.box, 0x4a3628, [0, 1.45, D / 2 + 0.05], [1.4, 2.3, 0.1])
  return group
}

/**
 * 月台雨棚：木柱 + 斜撑 + 一溜坡顶；柱间长椅与路灯。`length` 顺着轨道（局部 x）。
 */
export function buildPlatformCanopy(kit: BuildingKit, parent: THREE.Object3D, length: number) {
  const { ctx } = kit
  const wood = 0x6e4a33
  ctx.add(parent, ctx.box, 0xcfc6ae, [0, 0.25, 0], [length + 2, 0.5, 3])
  ctx.add(parent, ctx.box, 0xe9e2cc, [0, 0.52, -1.35], [length + 2, 0.06, 0.25])
  const posts = Math.round(length / 4)
  for (let i = 0; i <= posts; i++) {
    const px = -length / 2 + (i * length) / posts
    ctx.add(parent, ctx.box, wood, [px, 2.1, 0.7], [0.26, 3.2, 0.26])
    ctx.add(parent, ctx.box, wood, [px, 3.35, 0.15], [0.14, 0.14, 1.6], [0.6, 0, 0])
    if (i < posts && i % 2 === 0) {
      ctx.add(parent, ctx.box, 0x7d553a, [px + length / posts / 2, 0.85, 0.9], [1.6, 0.12, 0.5])
      ctx.add(parent, ctx.box, 0x7d553a, [px + length / posts / 2, 1.15, 1.12], [1.6, 0.5, 0.08])
    }
  }
  ctx.add(parent, ctx.box, wood, [0, 3.7, 0.7], [length + 0.4, 0.22, 0.3])
  ctx.add(parent, ctx.box, 0x7a3326, [0, 3.95, 0.1], [length + 1.4, 0.18, 3.6], [-0.12, 0, 0])
  for (const px of [-length / 2 - 0.6, length / 2 + 0.6]) {
    ctx.add(parent, ctx.box, 0x2f3438, [px, 1.7, 0.9], [0.1, 2.6, 0.1])
    ctx.add(parent, ctx.box, 0xffffff, [px, 3.05, 0.9], [0.35, 0.4, 0.35], [0, 0, 0], ctx.glow)
  }
}

/**
 * 就地取材的干砌石：一块扁方的石头，长短、高低、色、朝向各不相同；挨着摆成一道矮墙，
 * 读出来是"一块块石头垒的"，不是一排浇出来的水泥条。
 */
export function fieldStone(
  kit: BuildingKit,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  size: number,
  rotation: number,
  seed: number,
) {
  kit.ctx.add(
    parent,
    kit.ctx.box,
    pick([0xbab29e, 0xa9a18e, 0xc4bca8, 0x9d9787, 0xb1aa97] as const, seed, 9),
    [x, y, z],
    [size * (1.1 + 0.6 * hashUnit(seed, 1, 4)), size * (0.5 + 0.2 * hashUnit(seed, 2, 4)), size * 0.75],
    [(hashUnit(seed, 5, 4) - 0.5) * 0.12, rotation + (hashUnit(seed, 3, 4) - 0.5) * 0.18, (hashUnit(seed, 6, 4) - 0.5) * 0.14],
  )
}
