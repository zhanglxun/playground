import * as THREE from 'three'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { JADE_RADII, jadePeakHeight, shapedRadius, shoreDrift } from './jadePeakTerrain'

/**
 * 水上栈桥与水屋——参考图里最有辨识度的东西。
 *
 * **这是规则对齐的重复模块**，正是崖岛村落翻车的反面：那次是"有机错落"把我拖进三次返工，
 * 这里的结构天然稳——一条曲线定栈桥，水屋沿法线等距挂两侧，形制完全相同。
 *
 * 形制照用户给的截图：方形木屋坐在木桩上，**圆锥茅草顶**，前面一小块甲板带栏杆和下水梯。
 *
 * 落位在潟湖里、贴着岸外一段，既不压可建格，也不进太深的水——桩子够不到底就穿帮了。
 */

const DECK = 0xb98d5c,
  DECK_DARK = 0x8a6740,
  PILE = 0x6f5334,
  WALL = 0xf0e6d2,
  THATCH = 0x8d6a42,
  THATCH_DARK = 0x6f5233,
  RAIL = 0xd6b98c

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

interface Parts {
  post: THREE.BufferGeometry
  cone: THREE.BufferGeometry
}

function overwaterGeometries(ctx: LowPolyModelContext): Parts {
  return {
    // 6 边无端盖：桩子在水里，看不见端面。
    post: ctx.geometry(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true)),
    // 圆锥茅草顶——截图里最显眼的特征。7 边足够，再多在这个画幅下看不出来。
    cone: ctx.geometry(new THREE.ConeGeometry(1, 1, 7)),
  }
}

/** 一栋水屋：木桩 + 甲板 + 方形屋身 + 圆锥茅草顶 + 前甲板栏杆。 */
function bungalow(
  ctx: LowPolyModelContext,
  parts: Parts,
  root: THREE.Group,
  x: number,
  z: number,
  yaw: number,
  seed: number,
) {
  const water = jadePeakHeight(x, z)
  // 甲板高度相对水面固定，桩子长度随水深变化——这样一排水屋的顶面是齐的，
  // 桩子却长短不一，和真实的一样。
  const deckY = 0.85
  const size = 2.5 + hash(seed) * 0.5
  const half = size / 2
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw)
  const at = (u: number, v: number): [number, number, number] => [
    x + u * cos - v * sin,
    0,
    z + u * sin + v * cos,
  ]

  // 桩：四角 + 前甲板两根
  for (const [u, v] of [
    [-half * 0.8, -half * 0.8],
    [half * 0.8, -half * 0.8],
    [half * 0.8, half * 0.8],
    [-half * 0.8, half * 0.8],
    [-half * 0.55, half * 1.5],
    [half * 0.55, half * 1.5],
  ] as const) {
    const [px, , pz] = at(u, v)
    ctx.beam(root, [px, water - 0.4, pz], [px, deckY, pz], 0.12, PILE, parts.post)
  }

  // 甲板：屋身底板 + 前伸的小平台
  ctx.add(root, ctx.box, DECK_DARK, [x, deckY, z], [size, 0.14, size], [0, yaw, 0])
  const [fx, , fz] = at(0, half * 1.15)
  ctx.add(root, ctx.box, DECK, [fx, deckY + 0.01, fz], [size * 0.8, 0.12, size * 0.9], [0, yaw, 0])

  // 屋身
  const wallH = 1.35
  ctx.add(
    root,
    ctx.box,
    WALL,
    [x, deckY + wallH / 2 + 0.07, z],
    [size * 0.86, wallH, size * 0.86],
    [0, yaw, 0],
  )
  // 朝外那面开一扇窗
  const [wx, , wz] = at(0, -half * 0.87)
  ctx.add(root, ctx.box, 0x3c6f7a, [wx, deckY + 0.85, wz], [size * 0.42, 0.55, 0.06], [0, yaw, 0])

  // 圆锥茅草顶：出檐要够，截图里屋顶几乎盖住整个甲板
  const roofY = deckY + wallH + 0.14
  ctx.add(
    root,
    parts.cone,
    THATCH,
    [x, roofY + 0.62, z],
    [size * 0.95, 1.25, size * 0.95],
    [0, yaw + hash(seed + 3) * 0.3, 0],
  )
  // 顶尖压暗一档，圆锥才有体积
  ctx.add(
    root,
    parts.cone,
    THATCH_DARK,
    [x, roofY + 1.02, z],
    [size * 0.42, 0.55, size * 0.42],
    [0, yaw, 0],
  )

  // 前甲板栏杆
  for (const side of [-1, 1] as const) {
    const [rx, , rz] = at(side * half * 0.7, half * 1.15)
    ctx.add(root, ctx.box, RAIL, [rx, deckY + 0.36, rz], [0.07, 0.55, size * 0.85], [0, yaw, 0])
  }
  // 下水梯
  const [lx, , lz] = at(0, half * 1.62)
  ctx.add(root, ctx.box, DECK_DARK, [lx, deckY - 0.35, lz], [0.75, 0.08, 0.9], [0.5, yaw, 0])
}

/** 栈桥的一段：铺板 + 两侧桩 + 扶手。 */
function boardwalk(
  ctx: LowPolyModelContext,
  parts: Parts,
  root: THREE.Group,
  from: THREE.Vector2,
  to: THREE.Vector2,
  index: number,
) {
  const delta = to.clone().sub(from)
  const yaw = Math.atan2(delta.x, delta.y)
  const mid = from.clone().add(to).multiplyScalar(0.5)
  const deckY = 0.85
  ctx.add(
    root,
    ctx.box,
    index % 4 ? DECK : DECK_DARK,
    [mid.x, deckY, mid.y],
    [1.7, 0.13, delta.length() + 0.05],
    [0, yaw, 0],
  )
  // 每隔一段打一对桩
  if (index % 2 === 0)
    for (const side of [-1, 1] as const) {
      const px = mid.x + Math.cos(yaw) * side * 0.72,
        pz = mid.y - Math.sin(yaw) * side * 0.72
      ctx.beam(
        root,
        [px, jadePeakHeight(px, pz) - 0.4, pz],
        [px, deckY, pz],
        0.11,
        PILE,
        parts.post,
      )
    }
  // 扶手
  for (const side of [-1, 1] as const)
    ctx.add(
      root,
      ctx.box,
      RAIL,
      [mid.x + Math.cos(yaw) * side * 0.8, deckY + 0.4, mid.y - Math.sin(yaw) * side * 0.8],
      [0.06, 0.5, delta.length()],
      [0, yaw, 0],
    )
}

/**
 * 整片水上度假区：一条从岸边弯出去的栈桥，两侧等距挂水屋。
 *
 * 起点取岸线上某个方位，沿切向弯出去——不是直直插进潟湖，截图里那条也是弯的。
 */
export function buildJadeOverwater(ctx: LowPolyModelContext, root: THREE.Group): void {
  const parts = overwaterGeometries(ctx)
  // 栈桥起点方位：选在沙嘴之外的一段平直海岸上。
  const baseAngle = -0.55
  const lobeFactor = 100 / shapedRadius(Math.cos(baseAngle) * 100, Math.sin(baseAngle) * 100)
  const startR = JADE_RADII.shore + shoreDrift(baseAngle) - 1
  const start = new THREE.Vector2(
    Math.cos(baseAngle) * startR * lobeFactor,
    Math.sin(baseAngle) * startR * lobeFactor,
  )

  // 一条二次贝塞尔：向外并侧弯，末端在潟湖中段。
  const outward = new THREE.Vector2(Math.cos(baseAngle), Math.sin(baseAngle))
  const sideways = new THREE.Vector2(-outward.y, outward.x)
  const control = start.clone().addScaledVector(outward, 22).addScaledVector(sideways, 15)
  const end = start.clone().addScaledVector(outward, 40).addScaledVector(sideways, -6)
  const point = (t: number) =>
    new THREE.Vector2(
      (1 - t) * (1 - t) * start.x + 2 * (1 - t) * t * control.x + t * t * end.x,
      (1 - t) * (1 - t) * start.y + 2 * (1 - t) * t * control.y + t * t * end.y,
    )

  const steps = 26
  let previous = point(0)
  for (let i = 1; i <= steps; i++) {
    const current = point(i / steps)
    boardwalk(ctx, parts, root, previous, current, i)
    previous = current
  }

  // 水屋沿栈桥法线挂两侧，等距——规则对齐正是这个模块稳的原因。
  let seed = 0
  for (let i = 3; i < steps - 1; i += 2) {
    const t = i / steps
    const here = point(t)
    const ahead = point(Math.min(1, t + 0.02))
    const tangent = ahead.clone().sub(here).normalize()
    const normal = new THREE.Vector2(-tangent.y, tangent.x)
    for (const side of [-1, 1] as const) {
      const offset = 4.6 + hash(seed) * 0.5
      const spot = here.clone().addScaledVector(normal, side * offset)
      const depth = jadePeakHeight(spot.x, spot.y)
      // 太浅（礁斑/沙洲）或太深都不放：桩子要够得到底，又不能坐在沙上。
      if (depth > -0.5 || depth < -4.2) {
        seed += 1.7
        continue
      }
      bungalow(ctx, parts, root, spot.x, spot.y, Math.atan2(normal.x * side, normal.y * side), seed)
      seed += 1.7
    }
  }
}
