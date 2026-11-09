import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { paint } from './models/legacy'

/**
 * 海防经济单位的灰盒几何（1.18.0 E2，Claude 侧；Codex 的正式模型交付后再换，渲染层只认这几个函数）。
 *
 * 每种都是一个合并几何：非索引、只有 position / normal / color（顶点色）。约定与敌船一致：
 * 局部 +x 朝前、y 向上、原点在地面（或水线）。几何归调用方管理（用完要 dispose）。
 */

type V = readonly [number, number, number]

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return g
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number) {
  return paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex)
}

/** 凸多边形棱柱（平面点按 [x, z]，从 y0 到 y1）：每个面按"朝外"自动定绕序，船体用。 */
function prism(plan: readonly (readonly [number, number])[], y0: number, y1: number, hex: number) {
  const n = plan.length
  const cx = plan.reduce((s, p) => s + p[0], 0) / n
  const cz = plan.reduce((s, p) => s + p[1], 0) / n
  const cy = (y0 + y1) / 2
  const out: number[] = []
  const tri = (a: V, b: V, c: V) => {
    const u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const v = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])
    const normal = u.cross(v)
    const mid = new THREE.Vector3(
      (a[0] + b[0] + c[0]) / 3 - cx,
      (a[1] + b[1] + c[1]) / 3 - cy,
      (a[2] + b[2] + c[2]) / 3 - cz,
    )
    if (normal.dot(mid) < 0) out.push(...a, ...c, ...b)
    else out.push(...a, ...b, ...c)
  }
  const top = (i: number): V => [plan[i]![0], y1, plan[i]![1]]
  const bot = (i: number): V => [plan[i]![0], y0, plan[i]![1]]
  for (let i = 1; i < n - 1; i++) {
    tri(top(0), top(i), top(i + 1))
    tri(bot(0), bot(i), bot(i + 1))
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    tri(bot(i), bot(j), top(j))
    tri(bot(i), top(j), top(i))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3))
  return paint(g, hex)
}

/** 补给包：地面上的一个小木包（约 1.2 见方），黄橙色，带一道深色捆带和顶上的小标签。 */
export function packGeometry(): THREE.BufferGeometry {
  return merged([
    box(1.2, 0.7, 1.0, 0, 0.35, 0, 0xe8a63a),
    box(1.25, 0.72, 0.18, 0, 0.36, 0, 0x7a4a22),
    box(0.4, 0.06, 0.4, 0.28, 0.73, 0.2, 0xfff0b8),
  ])
}

/** 巡逻车：长 ≈ 3、宽 ≈ 1.6 的低矮小车，四个轮子、驾驶舱、货斗和车顶小旗。 */
export function carGeometry(): THREE.BufferGeometry {
  const wheel = (x: number, z: number) => box(0.55, 0.55, 0.3, x, 0.28, z, 0x2b2a28)
  return merged([
    box(3, 0.55, 1.4, 0, 0.62, 0, 0x6f8f56),
    box(1.0, 0.55, 1.3, 0.55, 1.15, 0, 0x83a468),
    box(1.0, 0.1, 1.1, -0.85, 1.0, 0, 0x7a5a38),
    wheel(-0.95, 0.75),
    wheel(-0.95, -0.75),
    wheel(0.95, 0.75),
    wheel(0.95, -0.75),
    box(0.06, 0.9, 0.06, -0.2, 1.55, 0, 0x4a4036),
    // 小旗：一块薄片，朝车尾飘。
    box(0.7, 0.34, 0.04, -0.55, 1.8, 0, 0xe2563f),
  ])
}

/** 巡逻艇：长 ≈ 6、宽 ≈ 2 的尖头小艇，船尾有一根吊杆（局部 y ≥ 0.55 的部分），中部一间小舱。 */
export function patrolBoatGeometry(): THREE.BufferGeometry {
  const hull = prism(
    [
      [-3, -0.95],
      [-3, 0.95],
      [0.4, 1],
      [3, 0],
      [0.4, -1],
    ],
    -0.2,
    0.55,
    0x4f7186,
  )
  const deck = prism(
    [
      [-2.8, -0.75],
      [-2.8, 0.75],
      [0.3, 0.8],
      [2.5, 0],
      [0.3, -0.8],
    ],
    0.55,
    0.62,
    0xb9a47a,
  )
  const boom = paint(new THREE.BoxGeometry(1.6, 0.14, 0.14).rotateZ(0.7), 0x5a4a3a)
  boom.translate(-2.2, 1.35, 0)
  return merged([
    hull,
    deck,
    box(1.3, 0.8, 1.1, -0.4, 1.0, 0, 0xe8e2d2),
    box(1.5, 0.1, 1.3, -0.4, 1.45, 0, 0x8a4a3a),
    box(0.16, 0.9, 0.16, -2.6, 1.05, 0, 0x5a4a3a),
    boom,
    box(0.08, 1.0, 0.08, 1.6, 1.1, 0, 0x4a4036),
    box(0.5, 0.26, 0.04, 1.4, 1.5, 0, 0xe2563f),
  ])
}

/** 战利品箱：漂浮的木箱，左右各一个橙色浮筒（也被巡逻艇的货物复用，缩小后叠在甲板上）。 */
export function crateGeometry(): THREE.BufferGeometry {
  const buoy = (z: number) =>
    paint(new THREE.CylinderGeometry(0.22, 0.22, 0.7, 6).rotateX(Math.PI / 2), 0xf07a2a).translate(
      0,
      0.05,
      z,
    )
  return merged([
    box(1.1, 0.65, 1.1, 0, 0.3, 0, 0xa87a46),
    box(1.16, 0.12, 1.16, 0, 0.3, 0, 0x6f4e2a),
    box(1.0, 0.06, 1.0, 0, 0.64, 0, 0xc29a62),
    buoy(0.85),
    buoy(-0.85),
  ])
}

/** 沉船打捞点标记：红白相间的浮标、顶灯小球，旁边斜插着一小段断桅（带横杆）。 */
export function wreckMarkerGeometry(): THREE.BufferGeometry {
  const stripe = (y: number, h: number, hex: number) =>
    paint(new THREE.CylinderGeometry(0.42, 0.5, h, 8).translate(0, y, 0), hex)
  const mast = paint(new THREE.BoxGeometry(0.16, 2.6, 0.16).rotateZ(-0.22), 0x4a3a2a)
  mast.translate(1.6, 1.0, 0.6)
  const yard = paint(new THREE.BoxGeometry(0.12, 0.12, 1.4).rotateZ(-0.22), 0x4a3a2a)
  yard.translate(1.45, 1.9, 0.6)
  return merged([
    stripe(0.1, 0.5, 0xd8402e),
    stripe(0.6, 0.5, 0xf2eee4),
    stripe(1.1, 0.5, 0xd8402e),
    box(0.1, 0.9, 0.1, 0, 1.75, 0, 0x4a4036),
    paint(new THREE.IcosahedronGeometry(0.28, 0).translate(0, 2.35, 0), 0xffd45a),
    mast,
    yard,
  ])
}
