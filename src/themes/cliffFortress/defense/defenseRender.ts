import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { CANNON, ENEMIES, LANES, type EnemyKind, type PadDef } from './defenseData'
import { PADS } from './defensePads'
import { enemyPose, lanePose, laneLength, type DefenseEvent, type DefenseSim } from './defenseSim'
import { GROUND_Y } from '../cliffFortressLand'

/**
 * 海防塔防的渲染层：只读 `DefenseSim`，不回写。
 *
 * 绘制次数很省：每种敌人一个实例化批次、炮弹一批、航线虚线一批、特效点云一批，
 * 炮位与工事各自是少量固定网格（8 个炮位）。粒子保持细圆点（~4px），不做拖尾和光晕。
 */

const MAX_ENEMIES = 80
const MAX_SHELLS = 64
const MAX_FX = 600
const WATER_Y = 0

function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  const normal = g.getAttribute('normal')
  const colour = new THREE.Color(hex)
  const colors = new Float32Array(normal.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < normal.count; i++) {
    const ny = normal.getY(i)
    c.copy(colour).multiplyScalar(ny > 0.6 ? 1.1 : ny < -0.6 ? 0.65 : 0.95)
    colors.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  hex: number,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(x, y, z)
  return paint(g, hex)
}

/** 一个绕 y 转 `yaw`、再平移的盒子（`box` 的带转角版）。 */
function boxYaw(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  hex: number,
  yaw: number,
  roll = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  if (roll) g.rotateX(roll)
  g.rotateY(yaw)
  g.translate(x, y, z)
  return paint(g, hex)
}

/** 沿 +x 放倒的圆柱（`top` 半径在 +x 端），中心在 (x, y, z)。 */
function barrel(
  top: number,
  bottom: number,
  length: number,
  x: number,
  y: number,
  z: number,
  hex: number,
  segments = 8,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(top, bottom, length, segments)
  g.rotateZ(-Math.PI / 2)
  g.translate(x, y, z)
  return paint(g, hex)
}

/** 竖直的细圆柱（桅杆、旗杆）。 */
function pole(
  top: number,
  bottom: number,
  height: number,
  x: number,
  y: number,
  z: number,
  hex: number,
): THREE.BufferGeometry {
  return paint(new THREE.CylinderGeometry(top, bottom, height, 6).translate(x, y, z), hex)
}

interface HullStation {
  /** 沿船长的位置（船尾 0 → 船首 1）。 */
  u: number
  /** 半宽（相对半船宽）。 */
  w: number
  /** 船舷顶高。 */
  sheer: number
  /** 船底（龙骨）高。 */
  keel: number
}

/**
 * 放样船壳：每个站位一圈 9 个点——内舷墙底（甲板）→ 内舷墙顶 → 外舷顶 → 舭部 → 龙骨 →
 * 另一侧对称——相邻站位连成四边形，船尾一块艉板封口，船首站位收成一点并上翘。
 * 这样船舷是有厚度的一圈矮墙（从上往下看能读出"船里"），甲板、舷顶、船身、船底分别上色。
 */
function hullGeometry(
  L: number,
  halfBeam: number,
  stations: readonly HullStation[],
  bulwark: number,
  colours: { hull: number; bottom: number; trim: number; deck: number; inner: number },
): THREE.BufferGeometry {
  const t = 0.08
  const ring = (s: HullStation): [number, number, number][] => {
    const x = (s.u - 0.5) * L
    const w = s.w * halfBeam
    const wi = Math.max(0, w - t)
    const deck = s.sheer - bulwark
    const chine = s.keel + (deck - s.keel) * 0.45
    return [
      [x, deck, -wi],
      [x, s.sheer, -wi],
      [x, s.sheer, -w],
      [x, chine, -w * 0.82],
      [x, s.keel, 0],
      [x, chine, w * 0.82],
      [x, s.sheer, w],
      [x, s.sheer, wi],
      [x, deck, wi],
    ]
  }
  // 每段（第 j 点 → 第 j+1 点）的颜色：内舷墙、舷顶、船身、船底、船底、船身、舷顶、内舷墙、甲板。
  const segColour = [
    colours.inner,
    colours.trim,
    colours.hull,
    colours.bottom,
    colours.bottom,
    colours.hull,
    colours.trim,
    colours.inner,
    colours.deck,
  ].map((hex) => new THREE.Color(hex))
  const positions: number[] = []
  const colors: number[] = []
  const tri = (a: number[], b: number[], c: number[], colour: THREE.Color) => {
    positions.push(...a, ...b, ...c)
    // 按面朝向打一点明暗（与 `paint` 同一套）。
    const n = new THREE.Vector3()
      .subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a))
      .cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a)))
      .normalize()
    const k = n.y > 0.6 ? 1.1 : n.y < -0.6 ? 0.65 : 0.95
    for (let i = 0; i < 3; i++) colors.push(colour.r * k, colour.g * k, colour.b * k)
  }
  const rings = stations.map(ring)
  for (let i = 0; i < rings.length - 1; i++) {
    const A = rings[i]!,
      B = rings[i + 1]!
    for (let j = 0; j < 9; j++) {
      const j2 = (j + 1) % 9
      tri(A[j]!, B[j2]!, A[j2]!, segColour[j]!)
      tri(A[j]!, B[j]!, B[j2]!, segColour[j]!)
    }
  }
  // 艉板：船尾那一圈封口（凹多边形，用 ShapeUtils 三角化），朝 -x。
  const stern = rings[0]!
  const contour = stern.map(([, y, z]) => new THREE.Vector2(z, y))
  const sternColour = new THREE.Color(colours.hull)
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
    const pa = stern[a!]!,
      pb = stern[b!]!,
      pc = stern[c!]!
    // 法向要朝 -x：(b-a)×(c-a) 的 x 分量为负。
    const cross = (pb[2] - pa[2]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[2] - pa[2])
    if (cross < 0) tri(pa, pb, pc, sternColour)
    else tri(pa, pc, pb, sternColour)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

/** 骷髅旗：黑旗面，两面各一块白"头骨"与两根交叉的"骨头"（比旗面厚，两面都凸出，不共面）。 */
function jollyRoger(x: number, top: number, size: number, parts: THREE.BufferGeometry[]): void {
  // 旗面在 xy 平面里、从桅杆往船尾（-x）飘。
  const w = size * 1.4,
    h = size
  const cx = x - w / 2 - 0.04
  parts.push(box(w, h, 0.04, cx, top - h / 2, 0, 0x16161a))
  parts.push(box(h * 0.28, h * 0.3, 0.09, cx, top - h * 0.36, 0, 0xf1ead8))
  for (const roll of [0.7, -0.7])
    parts.push(boxYaw(0.08, h * 0.08, h * 0.55, cx, top - h * 0.68, 0, 0xf1ead8, Math.PI / 2, roll))
}

/**
 * 海盗船，沿 +x 朝前（实例化绘制，顶点色合并成一块几何）。
 *
 * - **划艇**：上翘的尖船首、有厚度的船舷、两条横坐板与两支斜伸的桨，船中一根短桅挂骷髅旗。
 * - **武装渔船**：更深的船壳、船尾一间带斜顶的舱室、船中主桅挂一面横帆、桅顶骷髅旗、
 *   船首一门前甲板炮（炮管朝 +x）、两舷各一门侧炮从舷墙探出，船首一根斜桅。
 */
export function boatGeometry(kind: EnemyKind): THREE.BufferGeometry {
  const def = ENEMIES[kind]
  const L = def.length
  const parts: THREE.BufferGeometry[] = []
  if (kind === 'skiff') {
    const halfBeam = L * 0.2
    parts.push(
      hullGeometry(
        L,
        halfBeam,
        [
          { u: 0, w: 0.78, sheer: 0.62, keel: 0.02 },
          { u: 0.22, w: 1, sheer: 0.52, keel: -0.14 },
          { u: 0.6, w: 0.95, sheer: 0.54, keel: -0.14 },
          { u: 0.84, w: 0.58, sheer: 0.68, keel: -0.02 },
          { u: 1.02, w: 0, sheer: 1.0, keel: 0.36 },
        ],
        0.22,
        { hull: 0x4a3326, bottom: 0x2a1d16, trim: 0xb4452c, deck: 0x9a7048, inner: 0x6a4a32 },
      ),
    )
    // 横坐板与桨。
    for (const u of [0.3, 0.58])
      parts.push(box(0.22, 0.08, halfBeam * 1.8, (u - 0.5) * L, 0.36, 0, 0x7a5638))
    for (const side of [-1, 1])
      parts.push(
        boxYaw(
          0.08,
          0.06,
          1.3,
          -0.05,
          0.42,
          side * (halfBeam + 0.5),
          0xc8a273,
          side * 0.35,
          side * 0.25,
        ),
      )
    // 短桅与骷髅旗。
    const mastX = L * 0.06
    parts.push(pole(0.05, 0.06, 1.7, mastX, 1.2, 0, 0x2b2b2b))
    jollyRoger(mastX, 2.0, 0.42, parts)
  } else {
    const halfBeam = L * 0.19
    parts.push(
      hullGeometry(
        L,
        halfBeam,
        [
          { u: 0, w: 0.82, sheer: 0.95, keel: 0.0 },
          { u: 0.2, w: 1, sheer: 0.82, keel: -0.24 },
          { u: 0.62, w: 0.96, sheer: 0.82, keel: -0.24 },
          { u: 0.86, w: 0.6, sheer: 0.98, keel: -0.08 },
          { u: 1.03, w: 0, sheer: 1.38, keel: 0.4 },
        ],
        0.3,
        { hull: 0x3a3f46, bottom: 0x24201c, trim: 0xc9a24a, deck: 0x8f6a46, inner: 0x5a4a3c },
      ),
    )
    // 船尾舱室：深红墙、暗色斜顶、一扇小窗。
    const cabinX = -L * 0.3
    parts.push(box(L * 0.24, 0.85, halfBeam * 1.5, cabinX, 1.05, 0, 0x8a2b22))
    const roof = new THREE.CylinderGeometry(0.01, halfBeam * 1.05, 0.4, 4, 1)
    roof.rotateY(Math.PI / 4)
    roof.scale((L * 0.28) / (halfBeam * 1.48), 1, 1.08)
    roof.translate(cabinX, 1.67, 0)
    parts.push(paint(roof, 0x3b3029))
    parts.push(box(0.06, 0.24, 0.3, cabinX + L * 0.12 + 0.02, 1.15, 0, 0xf2d27a))
    // 主桅、横帆、桅顶骷髅旗。
    const mastX = L * 0.02
    parts.push(pole(0.07, 0.09, 3.2, mastX, 2.1, 0, 0x2b2b2b))
    parts.push(box(0.12, 0.08, halfBeam * 2.6, mastX, 3.05, 0, 0x4a3326))
    parts.push(box(0.08, 1.35, halfBeam * 2.3, mastX + 0.12, 2.32, 0, 0xd8c8a2))
    jollyRoger(mastX, 3.7, 0.5, parts)
    // 船首斜桅。
    const bowsprit = new THREE.CylinderGeometry(0.04, 0.06, 1.3, 5)
    bowsprit.rotateZ(-Math.PI / 2 + 0.35)
    bowsprit.translate(L * 0.5 + 0.35, 1.45, 0)
    parts.push(paint(bowsprit, 0x4a3326))
    // 前甲板炮：小炮架 + 朝 +x 的炮管。
    const gunX = L * 0.24
    parts.push(box(0.6, 0.28, 0.6, gunX, 0.66, 0, 0x5a3e28))
    parts.push(barrel(0.12, 0.17, 1.15, gunX + 0.35, 0.92, 0, 0x1f2125))
    // 舷侧炮：两舷各一门，从舷墙探出半截。
    for (const side of [-1, 1]) {
      const g = new THREE.CylinderGeometry(0.1, 0.13, 0.7, 6)
      g.rotateX((side * Math.PI) / 2)
      g.translate(-0.6, 0.66, side * (halfBeam - 0.05))
      parts.push(paint(g, 0x1f2125))
    }
  }
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

/**
 * 岸防炮的炮台底座（静止）：外扩的石基、石砌炮台身、顶沿压顶与一圈矮护墙垛，
 * 顶面高 1.7（炮头坐在这里）。
 */
export function towerBaseGeometry(): THREE.BufferGeometry {
  const parts = [
    paint(new THREE.CylinderGeometry(2.0, 2.2, 0.4, 8).translate(0, 0.2, 0), 0x9a8668),
    paint(new THREE.CylinderGeometry(1.7, 1.85, 1.1, 8).translate(0, 0.95, 0), 0xd6c29c),
    paint(new THREE.CylinderGeometry(1.9, 1.78, 0.2, 8).translate(0, 1.6, 0), 0xe4d4b2),
  ]
  // 护墙垛：8 块，落在八棱柱的顶点角上，前方炮管从垛间扫过（炮管高 2.55，垛顶 2.12）。
  for (let k = 0; k < 8; k++) {
    const theta = (Math.PI * 2 * k) / 8 + Math.PI / 8
    parts.push(
      boxYaw(0.62, 0.42, 0.3, 1.6 * Math.sin(theta), 1.91, 1.6 * Math.cos(theta), 0xc9b58f, theta),
    )
  }
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

/**
 * 炮头沿 +x 朝前，绕 y 转：铁转盘、木炮架两侧板、锥形炮管带炮口箍与炮尾、
 * 前倾的炮盾（两翼后掠）和盾顶一道红条。
 */
export function towerHeadGeometry(): THREE.BufferGeometry {
  const parts = [
    paint(new THREE.CylinderGeometry(1.15, 1.25, 0.32, 8).translate(0, 0.16, 0), 0x4a4f57),
    box(1.5, 0.62, 0.18, 0, 0.62, 0.42, 0x6b4a2f),
    box(1.5, 0.62, 0.18, 0, 0.62, -0.42, 0x6b4a2f),
    barrel(0.2, 0.3, 2.7, 1.15, 0.85, 0, 0x2d3036),
    barrel(0.3, 0.3, 0.24, 2.4, 0.85, 0, 0x1a1c20),
    barrel(0.34, 0.34, 0.36, -0.3, 0.85, 0, 0x1f2125),
    box(0.16, 1.0, 1.5, 0.6, 1.0, 0, 0x5d6670),
    box(0.2, 0.14, 1.52, 0.6, 1.55, 0, 0x8a2b22),
  ]
  for (const side of [-1, 1])
    parts.push(boxYaw(0.7, 0.85, 0.14, 0.32, 0.95, side * 0.86, 0x5d6670, side * 0.6))
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

/**
 * 炮位地面贴花：六边形描边 + 淡填充（顶点色带透明度，填充中心更淡）。颜色与整体透明度
 * 由状态材质给，几何只管形状。平放在 y = 0，摆的时候抬高一点，再加 polygonOffset。
 */
function padDecalGeometry(radius: number, rim: number): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const corner = (r: number, k: number) => {
    const a = (Math.PI / 3) * k
    return [r * Math.sin(a), 0, r * Math.cos(a)]
  }
  const push = (p: number[], alpha: number) => {
    positions.push(...p)
    colors.push(1, 1, 1, alpha)
  }
  const inner = radius - rim
  const tick = inner - 0.32
  for (let k = 0; k < 6; k++) {
    const a0 = corner(radius, k),
      a1 = corner(radius, k + 1),
      b0 = corner(inner, k),
      b1 = corner(inner, k + 1)
    // 描边（逆时针朝上，法向 +y）。
    push(a0, 1)
    push(a1, 1)
    push(b0, 1)
    push(b0, 1)
    push(a1, 1)
    push(b1, 1)
    // 填充：中心几乎透明，往外渐浓。
    push([0, 0, 0], 0.08)
    push(b0, 0.38)
    push(b1, 0.38)
    // 角上一道内描边短线，让六边形更像"刻在地上的工位"。
    const c0 = corner(tick, k)
    const c1 = corner(tick - 0.16, k)
    const side = [Math.cos((Math.PI / 3) * k) * 0.06, 0, -Math.sin((Math.PI / 3) * k) * 0.06]
    const p = [c0[0]! + side[0]!, 0, c0[2]! + side[2]!],
      q = [c0[0]! - side[0]!, 0, c0[2]! - side[2]!],
      r = [c1[0]! + side[0]!, 0, c1[2]! + side[2]!],
      s = [c1[0]! - side[0]!, 0, c1[2]! - side[2]!]
    push(p, 0.8)
    push(q, 0.8)
    push(r, 0.8)
    push(r, 0.8)
    push(q, 0.8)
    push(s, 0.8)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  g.computeVertexNormals()
  return g
}

/** 航线上一小段虚线：沿 +x 的细长短划，平放在水面上。 */
function laneDashGeometry(length: number, width: number): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(length, width).rotateX(-Math.PI / 2)
}

/** 炮位贴花：外接半径、描边宽、比台面抬高多少（局部单位，随炮位 scale 缩放）。 */
export const PAD_DECAL = { radius: 2.6, rim: 0.22, lift: 0.1 } as const

/** 航线虚线：短划长、宽、间距（弧长等距）与透明度。 */
export const LANE_DASH = { length: 0.75, width: 0.12, spacing: 1.5, opacity: 0.3 } as const

/** 航线虚线每一划的位置与朝向（沿航向），起点留 4、终点留 3 给登陆环。 */
export function laneDashes(): { x: number; z: number; yaw: number }[] {
  const out: { x: number; z: number; yaw: number }[] = []
  for (const lane of LANES) {
    const end = laneLength(lane.id) - 3
    for (let s = 4; s < end; s += LANE_DASH.spacing) {
      const p = lanePose(lane.id, s)
      out.push({ x: p.x, z: p.z, yaw: Math.atan2(-p.dz, p.dx) })
    }
  }
  return out
}

function ruinGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const rocks = [
    [-0.9, 0.5, 0.2, 0.8],
    [0.7, 0.4, -0.6, 0.7],
    [0.1, 0.35, 0.9, 0.6],
    [0.4, 0.8, 0.1, 0.5],
  ] as const
  rocks.forEach(([x, y, z, r], i) => {
    const g = new THREE.DodecahedronGeometry(r, 0)
    g.scale(1, 0.7, 1)
    g.rotateY(i * 1.3)
    g.translate(x, y, z)
    parts.push(paint(g, i % 2 ? 0x4a4a46 : 0x66625a))
  })
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

interface TowerNode {
  group: THREE.Group
  head: THREE.Mesh
  ruin: THREE.Mesh
  bar: THREE.Mesh
  padPlate: THREE.Mesh
  base: THREE.Mesh
}

interface Fx {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  max: number
  r: number
  g: number
  b: number
}

export interface DefenseRenderer {
  root: THREE.Group
  /** `extra`：距上一次逻辑步过去的游戏秒数（外推用）；`dt`：本帧游戏秒数（特效用）。 */
  update(
    sim: DefenseSim,
    extra: number,
    dt: number,
    selectedPad: string | null,
    armed: boolean,
  ): void
  pushEvents(events: readonly DefenseEvent[]): void
  dispose(): void
}

export function createDefenseRenderer(): DefenseRenderer {
  const root = new THREE.Group()
  root.name = '海防塔防'
  const disposables: { dispose(): void }[] = []
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item)
    return item
  }

  const vertexMat = track(
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }),
  )

  // ---- 航线：沿线一条细虚线（顺航向的短划，弧长等距），终点一个细双环 ----
  const dotGeo = track(laneDashGeometry(LANE_DASH.length, LANE_DASH.width))
  const dotMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffe7c2,
      transparent: true,
      opacity: LANE_DASH.opacity,
      depthWrite: false,
    }),
  )
  const dashes = laneDashes()
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, dashes.length)
  const m4 = new THREE.Matrix4()
  {
    const q = new THREE.Quaternion()
    const one = new THREE.Vector3(1, 1, 1)
    const up = new THREE.Vector3(0, 1, 0)
    const p = new THREE.Vector3()
    dashes.forEach((d, i) => {
      q.setFromAxisAngle(up, d.yaw)
      dots.setMatrixAt(i, m4.compose(p.set(d.x, WATER_Y + 0.35, d.z), q, one))
    })
  }
  dots.instanceMatrix.needsUpdate = true
  dots.frustumCulled = false
  dots.name = '航线虚线'
  root.add(dots)
  const ringGeo = track(
    mergeGeometries([
      new THREE.RingGeometry(1.86, 2.04, 32),
      new THREE.RingGeometry(0.62, 0.74, 20),
    ])!.rotateX(-Math.PI / 2),
  )
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff6a4a,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  )
  for (const lane of LANES) {
    const end = lanePose(lane.id, laneLength(lane.id))
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.position.set(end.x, WATER_Y + 0.4, end.z)
    ring.name = `航线终点 ${lane.id}`
    root.add(ring)
  }

  // ---- 炮位与工事 ----
  const plateGeo = track(padDecalGeometry(PAD_DECAL.radius, PAD_DECAL.rim))
  const plateMat = (color: number, opacity: number) =>
    track(
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        vertexColors: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    )
  // 状态靠色相区分：空位青、已占灰白（只剩描边，炮台压在上面）、废墟红、选中金、
  // 已选好工事待落位绿（呼吸）。
  const plateMats = {
    free: plateMat(0x4fd6e4, 0.85),
    taken: plateMat(0xd8e2e4, 0.35),
    ruin: plateMat(0xff5a3c, 0.95),
    selected: plateMat(0xffe27a, 1),
    armed: plateMat(0x7dffa0, 1),
  }
  const baseGeo = track(towerBaseGeometry())
  const headGeo = track(towerHeadGeometry())
  const ruinGeo = track(ruinGeometry())
  const barGeo = track(new THREE.BoxGeometry(3, 0.28, 0.1))
  const barMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }))
  const nodes = new Map<string, TowerNode>()
  const ringRangeGeo = track(
    new THREE.RingGeometry(CANNON.range - 0.12, CANNON.range, 64).rotateX(-Math.PI / 2),
  )
  const ringRangeMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffe27a,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  )
  const rangeRing = new THREE.Mesh(ringRangeGeo, ringRangeMat)
  rangeRing.visible = false
  rangeRing.name = '射程圈'
  root.add(rangeRing)
  const makeNode = (pad: PadDef): TowerNode => {
    const group = new THREE.Group()
    group.name = `炮位 ${pad.id}`
    group.position.set(pad.x, GROUND_Y + (pad.lift ?? 0), pad.z)
    group.scale.setScalar(pad.scale ?? 1)
    const padPlate = new THREE.Mesh(plateGeo, plateMats.free)
    padPlate.position.y = PAD_DECAL.lift
    group.add(padPlate)
    const base = new THREE.Mesh(baseGeo, vertexMat)
    base.castShadow = true
    base.receiveShadow = true
    group.add(base)
    const head = new THREE.Mesh(headGeo, vertexMat)
    head.position.y = 1.7
    head.castShadow = true
    group.add(head)
    const ruin = new THREE.Mesh(ruinGeo, vertexMat)
    ruin.position.y = 0.1
    ruin.castShadow = true
    group.add(ruin)
    const bar = new THREE.Mesh(barGeo, barMat.clone())
    bar.position.y = 5.2
    bar.rotation.y = Math.PI / 4
    group.add(bar)
    root.add(group)
    return { group, head, ruin, bar, padPlate, base }
  }
  for (const pad of PADS) nodes.set(pad.id, makeNode(pad))

  // ---- 敌人：每种一个实例化批次，外加一批血条 ----
  const enemyMeshes = {} as Record<EnemyKind, THREE.InstancedMesh>
  for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
    const geo = track(boatGeometry(kind))
    const mesh = new THREE.InstancedMesh(geo, vertexMat, MAX_ENEMIES)
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.name = `海盗/${ENEMIES[kind].name}`
    mesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_ENEMIES * 3).fill(1),
      3,
    )
    enemyMeshes[kind] = mesh
    root.add(mesh)
  }
  const enemyBars = new THREE.InstancedMesh(
    barGeo,
    track(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    MAX_ENEMIES,
  )
  enemyBars.count = 0
  enemyBars.frustumCulled = false
  enemyBars.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(MAX_ENEMIES * 3).fill(1),
    3,
  )
  enemyBars.name = '海盗血条'
  root.add(enemyBars)

  // ---- 炮弹 ----
  const shellGeo = track(new THREE.SphereGeometry(0.4, 6, 4))
  const shellMat = track(new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.6 }))
  const shells = new THREE.InstancedMesh(shellGeo, shellMat, MAX_SHELLS)
  shells.count = 0
  shells.frustumCulled = false
  shells.name = '炮弹'
  root.add(shells)

  // ---- 特效点云（细圆点） ----
  const fxPos = new Float32Array(MAX_FX * 3)
  const fxCol = new Float32Array(MAX_FX * 3)
  const fxGeo = track(new THREE.BufferGeometry())
  fxGeo.setAttribute('position', new THREE.BufferAttribute(fxPos, 3))
  fxGeo.setAttribute('color', new THREE.BufferAttribute(fxCol, 3))
  fxGeo.setDrawRange(0, 0)
  const fxMat = track(
    new THREE.PointsMaterial({
      size: 4,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  )
  const fxPoints = new THREE.Points(fxGeo, fxMat)
  fxPoints.frustumCulled = false
  fxPoints.name = '特效'
  root.add(fxPoints)
  const fx: Fx[] = []
  const burst = (
    x: number,
    y: number,
    z: number,
    count: number,
    rgb: readonly [number, number, number],
    up: number,
    spread: number,
  ) => {
    for (let i = 0; i < count && fx.length < MAX_FX; i++) {
      const a = (i / count) * Math.PI * 2 + i * 0.37
      const sp = spread * (0.4 + ((i * 7) % 5) / 5)
      fx.push({
        x,
        y,
        z,
        vx: Math.cos(a) * sp,
        vy: up * (0.6 + ((i * 3) % 4) / 4),
        vz: Math.sin(a) * sp,
        life: 0,
        max: 0.6 + ((i * 5) % 4) * 0.12,
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
      })
    }
  }

  const tmpQ = new THREE.Quaternion()
  const tmpS = new THREE.Vector3()
  const tmpP = new THREE.Vector3()
  const yAxis = new THREE.Vector3(0, 1, 0)
  const zAxis = new THREE.Vector3(0, 0, 1)
  const color = new THREE.Color()

  return {
    root,
    pushEvents(events) {
      for (const e of events) {
        if (e.type === 'shot') {
          burst(e.x, GROUND_Y + e.y, e.z, 8, [1, 0.85, 0.5], 4, 3)
          burst(e.x, GROUND_Y + e.y, e.z, 5, [0.75, 0.75, 0.75], 2, 1.4)
        } else if (e.type === 'splash') {
          if (e.hit) {
            // 命中：火球 + 黑烟 + 碎片，比落水更猛。
            burst(e.x, WATER_Y + 1, e.z, 16, [1, 0.72, 0.2], 7, 3.4)
            burst(e.x, WATER_Y + 1.4, e.z, 10, [1, 0.35, 0.12], 5, 2.2)
            burst(e.x, WATER_Y + 1.6, e.z, 10, [0.28, 0.27, 0.26], 3.4, 1.6)
          } else burst(e.x, WATER_Y + 0.3, e.z, 12, [0.9, 0.97, 1], 6, 2.4)
        } else if (e.type === 'kill') {
          burst(e.x, WATER_Y + 1, e.z, 30, [1, 0.55, 0.15], 8, 4.2)
          burst(e.x, WATER_Y + 1.6, e.z, 16, [0.2, 0.2, 0.2], 4.5, 2.4)
          burst(e.x, WATER_Y + 0.6, e.z, 14, [0.55, 0.38, 0.22], 6, 3.4)
        } else if (e.type === 'landed') burst(e.x, WATER_Y + 1, e.z, 14, [1, 0.35, 0.3], 4, 3)
        else if (e.type === 'raid') burst(e.x, WATER_Y + 3, e.z, 16, [1, 0.8, 0.25], 6, 3)
        else if (e.type === 'towerHit') {
          const node = nodes.get(e.padId)
          if (node)
            burst(
              node.group.position.x,
              node.group.position.y + 2.2,
              node.group.position.z,
              10,
              [1, 0.6, 0.25],
              3,
              2,
            )
        } else if (e.type === 'towerDown') {
          const node = nodes.get(e.padId)
          if (node)
            burst(
              node.group.position.x,
              node.group.position.y + 1.6,
              node.group.position.z,
              28,
              [0.35, 0.33, 0.3],
              5,
              3,
            )
        }
      }
    },
    update(sim, extra, dt, selectedPad, armed) {
      const state = sim.state
      // 炮位 / 工事
      rangeRing.visible = false
      // 已选好工事、等着点空位时，空位贴花轻轻呼吸，提示"点这里落位"。
      if (armed) plateMats.armed.opacity = 0.7 + 0.3 * Math.sin(performance.now() / 260)
      for (const pad of PADS) {
        const node = nodes.get(pad.id)!
        const tower = state.towers.get(pad.id)
        const selected = selectedPad === pad.id
        node.padPlate.material = selected
          ? plateMats.selected
          : tower
            ? tower.state === 'ruin'
              ? plateMats.ruin
              : plateMats.taken
            : armed
              ? plateMats.armed
              : plateMats.free
        const alive = tower?.state === 'ok'
        node.base.visible = alive === true
        node.head.visible = alive === true
        node.ruin.visible = tower?.state === 'ruin'
        if (alive && tower) {
          node.head.rotation.y = -tower.angle
          // 后坐力：炮头沿炮管反方向缩一点。
          const back = tower.recoil * 0.35
          node.head.position.set(-Math.cos(tower.angle) * back, 1.7, -Math.sin(tower.angle) * back)
        }
        const hurt = tower && tower.state === 'ok' && tower.hp < tower.maxHp
        node.bar.visible = !!hurt
        if (hurt && tower) {
          const f = Math.max(0.02, tower.hp / tower.maxHp)
          node.bar.scale.x = f
          ;(node.bar.material as THREE.MeshBasicMaterial).color.setRGB(
            1 - f * 0.8,
            0.25 + f * 0.65,
            0.2,
          )
        }
        if (selected) {
          rangeRing.visible = true
          rangeRing.position.set(pad.x, GROUND_Y + (pad.lift ?? 0) + 0.25, pad.z)
        }
      }
      // 敌人
      const counts: Record<EnemyKind, number> = { skiff: 0, gunboat: 0 }
      let bars = 0
      const t = performance.now() / 1000
      for (const enemy of state.enemies) {
        if (counts[enemy.kind] >= MAX_ENEMIES) continue
        const def = ENEMIES[enemy.kind]
        const ahead =
          enemy.alive && !enemy.landed
            ? Math.min(laneLength(enemy.lane), enemy.s + enemy.speed * extra)
            : enemy.s
        const pose = enemyPose(enemy, ahead)
        const yaw = Math.atan2(-pose.dz, pose.dx)
        const bob = Math.sin(t * 2.2 + enemy.id * 1.7) * 0.07
        const sink = enemy.alive ? 0 : enemy.sink
        tmpQ.setFromAxisAngle(yAxis, yaw)
        if (sink > 0) tmpQ.multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, sink * 0.7))
        tmpP.set(pose.x, WATER_Y + 0.1 + bob - sink * 1.6, pose.z)
        tmpS.setScalar(1)
        const mesh = enemyMeshes[enemy.kind]
        const i = counts[enemy.kind]++
        mesh.setMatrixAt(i, m4.compose(tmpP, tmpQ, tmpS))
        const hurtFrac = enemy.hp / enemy.maxHp
        if (enemy.flash > 0) color.setRGB(2.2, 1.6, 1.1)
        else color.setRGB(1, 0.55 + hurtFrac * 0.45, 0.55 + hurtFrac * 0.45)
        mesh.setColorAt(i, color)
        if (enemy.alive && hurtFrac < 0.999 && bars < MAX_ENEMIES) {
          tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
          tmpP.set(pose.x, WATER_Y + 3.4 + def.length * 0.1, pose.z)
          tmpS.set(Math.max(0.05, hurtFrac) * 0.7, 1, 1)
          enemyBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
          enemyBars.setColorAt(bars, color.setRGB(1 - hurtFrac * 0.8, 0.25 + hurtFrac * 0.65, 0.2))
          bars++
        }
      }
      for (const kind of Object.keys(enemyMeshes) as EnemyKind[]) {
        const mesh = enemyMeshes[kind]
        mesh.count = counts[kind]
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
      enemyBars.count = bars
      enemyBars.instanceMatrix.needsUpdate = true
      if (enemyBars.instanceColor) enemyBars.instanceColor.needsUpdate = true
      // 炮弹：抛物线
      let sc = 0
      for (const shell of state.shells) {
        if (sc >= MAX_SHELLS) break
        const p = Math.min(1, (shell.t + extra) / shell.duration)
        const x = shell.sx + (shell.ex - shell.sx) * p
        const z = shell.sz + (shell.ez - shell.sz) * p
        const y0 = GROUND_Y + shell.sy
        const y = y0 + (WATER_Y + 0.4 - y0) * p + Math.sin(Math.PI * p) * 7
        shells.setMatrixAt(sc++, m4.makeTranslation(x, y, z))
      }
      shells.count = sc
      shells.instanceMatrix.needsUpdate = true
      // 特效
      let n = 0
      for (let i = fx.length - 1; i >= 0; i--) {
        const f = fx[i]!
        f.life += dt
        if (f.life >= f.max) {
          fx.splice(i, 1)
          continue
        }
        f.vy -= 14 * dt
        f.x += f.vx * dt
        f.y += f.vy * dt
        f.z += f.vz * dt
      }
      for (const f of fx) {
        if (n >= MAX_FX) break
        const fade = 1 - f.life / f.max
        fxPos.set([f.x, Math.max(f.y, WATER_Y + 0.05), f.z], n * 3)
        fxCol.set(
          [f.r * (0.5 + fade * 0.5), f.g * (0.5 + fade * 0.5), f.b * (0.5 + fade * 0.5)],
          n * 3,
        )
        n++
      }
      fxGeo.setDrawRange(0, n)
      fxGeo.attributes.position!.needsUpdate = true
      fxGeo.attributes.color!.needsUpdate = true
    },
    dispose() {
      disposables.forEach((d) => d.dispose())
      for (const node of nodes.values()) (node.bar.material as THREE.Material).dispose()
      for (const mesh of Object.values(enemyMeshes)) mesh.dispose()
      enemyBars.dispose()
      dots.dispose()
      shells.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
