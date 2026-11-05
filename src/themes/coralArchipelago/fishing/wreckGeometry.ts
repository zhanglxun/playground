import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seabedColor } from '../seabedShading'
import { WRECK_SHOAL_RADIUS } from './wreckShape'

/**
 * 沉船礁的布景（规划 1.14.0 §16）：一艘半沉的木帆船，船尾陷在一块「漂流沙洲」里。
 *
 * 局部坐标：+x 是船头方向，+z 是朝向游戏镜头的一侧（见 `WRECK_HEADING`），海面在 y = 0。
 * 一整块几何体、一种材质（顶点色）：沙洲 + 船 + 珊瑚/海草 + 遗落的货物。
 * 船体是一个刚体：船头翘出水面，船尾沉进沙里，船身朝镜头侧倾，让人看见敞开的甲板和肋骨。
 */

type Point = [number, number, number]
/** `color: null` = 几何体自己带了顶点色（沙洲）。 */
type Part = { geometry: THREE.BufferGeometry; color: number | null }

const WOOD = [0x986335, 0xb77b40, 0xa5703e, 0xc08a4d]
/** 吃水线附近的木板：泡出了青苔的颜色。 */
const MOSSY = 0x7d7140
const DARK = 0x624632
const TRIM = 0xd4a568

const SHIP_SCALE = 1.2
const PITCH = 0.38
const ROLL = 0.05
/** 船体中点（龙骨）的高度。 */
const SHIP_Y = -1.9

/** 船体的姿态：缩放 → 朝镜头侧倾 → 船头上翘 → 平移。 */
const HULL_POSE = new THREE.Matrix4()
  .makeTranslation(0, SHIP_Y, 0)
  .multiply(new THREE.Matrix4().makeRotationZ(PITCH))
  .multiply(new THREE.Matrix4().makeRotationX(ROLL))
  .multiply(new THREE.Matrix4().makeScale(SHIP_SCALE, SHIP_SCALE, SHIP_SCALE))

const stations = [-6.4, -5.3, -3.5, -1.6, 0.4, 2.6, 4.5, 6.3]
const widths = [0.72, 1.3, 1.73, 1.87, 1.8, 1.48, 0.98, 0.09]
const sheer = (x: number) => 0.18 * (x / 6.4) ** 2
const levels = [0, 0.39, 0.95, 1.62]
const flare = [0.08, 0.62, 0.91, 1]
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 龙骨在世界里的高度（沿船身 x 处）：沙洲的脊线贴着它，把船底埋住。 */
const keelY = (x: number) => SHIP_Y + x * Math.tan(PITCH)

/**
 * 沙洲轮廓（平顶的边）：椭圆加几处起伏，不是正圆——第一版的形状，用户认可。
 * 坡不在轮廓里面，而在轮廓外面：和群岛的岛一样，岸线以内是平顶，岸线以外缓缓落进海床。
 */
const SHOAL_ACROSS = 8.8
const shoalEdge = (angle: number) =>
  ((WRECK_SHOAL_RADIUS * SHOAL_ACROSS) /
    Math.hypot(SHOAL_ACROSS * Math.cos(angle), WRECK_SHOAL_RADIUS * Math.sin(angle))) *
  (1 + 0.1 * Math.sin(2 * angle + 0.8) + 0.07 * Math.sin(3 * angle + 2.1) + 0.04 * Math.sin(5 * angle))
/** 轮廓外的缓坡宽度：群岛礁坪外是 10 宽落 4 深（最陡约 31°）；沙洲要落 5.5 深，所以取 11（最陡约 32°）。 */
const SHOAL_DROP = 11

/** 沙面顶高：整体是一块偏深的平顶（礁坪色一档）；沿船身一道宽缓的沙脊托着龙骨；船尾一带抬高，把船尾埋住。 */
function sandTop(x: number, z: number): number {
  const base =
    -2.4 +
    0.12 * Math.sin(0.5 * x + 1) * Math.cos(0.45 * z + 0.5) -
    0.5 * smooth(1.5, 8, x) +
    1.0 * smooth(-0.5, -6, x) * Math.exp(-(z * z) / 40)
  // 沙脊只在船尾到船中段托着龙骨，不越过 −1.35，到船头渐渐消失（船头本来就在水面上，不用埋）。
  const ridge = THREE.MathUtils.lerp(
    -9,
    Math.min(keelY(x) + 1.1, -1.35),
    Math.exp(-(z * z) / 22) * (1 - smooth(2, 7, x)),
  )
  // 柔和的取大、取小：沙脊和平顶、和水面之间的交界都是圆的，没有折线。
  const high = (base + ridge + Math.sqrt((base - ridge) ** 2 + 0.3)) / 2
  return (high - 0.5 - Math.sqrt((high + 0.5) ** 2 + 0.3)) / 2
}

/** 沙洲在 (x,z) 处的表面高度：轮廓内是平顶，轮廓外 `SHOAL_DROP` 宽的三次平滑坡落到海床 `floor`。 */
function shoalY(x: number, z: number, floor: number): number {
  const r = Math.hypot(x, z)
  const d = Math.max(0, r - shoalEdge(Math.atan2(z, x)))
  return THREE.MathUtils.lerp(sandTop(x, z), floor, smooth(0, SHOAL_DROP, d))
}

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 船头附近挂的小灯在布景局部坐标里的位置（夜里在这里放一团暖光）。 */
export function wreckLanternPoint(): THREE.Vector3 {
  return new THREE.Vector3(-0.2, 3.2, 0.62).applyMatrix4(HULL_POSE)
}

/**
 * 船体与海平面相交的两条线（左右舷各一串点，从船尾到船头），给浪花和涟漪用。
 * 没有露出水面的地方没有点。
 */
export function wreckWaterline(): { side: number; points: THREE.Vector3[] }[] {
  const out: { side: number; points: THREE.Vector3[] }[] = []
  for (const side of [-1, 1]) {
    const points: THREE.Vector3[] = []
    for (let step = 0; step <= 60; step++) {
      const x = stations[0]! + ((stations[stations.length - 1]! - stations[0]!) * step) / 60
      let i = stations.length - 2
      for (let k = 0; k < stations.length - 1; k++)
        if (x < stations[k + 1]!) {
          i = k
          break
        }
      const t = (x - stations[i]!) / (stations[i + 1]! - stations[i]!)
      const width = THREE.MathUtils.lerp(widths[i]!, widths[i + 1]!, t)
      for (let band = 0; band < 3; band++) {
        const a = new THREE.Vector3(x, levels[band]! + sheer(x), width * flare[band]! * side).applyMatrix4(
          HULL_POSE,
        )
        const b = new THREE.Vector3(
          x,
          levels[band + 1]! + sheer(x),
          width * flare[band + 1]! * side,
        ).applyMatrix4(HULL_POSE)
        if (a.y <= 0 && b.y > 0) {
          points.push(a.lerp(b, -a.y / (b.y - a.y)))
          break
        }
      }
    }
    out.push({ side, points })
  }
  return out
}

/**
 * 沙洲本体：和群岛的浅滩同一个做法——一张平滑的网（法线连续、顶点色按水深走同一条渐变、
 * 外沿缓缓落进海床），所以和其他沙岛一样圆润、有光影。极坐标网，一圈圈往外。
 * 最外一圈略低于海床，和海床交成一条看不见的缝。
 */
export function wreckShoalGeometry(floor: number): THREE.BufferGeometry {
  // 圈：轮廓以内按轮廓的比例，轮廓以外按离轮廓的距离；最外一圈略低于海床。
  const rings: ((angle: number) => number)[] = [
    ...[0, 0.12, 0.26, 0.42, 0.58, 0.74, 0.88, 1].map((f) => (a: number) => f * shoalEdge(a)),
    ...[0.1, 0.22, 0.35, 0.5, 0.65, 0.8, 0.92, 1.05].map((f) => (a: number) => shoalEdge(a) + f * SHOAL_DROP),
  ]
  const SEG = 72
  const positions: number[] = []
  const colours: number[] = []
  const indices: number[] = []
  const color = new THREE.Color()
  const vertex = (x: number, y: number, z: number, jitter: number, rim = 0) => {
    positions.push(x, y, z)
    // 沉船区要比岛边的浅滩暗一档：颜色按「再深 1.6」去取，到海床处偏移归零，和海床无缝。
    seabedColor(y - 1.6 * smooth(-7, -3, y), color).multiplyScalar(1 + jitter + rim)
    colours.push(color.r, color.g, color.b)
  }
  const random = rng(7)
  vertex(0, shoalY(0, 0, floor), 0, 0)
  for (let k = 1; k < rings.length; k++)
    for (let j = 0; j < SEG; j++) {
      const angle = (j / SEG) * Math.PI * 2
      const r = rings[k]!(angle)
      const x = r * Math.cos(angle),
        z = r * Math.sin(angle)
      // 轮廓稍微清晰一点：岸线内侧一圈略亮（干沙/浪蚀的边），岸线外侧一圈略暗（坡脚的阴影）。
      // 只改颜色，不改高度，坡度不变。
      const d = r - shoalEdge(angle)
      const rim = 0.1 * Math.exp(-(((d + 0.4) / 1.0) ** 2)) - 0.09 * Math.exp(-(((d - 2.6) / 1.5) ** 2))
      vertex(x, k === rings.length - 1 ? floor - 0.15 : shoalY(x, z, floor), z, (random() - 0.5) * 0.02, rim)
    }
  const at = (k: number, j: number) => (k === 0 ? 0 : 1 + (k - 1) * SEG + (j % SEG))
  for (let j = 0; j < SEG; j++) indices.push(0, at(1, j + 1), at(1, j))
  for (let k = 1; k < rings.length - 1; k++)
    for (let j = 0; j < SEG; j++) {
      const a = at(k, j),
        b = at(k, j + 1),
        c = at(k + 1, j + 1),
        d = at(k + 1, j)
      indices.push(a, b, c, a, c, d)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  // 和海床一样：水深处的法线一律朝上，深度只靠颜色表达，不读成一块抬起来的台子。
  const normals = g.attributes.normal!
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < normals.count; i++) {
    const flatten = THREE.MathUtils.smoothstep(-positions[i * 3 + 1]!, 1.6, 2.8)
    if (flatten <= 0) continue
    const n = new THREE.Vector3().fromBufferAttribute(normals, i).lerp(up, flatten).normalize()
    normals.setXYZ(i, n.x, n.y, n.z)
  }
  return g
}

export function wreckGeometry(floor: number): THREE.BufferGeometry {
  const parts: Part[] = []
  const random = rng(20261105)
  const add = (geometry: THREE.BufferGeometry, color: number | null, onShip = false) => {
    if (onShip) geometry.applyMatrix4(HULL_POSE)
    parts.push({ geometry, color })
  }
  const beam = (a: Point, b: Point, width: number, color: number, onShip = false) => {
    const start = new THREE.Vector3(...a),
      end = new THREE.Vector3(...b)
    const direction = end.clone().sub(start)
    const g = new THREE.BoxGeometry(width, direction.length(), width)
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()),
    )
    g.translate(...start.add(end).multiplyScalar(0.5).toArray())
    add(g, color, onShip)
  }
  // 薄板：两面都是真正的面（船舱里面和船外面都看得见）。
  const plank = (corners: Point[], color: number, thickness = 0.08, onShip = true) => {
    const p = corners.map((v) => new THREE.Vector3(...v))
    const normal = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!)).normalize()
    const vertices = [1, -1].flatMap((side) =>
      p.flatMap((v) =>
        v
          .clone()
          .addScaledVector(normal, (side * thickness) / 2)
          .toArray(),
      ),
    )
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    const quad = corners.length === 4
    g.setIndex(
      quad
        ? [
            0, 1, 2, 0, 2, 3, 6, 5, 4, 7, 6, 4, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3,
            3, 7, 4, 3, 4, 0,
          ]
        : [0, 1, 2, 5, 4, 3, 0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 2, 3, 0],
    )
    g.computeVertexNormals()
    add(g, color, onShip)
  }
  const point = (i: number, layer: number, side: number, gap = 0): Point => [
    stations[i]!,
    levels[layer]! + sheer(stations[i]!) + gap,
    widths[i]! * flare[layer]! * side,
  ]

  // ————————————————— 船体 —————————————————
  for (let i = 0; i < stations.length - 1; i++) {
    for (const side of [-1, 1]) {
      for (let band = 0; band < 3; band++) {
        // 近镜头一侧（+z）的中段上半截塌了一大块；远侧船尾处也有一个小破口，肋骨露在后面。
        // 近镜头一侧只留一处连成片的破口（第 2 站最上一层、第 3 站上两层、第 4 站上两层），其余船舷完整：
        // 人眼靠连续的船舷线认出这是船；破败感靠这一处破口、断板和折断的桅杆。
        const nearBreach = side === 1 && ((i === 2 && band === 2) || (i === 3 && band > 0) || (i === 4 && band > 0))
        const farBreach = side === -1 && i === 2 && band === 2
        if (nearBreach || farBreach) continue
        plank(
          [
            point(i, band, side, 0.018),
            point(i + 1, band, side, 0.018),
            point(i + 1, band + 1, side, -0.018),
            point(i, band + 1, side, -0.018),
          ],
          band === 0 ? MOSSY : WOOD[(band + (i % 2)) % WOOD.length]!,
        )
      }
      // 舷边的压条：破口那一段没有了。
      if (!(side === 1 && i >= 2 && i <= 4))
        beam(point(i, 3, side, 0.025), point(i + 1, 3, side, 0.025), 0.14, TRIM, true)
    }
    beam(
      [stations[i]!, sheer(stations[i]!), 0],
      [stations[i + 1]!, sheer(stations[i + 1]!), 0],
      0.2,
      DARK,
      true,
    )
    // 甲板的横板：中段塌了一个洞。
    for (let k = 0; k < 2; k++) {
      const t0 = k / 2 + 0.008,
        t1 = (k + 1) / 2 - 0.008
      const x0 = THREE.MathUtils.lerp(stations[i]!, stations[i + 1]!, t0)
      const x1 = THREE.MathUtils.lerp(stations[i]!, stations[i + 1]!, t1)
      const w0 = THREE.MathUtils.lerp(widths[i]!, widths[i + 1]!, t0) - 0.08
      const w1 = THREE.MathUtils.lerp(widths[i]!, widths[i + 1]!, t1) - 0.08
      const deck = (z0: number, z1: number, z2: number, z3: number) =>
        plank(
          [
            [x0, 1.52 + sheer(x0), z0],
            [x1, 1.52 + sheer(x1), z1],
            [x1, 1.52 + sheer(x1), z2],
            [x0, 1.52 + sheer(x0), z3],
          ],
          WOOD[(i + k + 1) % 4]!,
          0.09,
        )
      // 甲板只塌一个洞（第 3 站整格，紧挨着破口），船尾一段甲板和船头一段甲板是完整的。
      if (i === 3) continue
      deck(-w0, -w1, w1, w0)
    }
  }
  // 船尾板（完整三层）、船头的斜桅杆根和船头柱。
  for (let layer = 0; layer < 3; layer++)
    plank(
      [point(0, layer, -1), point(0, layer, 1), point(0, layer + 1, 1), point(0, layer + 1, -1)],
      WOOD[layer]!,
    )
  beam([6.3, 0.15, 0], [6.6, 1.92, 0], 0.24, TRIM, true)
  // 肋骨：每站一副，破口处看得最清楚。
  for (const i of [1, 2, 3, 4, 5, 6]) {
    for (const side of [-1, 1]) {
      for (let layer = 0; layer < 3; layer++) {
        const a = point(i, layer, side),
          b = point(i, layer + 1, side)
        a[2] *= 0.93
        b[2] *= 0.93
        beam(a, b, 0.17, DARK, true)
      }
    }
    // 横梁：连着左右肋骨，从破口往里也看得见。
    if (i === 2 || i === 4) beam(point(i, 2, -1, -0.05), point(i, 2, 1, -0.05), 0.15, DARK, true)
  }
  // 破口边上折断的木板茬：几根朝外翘起的短板。
  for (const [i, band, lift] of [
    [3, 0, 0.18],
    [4, 0, 0.16],
    [2, 1, 0.22],
    [5, 1, 0.12],
  ] as const) {
    const a = point(i, band + 1, 1, 0.01),
      b = point(i + 1, band + 1, 1, 0.01)
    const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.3, (a[2] + b[2]) / 2 + lift]
    plank([a, b, mid], WOOD[i % 4]!, 0.07)
  }
  // 栏杆：只剩零星几段。
  for (const side of [-1, 1]) {
    for (const i of [0, 1, 2, 4, 5, 6]) {
      if (side === 1 && (i === 2 || i === 4)) continue
      const a = point(i, 3, side),
        b: Point = [a[0] + (i === 2 ? -0.12 : 0), a[1] + 0.5, a[2]]
      beam(a, b, 0.11, DARK, true)
      if (i < 6 && i !== 2 && i !== 1) {
        const c = point(i + 1, 3, side)
        beam(b, [c[0], c[1] + 0.5, c[2]], 0.12, TRIM, true)
      }
    }
  }
  // 舵柱和歪着的舵板（在水下，被沙埋了一半）。
  beam([-6.5, 0.9, 0], [-6.75, -0.5, 0], 0.2, DARK, true)
  plank(
    [
      [-6.7, 0.25, 0],
      [-7.05, 0.25, 0],
      [-7.2, -0.65, 0],
      [-6.75, -0.5, 0],
    ],
    DARK,
    0.14,
  )
  // 桅杆：斜着，顶端是折断的茬口；高出水面约 5。
  const mastBase: Point = [0.1, 0.45, 0]
  const mastTop: Point = [-0.75, 5.9, -0.12]
  beam(mastBase, mastTop, 0.24, DARK, true)
  for (const [dx, dz, up] of [
    [0.1, 0.06, 0.55],
    [-0.08, -0.05, 0.38],
    [0, 0.09, 0.22],
  ] as const) {
    const base: Point = [mastTop[0] + dx * 0.3, mastTop[1] - 0.05, mastTop[2] + dz * 0.3]
    beam(base, [base[0] + dx, base[1] + up, base[2] + dz], 0.1, 0x4d3626, true)
  }
  // 横桁：一头绑在桅杆上，另一头断了垂下来。
  beam([-0.6, 5.3, -1.8], [-0.6, 5.4, 1.1], 0.16, TRIM, true)
  beam([-0.6, 5.4, 1.1], [-0.5, 4.6, 1.75], 0.14, TRIM, true)
  // 帆：撕成几条参差不齐的布条，从横桁垂下来；有的卷着、有的短。
  const strips: [number, number, number, number][] = [
    // [z 起, z 止, 左下长度, 右下长度]
    [-1.8, -1.1, 2.8, 1.9],
    [-1.1, -0.45, 1.9, 3.2],
    [-0.45, 0.2, 3.2, 1.3],
    [0.2, 0.85, 1.5, 2.4],
  ]
  strips.forEach(([z0, z1, l0, l1], k) => {
    const x0 = -0.35 + 0.25 * Math.sin(k * 1.1),
      x1 = -0.35 + 0.25 * Math.sin((k + 1) * 1.1)
    plank(
      [
        [x0 - 0.2, 5.25, z0],
        [x1 - 0.2, 5.25, z1],
        [x1 + 0.1, 5.25 - l1, z1 - 0.04],
        [x0 + 0.1, 5.25 - l0, z0 + 0.04],
      ],
      k % 2 ? 0xf2e8cc : 0xe6d6b0,
      0.018,
    )
  })
  // 缆绳：横桁两头牵到船头和船尾的栏杆。
  beam([-0.6, 5.3, -1.75], [4.9, 1.87, -0.52], 0.04, 0xbfa77d, true)
  beam([-0.6, 5.3, 1.0], [-4.6, 1.95, 1.2], 0.04, 0xbfa77d, true)
  // 桅杆上挂的小灯（夜里在这里放一团暖光）：灯座、灯罩、吊绳。
  {
    const lamp = new THREE.Vector3(-0.2, 3.2, 0.62)
    beam([-0.3, 3.7, 0.2], [lamp.x, lamp.y + 0.28, lamp.z], 0.03, 0xbfa77d, true)
    add(new THREE.BoxGeometry(0.26, 0.32, 0.26).translate(lamp.x, lamp.y, lamp.z), 0xf6d27a, true)
    add(new THREE.BoxGeometry(0.34, 0.07, 0.34).translate(lamp.x, lamp.y + 0.2, lamp.z), DARK, true)
    add(new THREE.BoxGeometry(0.34, 0.07, 0.34).translate(lamp.x, lamp.y - 0.19, lamp.z), DARK, true)
  }

  // ————————————————— 沙洲上长的东西 —————————————————
  const sandAt = (x: number, z: number) => shoalY(x, z, floor)
  // 摆件都往里收一点：全落在沙洲平顶上，不会摆到外沿的斜坡上显得悬在深水里。
  const INSET = 0.88
  const place = (g: THREE.BufferGeometry, x: number, z: number, lift = -0.05) =>
    g.translate(x * INSET, sandAt(x * INSET, z * INSET) + lift, z * INSET)
  const coral = (kind: 'branch' | 'boulder' | 'plate' | 'tube', x: number, z: number, size: number, color: number) => {
    if (kind === 'branch') {
      const count = 5 + Math.floor(random() * 2)
      for (let b = 0; b < count; b++) {
        const angle = (b / count) * Math.PI * 2 + random(),
          lean = 0.3 + random() * 0.45,
          length = size * (0.8 + random() * 0.6)
        const g = new THREE.CylinderGeometry(0.1 * size, 0.2 * size, length, 5, 1, true)
        g.translate(0, length / 2, 0)
        g.rotateZ(Math.cos(angle) * lean).rotateX(Math.sin(angle) * lean)
        place(g, x, z)
        add(g, color)
      }
    } else if (kind === 'boulder') {
      const g = new THREE.IcosahedronGeometry(0.55 * size, 0).scale(1.15, 0.75, 1)
      place(g, x, z, 0.12 * size)
      add(g, color)
    } else if (kind === 'plate') {
      // 桌状珊瑚：一根短柱托着一张圆盘。
      const stalk = new THREE.CylinderGeometry(0.13 * size, 0.2 * size, 0.5 * size, 5, 1, true).translate(0, 0.25 * size, 0)
      const top = new THREE.CylinderGeometry(0.75 * size, 0.6 * size, 0.14 * size, 7).translate(0, 0.56 * size, 0)
      for (const g of [stalk, top]) {
        place(g, x, z)
        add(g, color)
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const height = (0.65 + k * 0.28) * size
        const g = new THREE.CylinderGeometry(0.17 * size, 0.22 * size, height, 6, 1, true)
        g.translate((k - 1) * 0.35 * size, height / 2, (k % 2) * 0.14)
        place(g, x, z)
        add(g, color)
      }
    }
  }
  const weed = (x0: number, z0: number, height: number) => {
    const x = x0 * INSET,
      z = z0 * INSET
    for (let b = 0; b < 3; b++) {
      const dx = (b - 1) * 0.16,
        lean = (random() - 0.5) * 0.5
      let px = x + dx,
        py = sandAt(x + dx, z) - 0.05
      for (let seg = 0; seg < 3; seg++) {
        const h = height / 3
        const g = new THREE.CylinderGeometry(0.02 + (2 - seg) * 0.012, 0.03 + (2 - seg) * 0.014, h, 3, 1, true)
        g.translate(0, h / 2, 0).rotateZ(lean * (seg + 1) * 0.5).translate(px, py, z)
        add(g, seg % 2 ? 0x4f9a5a : 0x3f8a52)
        px += -Math.sin(lean * (seg + 1) * 0.5) * h
        py += Math.cos(lean * (seg + 1) * 0.5) * h
      }
    }
  }
  const corals: [Parameters<typeof coral>[0], number, number, number, number][] = [
    ['branch', -3.3, 4.0, 1.3, 0xff8a4c],
    ['tube', -7.4, 3.0, 1.1, 0xd070e0],
    ['plate', -1.0, 5.0, 1.0, 0xff6f9f],
    ['boulder', 2.4, 4.4, 1.2, 0xffd04a],
    ['branch', 5.2, 3.4, 1.0, 0xff6f9f],
    ['tube', 6.4, -3.0, 1.0, 0xffb347],
    ['branch', -8.6, -2.6, 1.3, 0xd070e0],
    ['plate', -5.0, -4.0, 1.1, 0xff8a6a],
    ['boulder', -2.0, -4.6, 1.3, 0xffc24a],
    ['branch', 1.8, -4.6, 1.15, 0xff8a4c],
    ['boulder', -9.2, 0.6, 1.0, 0x9fd070],
    ['plate', 8.2, 0.8, 0.9, 0xd070e0],
    ['tube', 3.6, -5.4, 0.9, 0xff8a4c],
    ['branch', -10.0, -1.4, 0.9, 0xffd04a],
  ]
  for (const [kind, x, z, size, color] of corals) coral(kind, x, z, size, color)
  for (const [x, z, h] of [
    [-4.2, 4.9, 1.5],
    [-6.2, -4.1, 1.7],
    [0.4, 5.6, 1.3],
    [2.8, -4.4, 1.4],
    [-9.0, 2.6, 1.6],
    [7.0, -1.4, 1.2],
  ] as const)
    weed(x, z, h)
  // 石头：沙洲边缘零散几块，和船尾旁一块大的，轮廓不规则。
  for (const [x, z, s] of [
    [-2.6, 6.6, 0.9],
    [4.8, 5.6, 0.7],
    [9.4, -2.8, 0.8],
    [-9.4, 4.2, 0.8],
    [-6.6, -6.0, 1.0],
    [0.6, -6.4, 0.8],
    [-7.4, 2.2, 1.1],
    [-9.6, -4.4, 0.7],
  ] as const) {
    const g = new THREE.IcosahedronGeometry(1, 0).scale(
      s * (0.9 + random() * 0.4),
      s * (0.5 + random() * 0.3),
      s * (0.9 + random() * 0.4),
    )
    g.rotateY(random() * 6)
    place(g, x, z, s * 0.15)
    add(g, [0xb0a78c, 0x9a9a86, 0xa8ad94][Math.floor(random() * 3)]!)
  }

  // 触礁的礁石：船是撞上暗礁才沉的——船头底下垫着几块大礁，船头一侧有几块探出水面的，
  // 船尾一带零星几块。颜色和形状沿用群岛礁石（偏灰的米色、棱角分明），和岛边的礁石是一家。
  const reefRock = (x: number, z: number, s: number, top: number, squash = 0.75) => {
    const g = new THREE.IcosahedronGeometry(1, 0)
    // 同一位置的顶点拉到同一个偏移上，棱角不裂缝。
    const shifted = new Map<string, THREE.Vector3>()
    const p = g.attributes.position!
    for (let n = 0; n < p.count; n++) {
      const key = `${p.getX(n).toFixed(3)},${p.getY(n).toFixed(3)},${p.getZ(n).toFixed(3)}`
      let o = shifted.get(key)
      if (!o) {
        o = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.4)
        shifted.set(key, o)
      }
      p.setXYZ(n, p.getX(n) * (1 + o.x), p.getY(n) * (1 + o.y), p.getZ(n) * (1 + o.z))
    }
    g.scale(s * (1 + random() * 0.25), s * squash, s * (1 + random() * 0.25))
    g.rotateY(random() * 6)
    g.translate(x, top - s * squash, z)
    add(g, [0xb7b296, 0xa4a68e, 0xc4c0a1, 0xd0c7a7][Math.floor(random() * 4)]!)
  }
  for (const [x, z, s, top, squash] of [
    // 船头底下的礁（顶面就是龙骨的高度，被船体盖住一半）
    [3.2, 1.7, 1.25, -0.5, 0.8],
    [4.5, -1.5, 1.05, -0.2, 0.8],
    [1.8, -2.0, 0.95, -0.9, 0.7],
    // 探出水面的暗礁（顶面略高于海面）
    [3.4, 3.5, 1.0, 0.45, 0.8],
    [6.2, 1.1, 0.8, 0.3, 0.8],
    [0.6, -3.6, 0.85, 0.2, 0.75],
    // 船尾附近的几块，露在沙面上
    [-4.2, 3.1, 0.95, -1.0, 0.7],
    [-8.0, -2.0, 0.8, -1.3, 0.7],
    [-1.2, 3.9, 0.7, -0.9, 0.7],
  ] as const)
    reefRock(x, z, s, top, squash)

  // ————————————————— 遗落的货物（都落在沙面上）—————————————————
  const barrel = (x: number, z: number, tilt: number, lying: boolean, yaw = 0) => {
    const g = new THREE.CylinderGeometry(0.35, 0.35, 0.9, 8, 2)
    const pos = g.attributes.position!
    for (let i = 0; i < pos.count; i++) {
      const bulge = 1 + 0.18 * (1 - Math.abs(pos.getY(i)) / 0.45)
      pos.setX(i, pos.getX(i) * bulge)
      pos.setZ(i, pos.getZ(i) * bulge)
    }
    const hoops = [-0.27, 0.27].map((band) => {
      const h = new THREE.CylinderGeometry(0.4, 0.4, 0.07, 8, 1, true)
      h.translate(0, band, 0)
      return h
    })
    for (const [part, color] of [
      [g, 0xa57643],
      [hoops[0]!, 0x6a7570],
      [hoops[1]!, 0x6a7570],
    ] as const) {
      part.rotateZ(lying ? Math.PI / 2 + tilt : tilt).rotateY(yaw)
      place(part, x, z, lying ? 0.28 : 0.35)
      add(part, color)
    }
  }
  barrel(-6.4, 4.0, 0.1, true, 0.5)
  barrel(-5.4, 5.0, 0.2, false)
  barrel(-9.0, 1.0, -0.3, true, 2.2)
  // 木箱：两只叠着，一只翻在旁边。
  add(place(new THREE.BoxGeometry(0.8, 0.7, 0.8).rotateY(0.3), -3.6, 5.6, 0.3), 0xc6a066)
  add(place(new THREE.BoxGeometry(0.7, 0.6, 0.7).rotateY(-0.1).translate(0.03, 0.65, 0), -3.6, 5.6, 0.3), 0xb18b58)
  add(place(new THREE.BoxGeometry(0.75, 0.6, 0.75).rotateY(0.9).rotateZ(0.5), -1.6, 6.0, 0.3), 0xb18b58)
  // 宝箱：半埋在沙里，盖子微微掀开，包着一圈金边。
  {
    const body = new THREE.BoxGeometry(1.0, 0.55, 0.65).translate(0, 0.27, 0)
    const lid = new THREE.CylinderGeometry(0.33, 0.33, 1.0, 8, 1, false, 0, Math.PI)
    lid.rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 0.62, 0).rotateX(-0.1)
    const band = new THREE.BoxGeometry(0.12, 0.6, 0.7).translate(0.3, 0.3, 0)
    const lock = new THREE.BoxGeometry(0.1, 0.18, 0.72).translate(0, 0.38, 0)
    for (const [g, c] of [
      [body, 0x7a4a2a],
      [lid, 0x8a5a34],
      [band, 0xe0b23c],
      [lock, 0xf0cc58],
    ] as const) {
      g.rotateY(0.5).rotateZ(0.12)
      place(g, 0.2, 6.2, 0)
      add(g, c)
    }
  }
  // 陶罐：一只立着，一只倒着。
  const jar = (x: number, z: number, lying: boolean) => {
    const profile = [
      [0.0, 0.0],
      [0.22, 0.04],
      [0.34, 0.3],
      [0.3, 0.6],
      [0.16, 0.78],
      [0.19, 0.9],
    ].map(([r, y]) => new THREE.Vector2(r, y))
    const g = new THREE.LatheGeometry(profile, 8)
    if (lying) g.rotateZ(Math.PI / 2 - 0.1)
    g.rotateY(random() * 6)
    place(g, x, z, lying ? 0.32 : 0.02)
    add(g, 0xc4673e)
  }
  jar(-7.4, 4.8, false)
  jar(-8.4, 3.5, true)
  // 缆绳盘：一圈。
  {
    const coil = new THREE.TorusGeometry(0.42, 0.075, 4, 12).rotateX(Math.PI / 2)
    place(coil, -2.2, 4.4, 0.08)
    add(coil, 0xcdb27a)
  }
  // 铁锚：横卧在沙上，锚杆、锚冠、两只弯爪、锚环，一截锚链拖向船。
  {
    const iron = 0x6f7d80
    const yaw = 0.7
    const anchorParts: [THREE.BufferGeometry, number][] = [
      [new THREE.BoxGeometry(1.7, 0.13, 0.13), iron],
      [new THREE.BoxGeometry(0.13, 0.13, 0.9).translate(0.55, 0.0, 0), iron],
      [new THREE.TorusGeometry(0.17, 0.035, 4, 8).translate(-0.9, 0, 0), iron],
      [new THREE.BoxGeometry(0.62, 0.11, 0.11).rotateY(0.6).translate(-0.72, 0, 0.34), iron],
      [new THREE.BoxGeometry(0.62, 0.11, 0.11).rotateY(-0.6).translate(-0.72, 0, -0.34), iron],
    ]
    for (const [g, c] of anchorParts) {
      g.rotateY(yaw)
      place(g, -1.0, 7.0, 0.12)
      add(g, c)
    }
    for (let k = 0; k < 6; k++) {
      const x = -1.9 - k * 0.32 - 0.1 * Math.sin(k),
        z = 6.8 - k * 0.28
      const link = new THREE.TorusGeometry(0.09, 0.028, 3, 6).rotateX(Math.PI / 2 * (k % 2 ? 1 : 0.2))
      place(link, x, z, 0.06)
      add(link, iron)
    }
  }
  // 散落的碎木板，半埋在沙里。
  for (const [x, z, len, yaw, tilt] of [
    [-4.4, 3.2, 1.8, 0.4, 0.18],
    [-8.0, 5.0, 1.4, 1.9, -0.12],
    [1.2, 5.2, 1.6, 2.6, 0.1],
    [-5.8, -2.8, 1.5, 0.9, 0.2],
    [4.0, -4.2, 1.7, 0.2, -0.15],
  ] as const) {
    const g = new THREE.BoxGeometry(len, 0.08, 0.26).rotateZ(tilt).rotateY(yaw)
    place(g, x, z, 0.1)
    add(g, WOOD[Math.floor(random() * 4)]!)
  }
  // 水面上漂着的东西：几块木板和一只半沉的桶，比水下的看得清，一眼就知道这儿出过事。
  for (const [x, z, len, yaw] of [
    [8.6, 3.4, 1.9, 0.5],
    [9.6, -1.4, 1.2, 2.2],
    [-10.2, 1.4, 1.5, 1.2],
  ] as const) {
    const g = new THREE.BoxGeometry(len, 0.1, 0.28).rotateY(yaw).translate(x, 0.06, z)
    add(g, 0xc08a4d)
  }
  {
    const g = new THREE.CylinderGeometry(0.33, 0.33, 0.85, 8, 1).rotateZ(Math.PI / 2 - 0.2).translate(10.2, 0.1, 2.0)
    add(g, 0xa57643)
    const hoop = new THREE.CylinderGeometry(0.37, 0.37, 0.07, 8, 1, true).rotateZ(Math.PI / 2 - 0.2).translate(10.2, 0.1, 2.0)
    add(hoop, 0x6a7570)
  }

  // ————————————————— 合并成一块 —————————————————
  const painted = parts.map(({ geometry, color }) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    if (g !== geometry) geometry.dispose()
    g.deleteAttribute('uv')
    g.deleteAttribute('normal')
    if (color !== null) {
      const c = new THREE.Color(color),
        colours = new Float32Array(g.attributes.position!.count * 3)
      for (let i = 0; i < colours.length; i += 3) colours.set([c.r, c.g, c.b], i)
      g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    }
    return g
  })
  const merged = mergeGeometries(painted)
  for (const g of painted) g.dispose()
  if (!merged) throw new Error('wreck geometry merge failed')
  merged.computeVertexNormals()
  return merged
}
