import * as THREE from 'three'
import type { FishLook } from '../../shared/boatFishing'
import {
  type Builder,
  PART_BODY,
  PART_DORSAL,
  PART_PECTORAL,
  PART_TAIL,
  builder,
  ellipsoid,
  finish,
  solidFin,
  spine,
  taperedTube,
  tube,
  triangle,
} from './fishGeometryKit'

type FishShape = FishLook['shape']

export function octopusGeometry(detail: boolean, preview: boolean): THREE.BufferGeometry {
  const b = builder()
  ellipsoid(b, [0, 0.18, 0], [0.23, 0.3, 0.23], PART_BODY)
  const segments = preview ? 13 : detail ? 9 : 5
  for (let arm = 0; arm < 8; arm++) {
    const a = (arm * Math.PI) / 4
    let previous = [Math.cos(a) * 0.12, 0.02, Math.sin(a) * 0.12]
    for (let k = 1; k <= segments; k++) {
      const t = k / segments,
        r = 0.12 + 0.47 * Math.sin(t * 1.9),
        angle = a + t * t * 0.65
      const point = [
        Math.cos(angle) * r,
        -0.08 - 0.14 * Math.sin(t * Math.PI) + t * t * 0.12,
        Math.sin(angle) * r,
      ]
      tube(b, previous, point, 0.047 * (1 - t * 0.87), PART_TAIL)
      if (detail && (preview || k % 2 === 0))
        ellipsoid(b, [point[0]!, point[1]! - 0.025, point[2]!], [0.018, 0.009, 0.018], 6)
      previous = point
    }
  }
  for (const side of [-1, 1]) {
    ellipsoid(b, [side * 0.11, 0.13, 0.2], [0.045, 0.057, 0.03], 6)
    ellipsoid(b, [side * 0.11, 0.13, 0.225], [0.024, 0.033, 0.016], 4)
  }
  return finish(b, preview)
}

/** A continuous tapered body, with ring planes shared between neighbouring sections. */
function curvedBody(b: Builder, points: number[][], radius: number, detail: boolean, taper = 0.72) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...(p as [number, number, number]))),
  )
  const steps = detail ? 24 : 12,
    sides = detail ? 10 : 6
  const section = (step: number, side: number) => {
    const t = step / steps,
      centre = curve.getPoint(t),
      tangent = curve.getTangent(t).normalize()
    const u = new THREE.Vector3(1, 0, 0),
      v = tangent.clone().cross(u).normalize()
    const r = radius * (1 - taper * t),
      angle = (side * Math.PI * 2) / sides
    return centre
      .addScaledVector(u, Math.cos(angle) * r)
      .addScaledVector(v, Math.sin(angle) * r)
      .toArray()
  }
  for (let i = 0; i < steps; i++)
    for (let j = 0; j < sides; j++) {
      const a = section(i, j),
        c = section(i + 1, j),
        d = section(i + 1, j + 1),
        e = section(i, j + 1)
      triangle(b, a, c, d)
      triangle(b, a, d, e)
    }
}

/** Species-specific close and distant silhouettes; all coordinates remain local. */
/**
 * 水母（规划 1.14.0）：半球形的伞、一圈薄薄的伞缘、四条宽宽的口腕，近景再加一圈细触手。
 * 局部坐标：伞缘在 y = 0，伞顶 y = 0.3，口腕和触手往下垂到 y ≈ -0.75；伞半径 0.42。
 * 伞用身体色，伞缘和口腕、触手用尾色（`FishLook.tail`），伞里的四个圈用口腕色——
 * 一个模型给月亮水母（白伞蓝缘）、粉伞水母（粉伞玫红缘）两种配色。
 */
export function jellyfishGeometry(detail: boolean, preview: boolean): THREE.BufferGeometry {
  const b = builder()
  const sides = preview ? 16 : detail ? 12 : 8,
    rows = preview ? 6 : detail ? 5 : 4
  const R = 0.42,
    H = 0.3
  const ring = (k: number, i: number) => {
    const phi = (k / rows) * (Math.PI / 2),
      a = (i / sides) * Math.PI * 2
    return [Math.cos(a) * Math.sin(phi) * R, Math.cos(phi) * H, Math.sin(a) * Math.sin(phi) * R]
  }
  for (let k = 0; k < rows; k++)
    for (let i = 0; i < sides; i++) {
      triangle(b, ring(k, i), ring(k + 1, i + 1), ring(k + 1, i), PART_BODY, [0, 0.1, 0])
      if (k > 0) triangle(b, ring(k, i), ring(k, i + 1), ring(k + 1, i + 1), PART_BODY, [0, 0.1, 0])
    }
  // 伞缘：一圈向外微微翻开的薄边。
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2,
      c = ((i + 1) / sides) * Math.PI * 2
    const top = (angle: number) => [Math.cos(angle) * R, 0, Math.sin(angle) * R]
    const low = (angle: number) => [Math.cos(angle) * R * 1.06, -0.06, Math.sin(angle) * R * 1.06]
    triangle(b, top(a), low(c), low(a), PART_TAIL, [0, 0, 0])
    triangle(b, top(a), top(c), low(c), PART_TAIL, [0, 0, 0])
  }
  // 伞里的四个圈（生殖腺）：近景才画。
  if (detail)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      ellipsoid(b, [Math.cos(a) * 0.15, 0.14, Math.sin(a) * 0.15], [0.07, 0.025, 0.07], 7)
    }
  // 四条口腕：宽宽的飘带，往下垂、末端微微卷。
  for (let arm = 0; arm < 4; arm++) {
    const a = (arm / 4) * Math.PI * 2
    let previous = [Math.cos(a) * 0.07, -0.02, Math.sin(a) * 0.07]
    const segments = detail ? 4 : 3
    for (let k = 1; k <= segments; k++) {
      const t = k / segments
      const point = [
        Math.cos(a) * (0.07 + 0.1 * Math.sin(t * 2.2)),
        -0.02 - 0.55 * t,
        Math.sin(a) * (0.07 + 0.1 * Math.sin(t * 2.2)),
      ]
      taperedTube(b, previous, point, 0.045 * (1 - t * 0.7), 0.045 * (1 - (t + 1 / segments) * 0.55), 7)
      previous = point
    }
  }
  // 一圈细触手：近景才画。
  if (detail)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2
      const length = 0.5 + 0.25 * ((i * 7) % 5) / 4
      taperedTube(
        b,
        [Math.cos(a) * R * 0.98, -0.04, Math.sin(a) * R * 0.98],
        [Math.cos(a) * R * 0.8, -0.04 - length, Math.sin(a) * R * 0.8],
        0.011,
        0.004,
        7,
      )
    }
  return finish(b, preview)
}

export function specialGeometry(shape: FishShape, detail: boolean, variant = ''): THREE.BufferGeometry {
  const b = builder()
  if (shape === 'garden-eel') return gardenEelGeometry(detail)
  if (shape === 'lamprey') return variant === 'moray' ? morayGeometry(detail) : lampreyGeometry(detail)
  if (shape === 'cuttlefish') return cuttlefishGeometry(detail)
  if (shape === 'swallower') return swallowerGeometry(detail)
  if (shape === 'fangtooth') return fangtoothGeometry(detail)
  if (shape === 'sea-slug') return seaSlugGeometry(detail)
  if (shape === 'seahorse') {
    // Upright plated body, horse-shaped head and curled tail.
    const body = [
      [0, 0.3, 0.03],
      [0, 0.12, 0.08],
      [0, -0.08, 0.04],
      [0, -0.22, -0.05],
      [0, -0.29, -0.17],
      [0, -0.22, -0.25],
      [0, -0.15, -0.18],
    ]
    curvedBody(b, body, 0.085, detail)
    ellipsoid(b, [0, 0.31, 0.13], [0.075, 0.1, 0.13], PART_BODY)
    // Tubular snout tapering toward the tip.
    tube(b, [0, 0.29, 0.18], [0, 0.27, 0.27], 0.032, PART_BODY)
    tube(b, [0, 0.27, 0.27], [0, 0.25, 0.35], 0.022, PART_BODY)
    for (const side of [-1, 1]) ellipsoid(b, [side * 0.07, 0.34, 0.15], [0.016, 0.016, 0.015], 4)
    solidFin(b, [0, 0.05, 0.03], [0, 0.12, -0.12], [0, -0.08, 0.01], PART_DORSAL, [0, 0, 0.04])
    // Small bony-plate ridges along the trunk (visible in the close-up).
    if (detail) {
      for (let i = 0; i < 6; i++) {
        const y = 0.22 - i * 0.08
        for (const side of [-1, 1])
          ellipsoid(b, [side * 0.075, y, 0.04], [0.012, 0.004, 0.025], PART_BODY)
      }
      // Small coronet (crown) on top of the head.
      ellipsoid(b, [0, 0.4, 0.1], [0.025, 0.03, 0.025], PART_BODY)
    }
  } else {
    // The body is one connected volume; jaw, eyes and fins overlap its surface.
    // 黑叉齿鱼、尖牙鱼各有专属几何，这条通用分支现在只剩安康鱼在用。
    const monk = shape === 'monkfish'
    const rings: readonly (readonly [number, number, number])[] = monk
      ? [
          [0.42, 0.055, 0.12],
          [0.32, 0.095, 0.24],
          [0.12, 0.13, 0.27],
          [-0.08, 0.115, 0.21],
          [-0.27, 0.075, 0.11],
          [-0.4, 0.035, 0.045],
        ]
      : [
          [0.43, 0.055, 0.06],
          [0.32, 0.085, 0.085],
          [0.12, 0.12, 0.11],
          [-0.08, 0.11, 0.095],
          [-0.27, 0.065, 0.055],
          [-0.4, 0.025, 0.025],
        ]
    const sides = detail ? 12 : 6
    const point = (k: number, i: number) => {
      const [z, h, w] = rings[k]!,
        a = (i * Math.PI * 2) / sides
      return [Math.sin(a) * w, Math.cos(a) * h, z]
    }
    for (let i = 0; i < sides; i++) triangle(b, [0, 0, 0.47], point(0, i), point(0, i + 1))
    for (let k = 0; k < rings.length - 1; k++)
      for (let i = 0; i < sides; i++) {
        triangle(b, point(k, i), point(k + 1, i), point(k + 1, i + 1))
        triangle(b, point(k, i), point(k + 1, i + 1), point(k, i + 1))
      }
    for (let i = 0; i < sides; i++)
      triangle(b, [0, 0, -0.41], point(rings.length - 1, i + 1), point(rings.length - 1, i))
    for (const side of [-1, 1]) {
      const x = monk ? 0.225 : 0.08
      const y = monk ? 0.035 : 0.025
      ellipsoid(b, [side * x, y, 0.28], [0.012, 0.014, 0.012], 4)
      const root = [side * (monk ? 0.22 : 0.09), -0.02, 0.04]
      solidFin(
        b,
        root,
        [side * (monk ? 0.38 : 0.23), -0.09, -0.16],
        [root[0]!, -0.07, -0.2],
        PART_PECTORAL,
        root,
      )
    }
    const tail = [0, 0, -0.4]
    solidFin(b, tail, [0, 0.14, -0.56], [0, -0.14, -0.56], PART_TAIL, tail)
    const dorsal = [0, monk ? 0.12 : 0.11, 0]
    solidFin(
      b,
      dorsal,
      [0, dorsal[1]! + 0.1, -0.14],
      [0, dorsal[1]! * 0.7, -0.23],
      PART_DORSAL,
      dorsal,
    )
    if (monk) {
      // The illicium (lure stalk) grows from behind the head, curves forward.
      tube(b, [0, 0.12, 0.22], [0, 0.16, 0.28], 0.009, PART_DORSAL)
      tube(b, [0, 0.16, 0.28], [0, 0.19, 0.35], 0.007, PART_DORSAL)
      tube(b, [0, 0.19, 0.35], [0, 0.18, 0.41], 0.005, PART_DORSAL)
      ellipsoid(b, [0, 0.18, 0.41], [0.016, 0.016, 0.016], 7)
      // Wide lower jaw extending beyond the head, giving the typical angler profile.
      if (detail) {
        ellipsoid(b, [0, -0.06, 0.36], [0.18, 0.025, 0.1], PART_BODY)
        for (let i = -3; i <= 3; i++)
          spine(b, [i * 0.04, -0.04, 0.44], [i * 0.04, -0.08, 0.46], 0.006, 6)
      }
    }
  }
  return finish(b, detail)
}

/**
 * 花园鳗：住在垂直沙洞里，只探出三分之一到三分之二的身子；细长、几乎直立，头微微前倾（+z）。
 * 沙丘用尾部件（颜色取 look.tail，配成沙色），着色器里沙丘不摆、只有探出的上身轻晃。
 * 局部坐标与其他鱼一致：z 向前；身体从头（z 最大）到埋沙处（z 最小）单调后退，
 * 这样 aAlong 仍然是"头 → 尾"的合法参数。
 */
function gardenEelGeometry(detail: boolean): THREE.BufferGeometry {
  const b = builder()
  // Real garden eels are very thin (about 1:9 diameter to exposed length) and stand
  // almost upright, bending forward only at the head.
  const points = [
    [0, 0.6, 0.1],
    [0, 0.6, 0.06],
    [0, 0.54, 0.01],
    [0, 0.42, -0.03],
    [0, 0.28, -0.06],
    [0, 0.14, -0.08],
    [0, 0.02, -0.09],
  ]
  curvedBody(b, points, 0.034, detail)
  // Short blunt head: large yellow eyes sit close to an upturned mouth.
  ellipsoid(b, [0, 0.6, 0.085], [0.036, 0.034, 0.05], PART_BODY)
  for (const side of [-1, 1]) {
    ellipsoid(b, [side * 0.028, 0.612, 0.09], [0.022, 0.022, 0.022], 7)
    ellipsoid(b, [side * 0.045, 0.614, 0.094], [0.01, 0.012, 0.012], 4)
  }
  ellipsoid(b, [0, 0.592, 0.128], [0.016, 0.006, 0.01], 6)
  sandMound(b, [0, 0, -0.09], detail)
  return finish(b, detail)
}

/**
 * 沙洞口的小沙丘：一圈圈旋转出来的穹顶，洞口一圈隆起的沙唇，中间凹下去；
 * 半径按角度轻微起伏，不是规整圆。全部是尾部件，着色器里不摆动。
 */
function sandMound(b: Builder, center: number[], detail: boolean) {
  // [半径, 高度]：从外缘往洞口。
  const profile = [
    [0.21, -0.03],
    [0.19, 0.0],
    [0.14, 0.03],
    [0.085, 0.05],
    [0.055, 0.052],
    [0.038, 0.03],
  ]
  const sides = detail ? 20 : 12
  const at = (ring: number, side: number) => {
    const angle = (side * Math.PI * 2) / sides
    const wobble = 1 + 0.09 * Math.sin(angle * 3 + 1) + 0.05 * Math.sin(angle * 7)
    const [r, h] = profile[ring]!
    return [
      center[0]! + Math.cos(angle) * r! * wobble,
      center[1]! + h! + (ring > 0 ? 0.008 * Math.sin(angle * 5 + ring) : 0),
      center[2]! + Math.sin(angle) * r! * wobble,
    ]
  }
  for (let ring = 0; ring < profile.length - 1; ring++)
    for (let side = 0; side < sides; side++) {
      const outer = at(ring, side),
        outerNext = at(ring, side + 1),
        inner = at(ring + 1, side),
        innerNext = at(ring + 1, side + 1)
      triangle(b, outer, outerNext, innerNext, PART_TAIL)
      triangle(b, outer, innerNext, inner, PART_TAIL)
    }
}

/**
 * 火焰乌贼：侧面看是一个圆鼓的外套膜加前下方的头，一圈荷叶边似的鳍裙挂在两侧，
 * 短腕撑在海底，两根长触腕向前卷起。常态是深褐身子带黄白花纹（受惊/求偶才变艳），
 * 鳍裙、腕、叶状突起走"尾"色（赭褐）。
 * 局部坐标：z 向前，y 向上，鳍裙在身体两侧下缘，侧视和正视都看得见。
 */
function cuttlefishGeometry(detail: boolean): THREE.BufferGeometry {
  const b = builder()
  const mantleHalfWidth = (z: number) => 0.17 * Math.sqrt(Math.max(0, 1 - ((z + 0.1) / 0.34) ** 2))
  ellipsoid(b, [0, 0.15, -0.1], [0.17, 0.17, 0.34], PART_BODY)
  ellipsoid(b, [0, 0.13, -0.02], [0.16, 0.15, 0.26], PART_BODY)
  // Head sits low at the front, with a beak between the arms.
  ellipsoid(b, [0, 0.1, 0.27], [0.125, 0.115, 0.11], PART_BODY)
  ellipsoid(b, [0, 0.05, 0.36], [0.02, 0.016, 0.02], 4)
  for (const side of [-1, 1]) {
    ellipsoid(b, [side * 0.1, 0.15, 0.265], [0.05, 0.052, 0.052], 7)
    ellipsoid(b, [side * 0.12, 0.152, 0.272], [0.042, 0.046, 0.046], 4)
    ellipsoid(b, [side * 0.148, 0.17, 0.295], [0.012, 0.012, 0.012], 6)
  }
  // Ruffled fin skirt: a hanging fringe whose lower edge undulates along the body.
  const segments = detail ? 12 : 7
  for (const side of [-1, 1]) {
    for (let i = 0; i < segments; i++) {
      const edge = (k: number) => {
        const z = 0.18 - (k / segments) * 0.58
        const wave = 0.012 * Math.sin(k * 1.9)
        const inner = [side * mantleHalfWidth(z) * 0.92, 0.1, z]
        const outer = [side * (mantleHalfWidth(z) + 0.065), 0.03 + wave, z - 0.005]
        return { inner, outer }
      }
      const p = edge(i),
        q = edge(i + 1)
      solidFin(b, p.inner, p.outer, q.inner, 7, p.inner)
      solidFin(b, q.inner, p.outer, q.outer, 7, p.inner)
    }
    // Short arms planted on the sea floor, with two longer curled feeding tentacles.
    for (let i = 0; i < 4; i++) {
      const x = side * (0.025 + i * 0.03)
      const base = [x, 0.05, 0.31]
      const middle = [x * 1.3, 0.0, 0.4 + i * 0.01]
      const tip = [x * 1.6, -0.06, 0.45 + i * 0.015]
      taperedTube(b, base, middle, 0.03, 0.022, PART_TAIL)
      taperedTube(b, middle, tip, 0.022, 0.008, PART_TAIL)
      if (detail) ellipsoid(b, middle, [0.014, 0.014, 0.014], 7)
    }
    const feeler = [
      [side * 0.05, 0.1, 0.34],
      [side * 0.08, 0.1, 0.48],
      [side * 0.1, 0.14, 0.58],
      [side * 0.1, 0.19, 0.64],
    ]
    for (let k = 0; k < feeler.length - 1; k++)
      taperedTube(b, feeler[k]!, feeler[k + 1]!, 0.018 - k * 0.003, 0.015 - k * 0.003, PART_TAIL)
    if (detail)
      ellipsoid(b, [feeler[3]![0]!, feeler[3]![1]!, feeler[3]![2]!], [0.024, 0.024, 0.03], 7)
  }
  // Three pairs of large flat flap papillae on the mantle (a defining trait), plus a few small warts.
  for (const side of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const z = -0.3 + i * 0.13,
        x = side * 0.07
      const rise = Math.sqrt(Math.max(0, 1 - (x / 0.17) ** 2 - ((z + 0.1) / 0.34) ** 2))
      ellipsoid(b, [x, 0.15 + 0.17 * rise, z], [0.034, 0.014, 0.045], 7)
    }
  if (detail)
    for (let i = 0; i < 8; i++) {
      const z = -0.36 + (i % 4) * 0.12,
        x = (Math.floor(i / 4) * 2 - 1) * 0.02
      const rise = Math.sqrt(Math.max(0, 1 - (x / 0.17) ** 2 - ((z + 0.1) / 0.34) ** 2))
      if (rise > 0.2) ellipsoid(b, [x, 0.15 + 0.17 * rise, z], [0.009, 0.009, 0.009], 7)
    }
  return finish(b, detail)
}

/**
 * 海蛞蝓（裸鳃类，照 Chromodoris annae 的样子做：群青蓝身、黑色细描边、边缘一圈橙黄细线、鳃和嗅角橙黄）：扁长的蓝色身体，一圈荷叶边外套膜，
 * 前端两根褶皱嗅角，背后一朵羽毛状的鳃花。外套膜边、嗅角、鳃都走"尾"色（橙），
 * 背上一道浅色中线用牙色部件。着色器里外套膜边起伏、鳃花轻摆。
 */
function seaSlugGeometry(detail: boolean): THREE.BufferGeometry {
  const b = builder()
  ellipsoid(b, [0, -0.03, 0], [0.19, 0.06, 0.43], PART_BODY)
  ellipsoid(b, [0, 0.04, 0], [0.2, 0.115, 0.44], PART_BODY)
  ellipsoid(b, [0, 0.05, 0.05], [0.17, 0.12, 0.36], PART_BODY)
  // Pale dorsal line between the rhinophores and the gills.
  ellipsoid(b, [0, 0.162, 0.1], [0.02, 0.017, 0.22], 6)
  // Ruffled mantle skirt in body blue, a thin black outline, then a thin yellow-orange rim.
  const sides = detail ? 36 : 20
  const ring = (side: number, level: number) => {
    const angle = (side * Math.PI * 2) / sides
    const ruffle = 1 + 0.03 * Math.sin(angle * 9) + 0.02 * Math.sin(angle * 4)
    const reach = [1.0, 1.1, 1.125, 1.16][level]!
    const lift = [0.06, 0.005, -0.012, -0.04][level]!
    return [
      Math.cos(angle) * 0.2 * reach * ruffle,
      lift + (level > 0 ? 0.014 * Math.sin(angle * 9 + 1) : 0),
      Math.sin(angle) * 0.44 * reach * ruffle,
    ]
  }
  for (let side = 0; side < sides; side++)
    for (const [outer, inner, part] of [
      [1, 0, PART_BODY],
      [2, 1, 4],
      [3, 2, 7],
    ] as const) {
      triangle(b, ring(side, outer), ring(side + 1, outer), ring(side + 1, inner), part)
      triangle(b, ring(side, outer), ring(side + 1, inner), ring(side, inner), part)
    }
  // The black dash between the rhinophores that marks this species.
  ellipsoid(b, [0, 0.178, 0.265], [0.012, 0.007, 0.03], 4)
  // Two lamellate rhinophores at the front.
  for (const side of [-1, 1]) {
    taperedTube(b, [side * 0.05, 0.14, 0.27], [side * 0.06, 0.27, 0.25], 0.024, 0.014, 7)
    ellipsoid(b, [side * 0.06, 0.285, 0.25], [0.018, 0.03, 0.018], 7)
    if (detail)
      for (let i = 0; i < 4; i++)
        ellipsoid(
          b,
          [side * (0.052 + i * 0.003), 0.16 + i * 0.026, 0.265 - i * 0.005],
          [0.03, 0.006, 0.03],
          7,
        )
  }
  // Feathery gill rosette on the back: plumes curling outwards from a ring.
  const plumes = detail ? 8 : 6
  const centre = [0, 0.14, -0.17]
  for (let i = 0; i < plumes; i++) {
    const a = (i / plumes) * Math.PI * 2
    const dx = Math.cos(a),
      dz = Math.sin(a)
    const base = [centre[0]! + dx * 0.025, centre[1]!, centre[2]! + dz * 0.025]
    const mid = [centre[0]! + dx * 0.075, centre[1]! + 0.1, centre[2]! + dz * 0.075]
    const tip = [centre[0]! + dx * 0.14, centre[1]! + 0.13, centre[2]! + dz * 0.14]
    taperedTube(b, base, mid, 0.018, 0.014, 7)
    taperedTube(b, mid, tip, 0.014, 0.005, 7)
    if (detail) ellipsoid(b, mid, [0.016, 0.016, 0.016], 7)
  }
  return finish(b, detail)
}

/**
 * 海七鳃鳗：无鳞、无成对鳍的圆筒身，前粗后渐扁；吸盘口朝前，里面一圈圈尖钩齿；
 * 眼睛紧挨吸盘后面，其后是每侧七个鳃孔（鳃孔在着色器里画）；背上两个分得很开的背鳍，
 * 第二背鳍与尾鳍褶连成一片。体色褐黄带绿，背上深色大理石状斑（着色器里画）。
 */
/**
 * 裸胸鳝（规划 1.14.0 B1b）：和七鳃鳗共用游动的身子（形状 `lamprey`），但长相不同——
 * 没有吸盘，是一张带牙的大嘴（下颌微张）；眼睛小而高；一条连续的背鳍从头后一直滚到尾尖；
 * 没有胸鳍；头后一个小小的鳃孔。身子比七鳃鳗粗一点，头最粗。
 */
function morayGeometry(detail: boolean): THREE.BufferGeometry {
  const b = builder()
  const points = [
    [0, 0.045, 0.46],
    [0, 0.055, 0.3],
    [0, 0.02, 0.1],
    [0, 0, -0.1],
    [0, -0.035, -0.3],
    [0, -0.05, -0.48],
  ]
  curvedBody(b, points, 0.078, detail, 0.85)
  // 头：比身子粗一圈，吻部长而钝。
  ellipsoid(b, [0, 0.05, 0.42], [0.088, 0.082, 0.13], PART_BODY)
  ellipsoid(b, [0, 0.04, 0.5], [0.05, 0.045, 0.08], PART_BODY)
  // 下颌：略往下张开，露出口腔（深色）和一排牙。
  ellipsoid(b, [0, 0.0, 0.47], [0.045, 0.02, 0.1], PART_BODY)
  ellipsoid(b, [0, 0.022, 0.5], [0.04, 0.008, 0.075], 4)
  const teeth = detail ? 7 : 4
  for (let i = 0; i < teeth; i++) {
    const z = 0.43 + (i / Math.max(1, teeth - 1)) * 0.14
    for (const side of [-1, 1]) {
      spine(b, [side * 0.034, 0.028, z], [side * 0.03, 0.006, z + 0.004], 0.005, 6)
      spine(b, [side * 0.032, 0.02, z], [side * 0.028, 0.04, z + 0.004], 0.005, 6)
    }
  }
  // 前鼻孔：吻部尖上两根小管子。
  for (const side of [-1, 1]) tube(b, [side * 0.02, 0.085, 0.54], [side * 0.02, 0.108, 0.545], 0.008, PART_BODY)
  // 眼睛：小，高，偏前。
  for (const side of [-1, 1]) ellipsoid(b, [side * 0.052, 0.082, 0.45], [0.011, 0.011, 0.011], 4)
  // 头后的鳃孔：一个小暗点。
  for (const side of [-1, 1]) ellipsoid(b, [side * 0.07, 0.03, 0.27], [0.006, 0.012, 0.012], 4)
  // 连续的背鳍：一条带子从头后一路滚到尾尖，高度中间大、两头渐没；根埋进身子里。
  const finTop = detail ? 18 : 10
  const spine3 = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...(p as [number, number, number]))))
  const ridge = (k: number): [number[], number[]] => {
    // 沿着身体中线取点（和 `curvedBody` 同一条曲线、同一个收细），根埋在背上。
    const t = 0.2 + (k / finTop) * 0.8
    const c = spine3.getPoint(t)
    const radius = 0.078 * (1 - 0.85 * t)
    const h = 0.012 + 0.05 * Math.sin(Math.min(1, (k / finTop) * 1.15) * Math.PI) ** 0.8 * (1 - 0.4 * (k / finTop))
    const base = c.y + radius * 0.55
    return [
      [0, base, c.z],
      [0, base + radius * 0.5 + h, c.z],
    ]
  }
  for (let k = 0; k < finTop; k++) {
    const [a0, a1] = ridge(k),
      [c0, c1] = ridge(k + 1)
    const part = k >= finTop - 3 ? PART_TAIL : PART_DORSAL
    triangle(b, a0, a1, c1, part, a0)
    triangle(b, a0, c1, c0, part, a0)
  }
  return finish(b, detail)
}

function lampreyGeometry(detail: boolean): THREE.BufferGeometry {
  const b = builder()
  const points = [
    [0, 0.04, 0.48],
    [0, 0.06, 0.3],
    [0, 0.02, 0.1],
    [0, 0, -0.1],
    [0, -0.04, -0.3],
    [0, -0.06, -0.48],
  ]
  curvedBody(b, points, 0.065, detail, 0.42)
  ellipsoid(b, [0, 0.04, 0.46], [0.056, 0.052, 0.052], PART_BODY)
  for (const side of [-1, 1]) ellipsoid(b, [side * 0.046, 0.064, 0.41], [0.011, 0.011, 0.011], 4)
  // Oral disc: a lipped funnel facing forward with the mouth dark inside and rings of hooked teeth.
  ellipsoid(b, [0, 0.04, 0.495], [0.058, 0.058, 0.022], PART_BODY)
  ellipsoid(b, [0, 0.04, 0.512], [0.04, 0.04, 0.008], 4)
  const rings = detail
    ? [
        [0.034, 10],
        [0.022, 7],
      ]
    : [[0.03, 8]]
  for (const [radius, count] of rings as [number, number][])
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + radius
      const x = Math.sin(angle) * radius,
        y = 0.04 + Math.cos(angle) * radius
      // Teeth lean slightly inward, like the hooks of the real disc.
      spine(b, [x, y, 0.513], [x * 0.8, 0.04 + (y - 0.04) * 0.8, 0.536], 0.006, 6)
    }
  // Two widely spaced dorsal fins, the second flowing into the tail fold; roots sink into the body.
  solidFin(b, [0, 0.0, -0.06], [0, 0.1, -0.15], [0, -0.02, -0.23], PART_DORSAL, [0, 0, -0.06])
  solidFin(
    b,
    [0, -0.025, -0.27],
    [0, 0.075, -0.37],
    [0, -0.055, -0.46],
    PART_DORSAL,
    [0, -0.025, -0.27],
  )
  solidFin(b, [0, -0.06, -0.4], [0, 0.04, -0.52], [0, -0.08, -0.52], PART_TAIL, [0, -0.06, -0.4])
  solidFin(b, [0, -0.07, -0.4], [0, -0.08, -0.52], [0, -0.15, -0.49], PART_TAIL, [0, -0.07, -0.4])
  return finish(b, detail)
}

/**
 * 黑叉齿鱼（Chiasmodon niger）：全身褐黑、无鳞、细长，最长约 25 cm；下颌比上颌长、向前伸出，
 * 上下颌前部有长而后弯的钩牙；上颌能张得很大，胃极能撑开，能吞下比自己还长的猎物，
 * 所以肚子是整条鱼最醒目的特征：前半截细、肚子鼓起来。眼睛大小普通，偏高；鳍都小。
 * 颜色只有深褐黑，靠"牙的反光、眼圈、鼓起的肚皮"区分各部位，不靠亮色。
 */
function swallowerGeometry(detail: boolean): THREE.BufferGeometry {
  const b = builder()
  // [z, 体高, 体宽]：窄吻、头不大、中段稍粗，往后很细。肚子另用椭球叠出来。
  const rings = [
    [0.4, 0.04, 0.045],
    [0.3, 0.085, 0.09],
    [0.16, 0.112, 0.105],
    [0.0, 0.105, 0.098],
    [-0.18, 0.08, 0.07],
    [-0.34, 0.046, 0.04],
    [-0.42, 0.028, 0.026],
  ] as const
  const sides = detail ? 12 : 6
  const point = (k: number, i: number) => {
    const [z, h, w] = rings[k]!,
      a = (i * Math.PI * 2) / sides
    return [Math.sin(a) * w, Math.cos(a) * h, z]
  }
  for (let i = 0; i < sides; i++) triangle(b, [0, 0, 0.43], point(0, i), point(0, i + 1))
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < sides; i++) {
      triangle(b, point(k, i), point(k + 1, i), point(k + 1, i + 1))
      triangle(b, point(k, i), point(k + 1, i + 1), point(k, i + 1))
    }
  for (let i = 0; i < sides; i++)
    triangle(b, [0, 0, -0.45], point(rings.length - 1, i + 1), point(rings.length - 1, i))
  // The stretchable stomach: a bulge under the middle of the body, with paler stretched skin.
  ellipsoid(b, [0, -0.085, -0.02], [0.095, 0.1, 0.2], PART_BODY)
  ellipsoid(b, [0, -0.125, -0.02], [0.07, 0.05, 0.16], 7)
  // The lower jaw runs past the upper one; the mouth line between them is darkened in the shader.
  ellipsoid(b, [0, -0.062, 0.34], [0.05, 0.026, 0.15], PART_BODY)
  ellipsoid(b, [0, -0.052, 0.47], [0.02, 0.016, 0.04], PART_BODY)
  // Long, hooked teeth leaning backwards: lower ones point up, upper ones point down.
  const teeth = detail ? 6 : 3
  for (let i = 0; i < teeth; i++) {
    const z = 0.27 + (i / Math.max(1, teeth - 1)) * 0.19
    const long = i >= teeth - 2 ? 1.5 : 1
    for (const side of [-1, 1]) {
      spine(b, [side * 0.026, -0.044, z], [side * 0.022, -0.044 + 0.045 * long, z - 0.022], 0.0055, 6)
      spine(b, [side * 0.024, -0.012, z - 0.01], [side * 0.02, -0.012 - 0.04 * long, z - 0.03], 0.005, 6)
    }
  }
  // Ordinary-sized, high-set eyes: dark pupil in a paler brown ring so they read on a black head.
  for (const side of [-1, 1]) {
    ellipsoid(b, [side * 0.07, 0.05, 0.27], [0.03, 0.032, 0.03], 7)
    ellipsoid(b, [side * 0.082, 0.052, 0.272], [0.018, 0.022, 0.022], 4)
  }
  // Small fins: rounded pectorals low behind the head, a modest dorsal and anal set far back.
  for (const side of [-1, 1]) {
    const root = [side * 0.1, -0.03, 0.1]
    solidFin(b, root, [side * 0.17, -0.07, 0.0], [side * 0.1, -0.05, -0.04], PART_PECTORAL, root)
  }
  const dorsal = [0, 0.095, -0.14]
  solidFin(b, dorsal, [0, 0.16, -0.22], [0, 0.07, -0.3], PART_DORSAL, dorsal)
  const anal = [0, -0.07, -0.16]
  solidFin(b, anal, [0, -0.13, -0.24], [0, -0.05, -0.31], PART_DORSAL, anal)
  const tail = [0, 0, -0.42]
  solidFin(b, tail, [0, 0.09, -0.55], [0, -0.09, -0.55], PART_TAIL, tail)
  return finish(b, detail)
}

/**
 * 尖牙鱼（Anoplogaster cornuta）：短而深的身子，头和嘴大得出奇，最长约 18 cm；成鱼近黑到深褐。
 * 辨识点：下颌两根长牙（相对身体可能是所有鱼里最大的，闭嘴时插进上颌的小窝）、
 * 头上和腮盖后的短棘（学名 cornuta = 有角）、小眼睛、身体两侧一条深色侧线、短小的鳍。
 */
function fangtoothGeometry(detail: boolean): THREE.BufferGeometry {
  const b = builder()
  // [z, 体高, 体宽]：头占身长近一半，最深处在头后，往尾很快收细。
  const rings = [
    [0.42, 0.07, 0.07],
    [0.3, 0.17, 0.15],
    [0.12, 0.2, 0.16],
    [-0.04, 0.17, 0.13],
    [-0.2, 0.105, 0.08],
    [-0.34, 0.05, 0.04],
    [-0.42, 0.03, 0.028],
  ] as const
  const sides = detail ? 12 : 6
  const point = (k: number, i: number) => {
    const [z, h, w] = rings[k]!,
      a = (i * Math.PI * 2) / sides
    return [Math.sin(a) * w, Math.cos(a) * h, z]
  }
  for (let i = 0; i < sides; i++) triangle(b, [0, 0, 0.46], point(0, i), point(0, i + 1))
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < sides; i++) {
      triangle(b, point(k, i), point(k + 1, i), point(k + 1, i + 1))
      triangle(b, point(k, i), point(k + 1, i + 1), point(k, i + 1))
    }
  for (let i = 0; i < sides; i++)
    triangle(b, [0, 0, -0.45], point(rings.length - 1, i + 1), point(rings.length - 1, i))
  // Heavy lower jaw and the dark gape between the jaws.
  ellipsoid(b, [0, -0.09, 0.3], [0.095, 0.05, 0.18], PART_BODY)
  ellipsoid(b, [0, -0.055, 0.32], [0.085, 0.018, 0.15], 4)
  // The two huge lower fangs, standing up beside the snout, plus small teeth along both jaws.
  for (const side of [-1, 1]) {
    spine(b, [side * 0.045, -0.075, 0.395], [side * 0.04, 0.12, 0.44], 0.017, 6)
    if (detail)
      for (let i = 0; i < 5; i++) {
        const z = 0.2 + i * 0.045
        spine(b, [side * 0.09, -0.05, z], [side * 0.088, -0.095, z - 0.008], 0.005, 6)
        spine(b, [side * 0.08, -0.058, z], [side * 0.078, -0.015, z - 0.008], 0.005, 6)
      }
  }
  // Small eyes, a paler socket ring so they read on the dark head.
  for (const side of [-1, 1]) {
    ellipsoid(b, [side * 0.138, 0.06, 0.27], [0.026, 0.028, 0.026], 7)
    ellipsoid(b, [side * 0.15, 0.062, 0.272], [0.015, 0.018, 0.018], 4)
  }
  // Short head spines (cornuta = horned): a row along the crown and one back from each cheek.
  const crown = detail ? 4 : 2
  for (let i = 0; i < crown; i++) {
    const z = 0.34 - i * 0.075
    for (const side of [-1, 1]) {
      const y = 0.15 + 0.02 * Math.sin((i / crown) * Math.PI)
      spine(b, [side * 0.05, y - 0.02, z], [side * 0.058, y + 0.03, z - 0.025], 0.011, 7)
    }
  }
  for (const side of [-1, 1])
    spine(b, [side * 0.15, -0.03, 0.1], [side * 0.18, -0.06, 0.03], 0.014, 7)
  // The lateral line: an open groove along each side, drawn as a thin dark ribbon.
  const lineZ = detail ? [0.2, 0.1, 0.0, -0.1, -0.2, -0.3] : [0.15, -0.05, -0.25]
  const width = (z: number) => {
    for (let k = 0; k < rings.length - 1; k++) {
      const [z0, , w0] = rings[k]!,
        [z1, , w1] = rings[k + 1]!
      if (z <= z0 && z >= z1) return w1 + ((w0 - w1) * (z - z1)) / (z0 - z1)
    }
    return 0.03
  }
  for (const side of [-1, 1])
    for (let i = 0; i < lineZ.length - 1; i++) {
      const [a, c] = [lineZ[i]!, lineZ[i + 1]!]
      tube(b, [side * width(a) * 1.02, 0.02, a], [side * width(c) * 1.02, 0.015, c], 0.005, 4)
    }
  // Stubby fins and a short rounded-fork tail.
  for (const side of [-1, 1]) {
    const root = [side * 0.15, -0.06, 0.08]
    solidFin(b, root, [side * 0.22, -0.1, 0.0], [side * 0.14, -0.08, -0.05], PART_PECTORAL, root)
  }
  const dorsal = [0, 0.15, -0.1]
  solidFin(b, dorsal, [0, 0.22, -0.2], [0, 0.1, -0.3], PART_DORSAL, dorsal)
  const anal = [0, -0.1, -0.14]
  solidFin(b, anal, [0, -0.17, -0.23], [0, -0.07, -0.3], PART_DORSAL, anal)
  const tail = [0, 0, -0.4]
  solidFin(b, tail, [0, 0.11, -0.54], [0, -0.11, -0.54], PART_TAIL, tail)
  return finish(b, detail)
}
