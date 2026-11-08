import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  if (g !== geometry) geometry.dispose()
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

export function box(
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
export function boxYaw(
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
export function barrel(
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
export function pole(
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
export function hullGeometry(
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
export function jollyRoger(
  x: number,
  top: number,
  size: number,
  parts: THREE.BufferGeometry[],
): void {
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
export function legacyBoatGeometry(kind: 'skiff' | 'gunboat', L: number): THREE.BufferGeometry {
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
