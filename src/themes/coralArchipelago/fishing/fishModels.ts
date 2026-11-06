import * as THREE from 'three'
import {
  isKeepsakeShape,
  isOddityShape,
  type FishLook,
  type OddityShape,
} from '../../shared/boatFishing'
import { oddityGeometry } from './oddityModels'
import type { LowPolyModelContext } from '../../shared/lowPolyModelContext'

/**
 * 鱼的低面模型：三种几何体（普通鱼 / 魟 / 盘），全部画成实例化网格。
 *
 * 对标参考视频 探索8/9 的鱼：细长纺锤身、分叉尾，游的时候是**后半截身体在摆**，不是一片
 * 尾巴整片转。摆动、扇翼、花纹、被海水染色都在着色器里算，每条鱼只是一个实例：
 *
 * - 几何属性 `aAlong`（鼻尖 0 → 尾梢 1）、`aPart`（身体 / 尾 / 背鳍 / 胸鳍）、`aAnchor`
 *   （鳍的根部，鳍按它缩放）、`aSpan`（魟的翼展位置）；
 * - 实例属性 `aColor` / `aAccent` / `aTail`（身体、花纹、尾鳍颜色），`aPattern`
 *   （花纹种类、道数、鼓气程度），`aSwim`（摆动相位、幅度），`aFin`（背鳍、胸鳍放大倍数）。
 *
 * 局部坐标：+z 朝前（鼻尖在 z = 0.5），体长 1；实例矩阵负责体长、朝向和位置。
 */

/** 会游的鱼的形状（钓上来的怪东西不算，它们在 `oddityModels.ts`）。 */
export type FishShape = Exclude<FishLook['shape'], OddityShape>

import {
  PART_BODY,
  PART_DORSAL,
  PART_PECTORAL,
  PART_TAIL,
  builder,
  ellipsoid,
  finish,
  solidFin,
  spine,
  tube,
  triangle,
} from './fishGeometryKit'
import { jellyfishGeometry, octopusGeometry, specialGeometry } from './fishSpecialShapes'
import { bodyAnatomy } from './fishBodies'
import { newMarineGeometry } from './newMarineShapes'

/** 普通鱼：六棱纺锤身（顶、底各一条脊），分叉尾，背鳍，一对胸鳍。约 70 面。 */
function fishGeometry(
  shape: FishShape,
  detail: boolean,
  preview: boolean,
  variant: string,
): THREE.BufferGeometry {
  const b = builder()
  // 身子的截面表和高宽：见 `fishBodies.ts`（新鱼只在那里填一行）。
  const body = bodyAnatomy(shape, variant)
  const rings = body.rings
  const H = body.height,
    W = body.width,
    SIDES = preview ? 12 : 6
  const ring = (k: number, i: number) => {
    const [z, h, w] = rings[k]!
    const a = (i / SIDES) * Math.PI * 2
    return [Math.sin(a) * W * w, Math.cos(a) * H * h, z]
  }
  const nose = [0, 0, 0.5]
  for (let i = 0; i < SIDES; i++) triangle(b, nose, ring(0, i), ring(0, i + 1))
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < SIDES; i++) {
      triangle(b, ring(k, i), ring(k + 1, i), ring(k + 1, i + 1))
      triangle(b, ring(k, i), ring(k + 1, i + 1), ring(k, i + 1))
    }
  // 尾柄封口 + 分叉尾（竖直的两片）。
  const end = [0, 0, -0.42]
  for (let i = 0; i < SIDES; i++) triangle(b, end, ring(4, i + 1), ring(4, i))
  // 尾鳍的三个角：上梢、中间的缺口、下梢。圆尾缺口凸出去，浅叉缺口浅，默认深叉。
  const [tailTop, notch, tailBottom] =
    body.tail === 'round'
      ? [[0, 0.17, -0.6], [0, 0.0, -0.64], [0, -0.15, -0.6]]
      : body.tail === 'shallow'
        ? [[0, 0.2, -0.65], [0, 0.02, -0.58], [0, -0.17, -0.63]]
        : [[0, 0.21, -0.66], [0, 0.02, -0.53], [0, -0.17, -0.64]]
  // Tuna and blue sharks supply their own species-specific tails below.
  if (preview && !['tuna', 'bluefin', 'yellowfin', 'blue-shark'].includes(shape)) {
    solidFin(b, end, tailTop, notch, PART_TAIL, end)
    solidFin(b, end, notch, tailBottom, PART_TAIL, end)
  } else if (!['tuna', 'bluefin', 'yellowfin', 'blue-shark'].includes(shape)) {
    triangle(b, end, tailTop, notch, PART_TAIL)
    triangle(b, end, notch, tailBottom, PART_TAIL)
  }
  // 背鳍：根在背脊上，按 `aFin.x` 往上拉高（镰鱼的长丝、狮子鱼的扇鳍）。
  const dorsalRoot = [0, H * 0.95, 0.02]
  // 鬼头刀的背鳍从头顶一直连到尾柄（`long`）。
  const longDorsal = body.dorsal === 'long'
  const dorsalStart = longDorsal ? [0, H * 0.9, 0.34] : [0, H * 0.98, 0.12],
    dorsalTip = longDorsal ? [0, H + 0.1, 0.04] : [0, H + 0.12, -0.04],
    dorsalEnd = longDorsal ? [0, H * 0.5, -0.38] : [0, H * 0.8, -0.2]
  if (preview) solidFin(b, dorsalStart, dorsalTip, dorsalEnd, PART_DORSAL, dorsalRoot)
  else triangle(b, dorsalStart, dorsalTip, dorsalEnd, PART_DORSAL, dorsalRoot)
  // 胸鳍保留原有根部与动画缩放，近景增加厚度。
  for (const side of shape === 'blue-shark' ? [] : [-1, 1]) {
    const root = [side * W * 0.95, -0.03, 0.16]
    const tip = [side * (W + 0.14), -0.1, 0.0],
      end = [side * W * 0.95, -0.07, 0.04]
    if (preview) solidFin(b, root, tip, end, PART_PECTORAL, root)
    else triangle(b, root, tip, end, PART_PECTORAL, root)
  }
  if (preview && variant === 'puffer') {
    // 刺鲀的刺从体表向外突出，分布在背部、腹部及两侧。
    for (const [z, h, w] of rings.slice(0, 4)) {
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI * 2) / 10
        const x = Math.sin(a) * W * w,
          y = Math.cos(a) * H * h
        spine(b, [x * 0.94, y * 0.94, z], [x * 1.55, y * 1.42, z - 0.02], 0.012, 9)
      }
    }
  }
  if (preview && variant === 'fan') {
    // 狮子鱼背部的鳍棘是独立立体结构，而不是一片放大的平面。
    for (let i = 0; i < 6; i++) {
      const z = 0.16 - i * 0.055,
        y = H * (0.9 - i * 0.06)
      spine(b, [0, y, z], [0, y + 0.16 + i * 0.012, z - 0.055], 0.009, PART_DORSAL)
    }
  }
  // Tiny eyes are omitted from the distant instanced population.
  for (const side of detail ? [-1, 1] : []) {
    if (shape === 'blue-shark') {
      ellipsoid(b, [side * 0.058, 0.035, 0.27], [0.012, 0.012, 0.012], 4)
      ellipsoid(b, [side * 0.067, 0.039, 0.275], [0.004, 0.004, 0.004], 6)
    } else {
      ellipsoid(b, [side * W * 0.72, H * 0.28, 0.32], [0.022, 0.03, 0.025], 4)
      if (shape !== 'fish' || preview)
        ellipsoid(b, [side * (W * 0.72 + 0.009), H * 0.36, 0.33], [0.009, 0.009, 0.009], 6)
    }
  }
  if (shape === 'tuna' || shape === 'bluefin' || shape === 'yellowfin') {
    // A tall crescent tail and separate golden finlets define the silhouette.
    const tailRoot = [0, 0, -0.43]
    if (preview) {
      solidFin(b, tailRoot, [0, 0.34, -0.72], [0, 0.09, -0.58], PART_TAIL, tailRoot)
      solidFin(b, tailRoot, [0, -0.32, -0.72], [0, -0.09, -0.58], PART_TAIL, tailRoot)
    } else {
      triangle(b, tailRoot, [0, 0.34, -0.72], [0, 0.09, -0.58], PART_TAIL)
      triangle(b, tailRoot, [0, -0.32, -0.72], [0, -0.09, -0.58], PART_TAIL)
    }
    const surfaceHeight = (z: number) => {
      for (let i = 0; i < rings.length - 1; i++) {
        const [frontZ, frontH] = rings[i]!
        const [backZ, backH] = rings[i + 1]!
        if (z <= frontZ && z >= backZ) {
          const t = (frontZ - z) / (frontZ - backZ)
          return H * THREE.MathUtils.lerp(frontH, backH, t)
        }
      }
      return H * rings[rings.length - 1]![1]
    }
    if (shape === 'yellowfin') {
      // Distinctively long yellow second dorsal and anal fins, swept toward the tail.
      for (const sign of [-1, 1]) {
        const rootZ = -0.1
        const endZ = -0.29
        const root = [0, sign * surfaceHeight(rootZ) * 0.97, rootZ]
        const end = [0, sign * surfaceHeight(endZ) * 0.97, endZ]
        solidFin(b, root, [0, sign * 0.34, -0.3], end, 7, root)
      }
    }
    for (let i = 0; i < 4; i++)
      for (const sign of [-1, 1]) {
        const z = -0.2 - i * 0.06
        const endZ = z - 0.06
        const root = [0, sign * surfaceHeight(z) * 0.97, z]
        const end = [0, sign * surfaceHeight(endZ) * 0.97, endZ]
        const tip = [0, root[1]! + sign * 0.055, z - 0.035]
        if (preview) solidFin(b, root, tip, end, 7, root)
        else triangle(b, root, tip, end, 7)
      }
  }
  if (shape === 'salmon' || shape === 'cod') {
    triangle(
      b,
      [0, H * 0.7, -0.19],
      [0, H * (shape === 'cod' ? 1.35 : 1.1), -0.25],
      [0, H * 0.45, -0.35],
      PART_DORSAL,
      [0, H * 0.6, -0.25],
    )
  }
  if (shape === 'blue-shark') {
    for (const side of [-1, 1]) {
      const root = [side * 0.068, -0.02, 0.16]
      solidFin(
        b,
        root,
        [side * 0.32, -0.07, -0.12],
        [side * 0.055, -0.04, -0.17],
        PART_PECTORAL,
        root,
      )
    }
    // A swept upper tail, not the whale shark's face and gills.
    const root = [0, 0, -0.42]
    solidFin(b, root, [0, 0.29, -0.72], [0, 0.06, -0.57], PART_TAIL, root)
    solidFin(b, root, [0, -0.19, -0.65], [0, -0.05, -0.55], PART_TAIL, root)
  } else if (shape === 'shark') {
    for (const side of [-1, 1]) {
      triangle(
        b,
        [side * 0.15, 0, 0.18],
        [side * 0.52, -0.05, -0.12],
        [side * 0.14, -0.04, -0.12],
        PART_PECTORAL,
        [side * 0.15, 0, 0.1],
      )
      for (let i = 0; i < 5; i++) {
        const z = 0.26 - i * 0.028
        tube(b, [side * 0.21, 0.04, z], [side * 0.205, -0.045, z], 0.004, 4)
      }
    }
    tube(b, [-0.12, -0.03, 0.46], [0.12, -0.03, 0.46], 0.009, 4)
    triangle(b, [0, 0, -0.42], [0, 0.35, -0.7], [0, 0.07, -0.57], PART_TAIL)
  }
  if (shape === 'lantern') {
    const points = [
      [0, 0.22, 0.2],
      [0, 0.46, 0.23],
      [0, 0.57, 0.39],
      [0, 0.5, 0.57],
    ]
    for (let i = 1; i < points.length; i++) tube(b, points[i - 1]!, points[i]!, 0.013, 8)
    ellipsoid(b, points[3]!, [0.06, 0.065, 0.06], 5)
    ellipsoid(b, [0, -0.07, 0.405], [0.105, 0.08, 0.035], 4)
    for (let i = -2; i <= 2; i++)
      triangle(
        b,
        [i * 0.03 - 0.009, -0.02, 0.44],
        [i * 0.03, -0.06, 0.445],
        [i * 0.03 + 0.009, -0.02, 0.44],
        6,
      )
  }
  return finish(b, preview)
}

/** 魟（蝠鲼）：扁平菱形，宽翼 + 中脊微隆，头前两片头鳍，一根细尾。翼展 2（x ±1）。 */
function rayGeometry(preview: boolean): THREE.BufferGeometry {
  const b = builder()
  const nose = [0, 0.04, 0.42],
    hump = [0, 0.1, 0.05],
    rear = [0, 0.03, -0.38]
  for (const side of [-1, 1]) {
    const front = [side * 0.45, 0.02, 0.24],
      tip = [side * 1, 0, -0.08],
      back = [side * 0.42, 0.01, -0.26]
    const wind = (a: number[], c: number[], d: number[]) =>
      side > 0 ? triangle(b, a, c, d) : triangle(b, a, d, c)
    wind(nose, front, hump)
    wind(hump, front, tip)
    wind(hump, tip, back)
    wind(hump, back, rear)
    // 头鳍：嘴两侧往前伸的两片。
    const root = [side * 0.12, 0.03, 0.4]
    triangle(b, root, [side * 0.16, 0.02, 0.58], [side * 0.06, 0.03, 0.44], PART_DORSAL, root)
  }
  if (preview) {
    // 蝠鲼翼仍保持扁平，中央躯干、双眼与两侧头鳍有真实体积。
    ellipsoid(b, [0, 0.035, 0.04], [0.25, 0.095, 0.42], PART_BODY)
    for (const side of [-1, 1]) {
      ellipsoid(b, [side * 0.22, 0.075, 0.25], [0.025, 0.018, 0.025], 4)
      tube(b, [side * 0.12, 0.03, 0.37], [side * 0.17, 0.02, 0.54], 0.035, PART_DORSAL)
    }
    tube(b, [0, 0.02, -0.34], [0, 0.015, -0.9], 0.012, PART_TAIL)
  }
  // 细尾。
  triangle(b, [-0.025, 0.03, -0.36], [0.025, 0.03, -0.36], [0, 0.02, -0.95], PART_TAIL)
  return finish(b, preview)
}

/** 盘（翻车鲀）：竖着的圆盘身（两面），一高一低两片长鳍，后缘一圈短舵鳍。 */
function discGeometry(preview: boolean): THREE.BufferGeometry {
  const b = builder()
  const N = 10,
    R = 0.45,
    T = 0.07
  const rim = (i: number, x: number) => {
    const a = (i / N) * Math.PI * 2
    return [x, Math.sin(a) * R * 0.92, Math.cos(a) * R]
  }
  for (const side of [-1, 1]) {
    const centre = [side * T, 0, 0.02]
    for (let i = 0; i < N; i++) {
      // 两面各自朝外：右面按 i → i+1 绕，左面反过来。
      const [a, c] = side > 0 ? [i, i + 1] : [i + 1, i]
      triangle(b, centre, rim(a, side * T * 0.5), rim(c, side * T * 0.5))
    }
  }
  if (preview) {
    ellipsoid(b, [0, 0, 0.02], [0.12, 0.38, 0.4], PART_BODY)
    for (const side of [-1, 1]) ellipsoid(b, [side * 0.105, 0.06, 0.29], [0.025, 0.03, 0.022], 4)
  }
  // 背鳍、臀鳍：又高又窄，左右划水。
  for (const up of [1, -1]) {
    const root = [0, up * R * 0.8, -0.12]
    triangle(
      b,
      [0, up * R * 0.8, -0.02],
      [0, up * 0.95, -0.24],
      [0, up * R * 0.6, -0.3],
      PART_DORSAL,
      root,
    )
  }
  // 舵鳍：后缘一排短锯齿。
  for (let i = -2; i <= 2; i++) {
    const y = i * 0.1
    triangle(b, [0, y + 0.06, -0.4], [0, y, -0.52], [0, y - 0.06, -0.4], PART_TAIL)
  }
  return finish(b, preview)
}

const SHAPES: Record<FishShape, number> = {
  fish: 0,
  ray: 1,
  disc: 2,
  lantern: 3,
  salmon: 4,
  shark: 5,
  tuna: 6,
  octopus: 7,
  cod: 8,
  bluefin: 6,
  yellowfin: 6,
  'blue-shark': 5,
  lamprey: 9,
  'garden-eel': 12,
  seahorse: 10,
  'sea-slug': 13,
  cuttlefish: 11,
  'blue-octopus': 7,
  monkfish: 10,
  fangtooth: 10,
  swallower: 9,
  jellyfish: 14,
}
export const FISH_SHAPES = Object.keys(SHAPES) as FishShape[]
export function shapeMap<T>(make: (shape: FishShape) => T): Record<FishShape, T> {
  return Object.fromEntries(FISH_SHAPES.map((shape) => [shape, make(shape)])) as Record<
    FishShape,
    T
  >
}

/** 被海水染的颜色（参考视频里水下的鱼都偏灰蓝、发虚）。 */
const WATER_TINT = new THREE.Color(0x1f6f80)
/** 水下影子越深越往这个深水色沉（和深水的海面底色同一档），大鱼沉下去只剩一团淡影。 */
const SINK_TINT = new THREE.Color(0x0e4c64)

/** 每种形状一份材质（`SHAPE` 宏决定摆动方式），同一形状的所有鱼共用。 */
function fishMaterial(
  ctx: LowPolyModelContext,
  shape: FishShape,
  underwater: boolean,
  preview: boolean,
  variant: string,
  sink: boolean,
) {
  // 水母是半透明的：不写深度（伞和口腕、触手互相透着），其余的鱼是实心。
  const translucent = shape === 'jellyfish'
  const material = ctx.material(
    new THREE.MeshStandardMaterial({
      roughness: translucent ? 0.25 : 0.55,
      side: THREE.DoubleSide,
      transparent: translucent,
      depthWrite: !translucent,
    }),
  )
  material.defines = {
    BLUE_RINGS: shape === 'blue-octopus' ? 1 : 0,
    BLUE_SHARK: shape === 'blue-shark' ? 1 : 0,
    LAMPREY: shape === 'lamprey' && variant !== 'moray' ? 1 : 0,
    MORAY: shape === 'lamprey' && variant === 'moray' ? 1 : 0,
    // 背深腹浅：只给举鱼和图鉴的普通鱼形（水下是剪影，不用）。
    COUNTERSHADE: preview && shape === 'fish' ? 1 : 0,
    SPECIAL_JAW: ['monkfish', 'fangtooth', 'swallower'].includes(shape) ? 1 : 0,
    SEAHORSE: shape === 'seahorse' ? 1 : 0,
    GILL_MARKS:
      preview && ['fish', 'salmon', 'tuna', 'bluefin', 'yellowfin', 'cod'].includes(shape) ? 1 : 0,
    YELLOWFIN: shape === 'yellowfin' ? 1 : 0,
    SHAPE: SHAPES[shape],
    UNDERWATER: underwater ? 1 : 0,
    SINK: sink ? 1 : 0,
    SCALES:
      preview &&
      variant !== 'puffer' &&
      ['fish', 'salmon', 'tuna', 'bluefin', 'yellowfin', 'cod'].includes(shape)
        ? 1
        : 0,
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTint = { value: WATER_TINT }
    shader.uniforms.uSinkTint = { value: SINK_TINT }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aShape;
        #define aAlong aShape.x
        #define aPart aShape.y
        #define aSpan aShape.z
        attribute vec3 aAnchor;
        attribute vec3 aColor;
        attribute vec3 aAccent;
        attribute vec3 aTail;
        attribute vec3 aPattern;
        attribute vec3 aSwim;
        attribute vec2 aFin;
        varying float vAlong;
        varying float vPart;
        varying vec3 vLocal;
        varying vec3 vColorA;
        varying vec3 vColorB;
        varying vec3 vColorT;
        varying vec3 vPattern;
        varying float vWorldY;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vAlong = aAlong;
        vPart = aPart;
        vColorA = aColor;
        vColorB = aAccent;
        vColorT = aTail;
        vPattern = aPattern;
        // 鳍按根部缩放：背鳍拉高（x），胸鳍整片放大（y）。
        if (aPart > 1.5 && aPart < 2.5) transformed = aAnchor + (transformed - aAnchor) * vec3(1.0, aFin.x, 1.0 + (aFin.x - 1.0) * 0.3);
        if (aPart > 2.5 && aPart < 3.5) transformed = aAnchor + (transformed - aAnchor) * aFin.y;
        vLocal = transformed;
        // 鼓气（刺鲀钓上来）：身体往球形鼓。
        if (aPart < 0.5 && aPattern.z > 0.0) transformed = mix(transformed, normalize(transformed + vec3(0.0, 0.0, 0.04)) * 0.3, aPattern.z);
        if (aPart > 8.5 && aPattern.z > 0.0) {
          vec3 direction = normalize(aAnchor + vec3(0.0, 0.0, 0.04));
          transformed = mix(transformed, direction * 0.3 + (transformed - aAnchor), aPattern.z);
        }
        #if SHAPE == 0 || SHAPE == 3 || SHAPE == 4 || SHAPE == 5 || SHAPE == 6 || SHAPE == 8 || SHAPE == 9
          // 后半截身体左右摆，波从头往尾传；头也跟着轻轻反向晃一点。
          float w = smoothstep(0.2, 1.0, aAlong);
          transformed.x += sin(aSwim.x - aAlong * 4.0) * aSwim.y * w * 0.2 - sin(aSwim.x) * aSwim.y * 0.015;
          if (aPart > 2.5 && aPart < 3.5) transformed.y += sin(aSwim.x * 1.7) * 0.03 * aFin.y;
        #elif SHAPE == 1
          // 魟扇翼：越靠翼梢起伏越大，波从前往后传一点。
          transformed.y += sin(aSwim.x - aAlong * 1.5) * aSwim.y * pow(aSpan, 1.5) * 0.4;
          if (aPart > 0.5 && aPart < 1.5) transformed.x += sin(aSwim.x * 0.7 - aAlong * 3.0) * 0.05;
        #elif SHAPE == 7
          float arm = smoothstep(0.12, 0.55, length(transformed.xz));
          float angle = atan(transformed.z, transformed.x);
          transformed.y += sin(aSwim.x + angle * 2.0) * aSwim.y * arm * 0.09;
          transformed.xz *= 1.0 + sin(aSwim.x * 0.7) * aSwim.y * arm * 0.12;
        #elif SHAPE == 14
          // 水母：伞一张一合（越靠伞缘越明显），口腕和触手拖在后面一波一波地摆。
          float pulse = sin(aSwim.x);
          if (aPart < 1.5) {
            float open = clamp(1.0 - transformed.y / 0.3, 0.0, 1.0);
            transformed.xz *= 1.0 + pulse * aSwim.y * 0.09 * open;
            transformed.y *= 1.0 - pulse * aSwim.y * 0.04;
          } else {
            float trail = smoothstep(0.0, -0.5, transformed.y);
            transformed.x += sin(aSwim.x * 0.9 - transformed.y * 7.0) * aSwim.y * 0.07 * trail;
            transformed.z += cos(aSwim.x * 0.7 - transformed.y * 6.0) * aSwim.y * 0.05 * trail;
            transformed.xz *= 1.0 + pulse * aSwim.y * 0.05 * (1.0 - trail);
          }
        #elif SHAPE == 12
          // 花园鳗：沙丘（尾部件）不动；探出沙面的上身绕埋沙处轻轻摇。
          float sway = smoothstep(0.04, 0.55, transformed.y);
          transformed.x += sin(aSwim.x) * aSwim.y * 0.07 * sway;
          transformed.z += sin(aSwim.x * 0.8 + 1.0) * aSwim.y * 0.025 * sway;
        #elif SHAPE == 13
          // 海蛞蝓：外套膜边一圈圈起伏，鳃花轻轻摆；身体本身只微微起伏。
          transformed.y += sin(aSwim.x - aAlong * 2.0) * aSwim.y * 0.01;
          if (aPart > 6.5 && aPart < 7.5) {
            if (transformed.y < 0.03) transformed.y += sin(aSwim.x * 1.6 + atan(transformed.z, transformed.x) * 7.0) * aSwim.y * 0.014;
            float plume = smoothstep(0.15, 0.28, transformed.y);
            transformed.x += sin(aSwim.x * 1.3 + transformed.z * 22.0) * aSwim.y * 0.016 * plume;
          }
        #elif SHAPE == 10 || SHAPE == 11
          transformed.y += sin(aSwim.x - aAlong * 2.0) * aSwim.y * 0.02;
          #if SHAPE == 11
            // 火焰乌贼的鳍裙（黄色荷叶边）一路起伏，越靠外缘越明显。
            if (aPart > 6.5 && aPart < 7.5) transformed.y += sin(aSwim.x * 2.2 - transformed.z * 16.0) * aSwim.y * 0.04 * smoothstep(0.1, 0.22, abs(transformed.x));
          #endif
        #else
          // 翻车鲀：背鳍、臀鳍左右划水，身子几乎不动。
          if (aPart > 1.5) transformed.x += sin(aSwim.x) * aSwim.y * 0.25 * abs(transformed.y);
          if (aPart > 0.5 && aPart < 1.5) transformed.x += sin(aSwim.x * 1.3) * aSwim.y * 0.04;
        #endif`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uWaterTint;
        uniform vec3 uSinkTint;
        varying float vAlong;
        varying float vPart;
        varying vec3 vLocal;
        varying vec3 vColorA;
        varying vec3 vColorB;
        varying vec3 vColorT;
        varying vec3 vPattern;
        varying float vWorldY;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float jellyRim = 0.0;
        vec3 base = vColorA;
        float kind = vPattern.x;
        float count = max(vPattern.y, 1.0);
        float t = clamp(vAlong / 0.92, 0.0, 1.0);
        float mark = 0.0;
        if (kind > 0.5 && kind < 1.5) {
          // 竖带：沿体长均匀排 count 道，每道在自己那一段的正中、宽约三成。
          float d = abs(fract(t * count) - 0.5);
          mark = 1.0 - smoothstep(0.13, 0.19, d);
        } else if (kind > 1.5 && kind < 2.5) {
          #if SHAPE != 1 && SHAPE != 2
            // 背：上半身是花纹色（沙丁鱼的蓝背、雀鲷的深背）。
            mark = smoothstep(0.02, 0.09, vLocal.y);
          #else
            // 魟、盘：花纹色在外缘一圈（腹面看不到，从上面看是浅色的翼缘/身缘）。
            mark = smoothstep(0.75, 0.95, length(vLocal.xz) / 0.9);
          #endif
        } else if (kind > 2.5) {
          // 斑点：体侧一格一格的圆点。
          #if SHAPE == 12
            // 探出沙面的直立身体：按身高一格一格排，左右各一列。
            vec2 cell = vec2(vLocal.y * 26.0, vLocal.x * 52.0 + vLocal.z * 16.0);
            vec2 g = fract(cell) - 0.5;
            mark = (1.0 - smoothstep(0.14, 0.24, length(g))) * step(0.03, vLocal.y) * step(vLocal.y, 0.57);
            // 真实花园鳗体侧另有较大的黑斑：鳃孔/胸鳍处和身体中段各一块。
            float patchA = 1.0 - smoothstep(0.6, 1.0, length(vec2((vLocal.y - 0.5) / 0.04, vLocal.x / 0.03)));
            float patchB = 1.0 - smoothstep(0.6, 1.0, length(vec2((vLocal.y - 0.3) / 0.045, vLocal.x / 0.03)));
            mark = max(mark, max(patchA, patchB));
          #else
            vec2 cell = vec2(t * count * 1.6, vLocal.y * 14.0);
            vec2 g = fract(cell) - 0.5;
            mark = 1.0 - smoothstep(0.18, 0.26, length(g));
            mark *= step(0.12, t) * step(t, 0.8);
          #endif
        }
        base = mix(base, vColorB, mark);
        #if BLUE_SHARK == 1
          if (vPart < 0.5 && abs(vLocal.x) > 0.035 && vLocal.y > -0.065 && vLocal.y < 0.045 && vLocal.z > 0.10 && vLocal.z < 0.245) {
            float gill = abs(fract((vLocal.z - 0.10) / 0.028) - 0.5);
            base *= mix(0.35, 1.0, smoothstep(0.09, 0.18, gill));
          }
          if (vPart < 0.5 && vLocal.z > 0.32 && vLocal.z < 0.43 && abs(vLocal.y + 0.025) < 0.006) base *= 0.45;
        #endif
        #if LAMPREY == 1
          // 每侧七个鳃孔，紧跟在眼睛后面。
          if (vPart < 0.5 && abs(vLocal.x) > 0.025 && abs(vLocal.y - 0.05) < 0.011 && vLocal.z > 0.2 && vLocal.z < 0.4) {
            float pore = abs(fract((vLocal.z - 0.2) / 0.0285) - 0.5);
            base *= mix(0.25, 1.0, smoothstep(0.1, 0.25, pore));
          }
          // 背上的深色大理石状斑：两组不同频率的正弦相乘，得到不规则的团块；腹侧留浅。
          if (vPart < 0.5 || (vPart > 1.5 && vPart < 3.5)) {
            float n = sin(vLocal.z * 31.0 + vLocal.y * 19.0) * sin(vLocal.z * 14.0 - vLocal.x * 37.0 + 1.3) + 0.5 * sin(vLocal.z * 53.0 + vLocal.x * 29.0);
            float blotch = smoothstep(0.12, 0.5, n) * smoothstep(-0.045, 0.012, vLocal.y);
            base = mix(base, vColorB, blotch * 0.85);
            if (vPart < 0.5 && vLocal.y < -0.02) base = mix(base, base * 1.35 + vec3(0.03), 0.6);
          }
        #endif
        #if COUNTERSHADE == 1
          // 背深腹浅：上半身压暗一点，肚子提亮一点，鱼立刻有体积（不加面数）。
          if (vPart < 0.5) {
            float up = smoothstep(-0.1, 0.12, vLocal.y);
            base = mix(base * 1.14 + vec3(0.025), base * 0.8, up);
          }
        #endif
        #if MORAY == 1
          // 裸胸鳝：黄褐色的底，背上一团团深褐的云斑，肚子浅黄，嘴角到眼睛一道深色。
          if (vPart < 0.5 || (vPart > 1.5 && vPart < 3.5)) {
            float n = sin(vLocal.z * 23.0 + vLocal.y * 17.0) * sin(vLocal.z * 11.0 - vLocal.x * 31.0 + 0.7) + 0.5 * sin(vLocal.z * 41.0 + vLocal.x * 23.0);
            float blotch = smoothstep(0.0, 0.45, n) * smoothstep(-0.035, 0.015, vLocal.y) * (1.0 - smoothstep(0.3, 0.37, vLocal.z));
            base = mix(base, vColorB, blotch * 0.9);
            if (vPart < 0.5 && vLocal.y < -0.02) base = mix(base, base * 1.25 + vec3(0.05, 0.04, 0.0), 0.7);
          }
        #endif
        #if SPECIAL_JAW == 1
          if (vPart < 0.5 && vLocal.z > 0.31 && abs(vLocal.y + 0.026) < 0.008) base *= 0.25;
        #endif
        #if SEAHORSE == 1
          if (vPart < 0.5) {
            // Horizontal plate ridges along the body — bony segments.
            float seg = abs(fract(vLocal.y * 11.0) - 0.5);
            base *= mix(0.7, 1.0, smoothstep(0.06, 0.15, seg));
            // Slightly lighter belly.
            if (vLocal.x > 0.03 || vLocal.x < -0.03) base = mix(base, base * 1.15, 0.3);
          }
        #endif
        #if GILL_MARKS == 1
          // Gill contours are painted onto the shoulder so they rotate with the body.
          if (vPart < 0.5 && abs(vLocal.x) > 0.035 && vLocal.z > 0.16 && vLocal.z < 0.255 && abs(vLocal.y) < 0.11) {
            float gill = abs(fract((vLocal.z - 0.16) / 0.024) - 0.5);
            base *= mix(0.48, 1.0, smoothstep(0.08, 0.18, gill));
          }
        #endif
        #if YELLOWFIN == 1
          if (vPart < 0.5 && abs(vLocal.y) < 0.018 && abs(vLocal.x) > 0.035)
            base = mix(base, vec3(0.95, 0.74, 0.12), 0.65);
        #endif
        #if BLUE_RINGS == 1
          if (vPart < 0.5) {
            vec2 g = fract(vec2(vLocal.x * 9.0, vLocal.y * 9.0)) - 0.5;
            float rim = 1.0 - smoothstep(0.045, 0.09, abs(length(g) - 0.29));
            base = mix(base, vec3(0.04, 0.42, 0.9), rim);
          }
        #endif
        #if SCALES == 1
          // A restrained, staggered scale pattern for close inspection only.
          if (vPart < 0.5 && t > 0.18 && t < 0.82) {
            vec2 cell = vec2(vLocal.z * 28.0, vLocal.y * 30.0);
            cell.x += mod(floor(cell.y), 2.0) * 0.5;
            float edge = abs(length(fract(cell) - 0.5) - 0.40);
            base *= 1.0 - (1.0 - smoothstep(0.025, 0.065, edge)) * 0.09;
          }
        #endif
        if (vPart > 0.5 && vPart < 1.5) base = vColorT;
        #if UNDERWATER == 1
          // 水下的鱼被海水染一层：越深越灰蓝。
          float depth = clamp(-vWorldY, 0.0, 2.5);
          // 染得太重在青绿礁坪上就和海床一个颜色了（2026-10-28 用户反馈看不到鱼）。
          base = mix(base, uWaterTint, 0.12 + depth * 0.08);
          #if SINK == 1
            // 影子：越深越融进深水色（0.2 起，每深一格再加 0.2，最多六成）。
            base = mix(base, uSinkTint, min(0.6, 0.2 + depth * 0.2));
          #endif
        #endif
        if (vPart > 3.5 && vPart < 4.5) base = vec3(0.018, 0.035, 0.045);
        if (vPart > 4.5 && vPart < 5.5) base = vec3(1.0, 0.81, 0.32);
        if (vPart > 5.5 && vPart < 6.5) base = vec3(0.9, 0.94, 0.86);
        if (vPart > 6.5 && vPart < 7.5) base = vColorT;
        #if SHAPE == 12
          // 沙洞（尾色）以上的尾部件是眼睛：真实花园鳗的眼睛大而黄。
          if (vPart > 6.5 && vPart < 7.5 && vLocal.y > 0.3) base = vec3(0.86, 0.68, 0.2);
        #endif
        if (vPart > 7.5) base = vColorA;
        #if SHAPE == 5
          if (vPart < 0.5 && vLocal.y < -0.025) base = mix(base, vec3(0.7, 0.8, 0.78), 0.8);
        #endif
        diffuseColor.rgb = base;
        #if SHAPE == 14
          // 水母：正对着看几乎是透的，越靠边越实（像一层薄薄的胶质）；口腕比伞实一点，细触手最淡。
          float jellyFacing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
          jellyRim = 1.0 - jellyFacing;
          float jellyAlpha = vPart > 1.5 ? mix(0.5, 0.85, jellyRim) : mix(0.22, 0.78, jellyRim);
          diffuseColor.a = jellyAlpha;
        #endif`,
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
if (vPart > 4.5 && vPart < 5.5) totalEmissiveRadiance += vec3(1.0, 0.65, 0.12) * 1.5;
#if SHAPE == 14
  // 水母自己微微发光：伞缘、口腕的颜色往外透一圈柔光（光晕主要靠夜里的发光点）。
  totalEmissiveRadiance += (vPart > 1.5 ? vColorT : vColorA) * (0.1 + 0.55 * jellyRim);
#endif`,
    )
  }
  material.customProgramCacheKey = () =>
    `archipelago-fish-${shape}-${underwater ? 1 : 0}-${preview ? 1 : 0}-${variant}`
  return material
}

const PATTERNS: Record<FishLook['pattern'], number> = {
  none: 0,
  bands: 1,
  back: 2,
  spots: 3,
}

/** 一批同形状的鱼：实例化网格 + 每条鱼的外观、摆动属性。 */
export interface FishBatch {
  mesh: THREE.InstancedMesh
  /** 设一条鱼的长相（颜色、花纹、鳍）；同一条鱼只需要设一次。 */
  setLook(index: number, look: FishLook): void
  /** 每帧：摆动相位、幅度。 */
  setSwim(index: number, phase: number, amplitude: number): void
  /** 鼓气程度 0～1（只有 `inflates` 的鱼用）。 */
  setInflate(index: number, amount: number): void
  /** 改完矩阵和属性后标记上传。 */
  commit(count: number): void
}

const geometryCache = new WeakMap<LowPolyModelContext, Map<string, THREE.BufferGeometry>>()

function shapeGeometry(
  ctx: LowPolyModelContext,
  shape: FishShape,
  detail: boolean,
  preview: boolean,
  variant: string,
) {
  let cached = geometryCache.get(ctx)
  if (!cached) {
    cached = new Map()
    geometryCache.set(ctx, cached)
  }
  const key = `${shape}:${detail}:${preview}:${variant}`
  let geometry = cached.get(key)
  if (!geometry) {
    geometry = ctx.geometry(
      ['lobster', 'king-crab', 'oarfish', 'gulper-eel', 'box-jelly', 'siphonophore'].includes(variant)
        ? newMarineGeometry(variant)
        : shape === 'ray'
        ? rayGeometry(preview)
        : shape === 'disc'
          ? discGeometry(preview)
          : shape === 'jellyfish'
            ? jellyfishGeometry(detail, preview)
            : shape === 'octopus' || shape === 'blue-octopus'
            ? octopusGeometry(detail, preview)
            : [
                  'lamprey',
                  'garden-eel',
                  'seahorse',
                  'sea-slug',
                  'cuttlefish',
                  'monkfish',
                  'fangtooth',
                  'swallower',
                ].includes(shape)
              ? specialGeometry(shape, detail, variant)
              : fishGeometry(shape, detail, preview, variant),
    )
    cached.set(key, geometry)
  }
  return geometry
}

export function createFishBatch(
  ctx: LowPolyModelContext,
  shape: FishShape,
  capacity: number,
  options: {
    underwater?: boolean
    name?: string
    preview?: boolean
    variant?: string
    /** 水下影子：按深度往深水色沉。 */
    sink?: boolean
  } = {},
): FishBatch {
  // 每批自己一份几何体副本：实例属性挂在几何体上，不同批的实例数不一样。
  const geometry = ctx.geometry(
    shapeGeometry(
      ctx,
      shape,
      options.underwater === false,
      options.preview ?? false,
      options.variant ?? '',
    ).clone(),
  )
  const attribute = (name: string, size: number) => {
    const value = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size)
    geometry.setAttribute(name, value)
    return value
  }
  const color = attribute('aColor', 3),
    accent = attribute('aAccent', 3),
    tail = attribute('aTail', 3),
    pattern = attribute('aPattern', 3),
    swim = attribute('aSwim', 3),
    fin = attribute('aFin', 2)
  swim.setUsage(THREE.DynamicDrawUsage)
  const mesh = new THREE.InstancedMesh(
    geometry,
    fishMaterial(
      ctx,
      shape,
      options.underwater ?? true,
      options.preview ?? false,
      options.variant ?? '',
      options.sink ?? false,
    ),
    capacity,
  )
  geometry.addEventListener('dispose', () => mesh.dispose())
  mesh.name = options.name ?? `Fish · ${shape}`
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.castShadow = !options.underwater
  mesh.count = 0
  const scratch = new THREE.Color()
  return {
    mesh,
    setLook(index, look) {
      scratch.set(look.color)
      color.setXYZ(index, scratch.r, scratch.g, scratch.b)
      scratch.set(look.accent)
      accent.setXYZ(index, scratch.r, scratch.g, scratch.b)
      scratch.set(look.tail ?? look.color)
      tail.setXYZ(index, scratch.r, scratch.g, scratch.b)
      pattern.setXYZ(index, PATTERNS[look.pattern], look.patternCount ?? 1, 0)
      fin.setXY(
        index,
        look.fins === 'filament' ? 3.2 : look.fins === 'fan' ? 2 : 1,
        look.fins === 'fan' ? 2.6 : 1,
      )
      for (const a of [color, accent, tail, pattern, fin]) a.needsUpdate = true
    },
    setSwim(index, phase, amplitude) {
      swim.setXY(index, phase, amplitude)
    },
    setInflate(index, amount) {
      pattern.setZ(index, amount)
      pattern.needsUpdate = true
    },
    commit(count) {
      mesh.count = count
      mesh.visible = count > 0
      mesh.instanceMatrix.needsUpdate = true
      swim.needsUpdate = true
    },
  }
}

/**
 * 一条单独的鱼（钓上来跃出水面的那条、钓鱼人手里举的那条）：三种形状各备一个单实例批次，
 * 按鱼种显示其中一个。局部 +z 朝前，体长 `length`。
 */
export interface CatchFish {
  readonly group: THREE.Group
  /** 换成这种鱼；`null` 隐藏。 */
  show(look: FishLook | null, length?: number): void
  /** 每帧：扑腾的相位与幅度、鼓气程度。 */
  animate(phase: number, amplitude: number, inflate?: number): void
}

export function createCatchFish(
  ctx: LowPolyModelContext,
  name: string,
  previewLook?: FishLook,
): CatchFish {
  const group = new THREE.Group()
  group.name = name
  group.visible = false
  const previewFish = previewLook && !isOddityShape(previewLook.shape) ? previewLook : undefined
  /** 造型变体：身子的解剖表优先（规划 1.14.0 B1a），其次是刺鲀的鼓气、鳍的样子。 */
  const variantOf = (look: FishLook) => look.body ?? (look.inflates ? 'puffer' : (look.fins ?? ''))
  const makeBatch = (shape: FishShape, variant = '') =>
    createFishBatch(ctx, shape, 1, {
      underwater: false,
      name: `${name} · ${shape}${variant ? `:${variant}` : ''}`,
      // 举在手里的鱼用和图鉴同一档精细度（12 边、实体鳍、刺鲀的刺、狮子鱼的鳍棘）：
      // 孩子每钓到一条都会看到，水下的剪影不受影响（规划 1.14.0 B1b）。
      preview: true,
      variant,
    })
  // The observation window shows exactly one species; avoid creating all other
  // model variants and materials on every open. The game-held model can switch.
  const batches: Partial<Record<FishShape, FishBatch>> = previewLook
    ? previewFish
      ? { [previewFish.shape]: makeBatch(previewFish.shape as FishShape, variantOf(previewFish)) }
      : {}
    : shapeMap((shape) => makeBatch(shape))
  for (const batch of Object.values(batches)) if (batch) group.add(batch.mesh)
  // 举鱼时才造的身子变体（每种有自己解剖表的鱼一个）：用到了才编着色器、才占一次绘制。
  const bodies = new Map<string, FishBatch>()
  const batchFor = (look: FishLook & { shape: FishShape }): FishBatch | undefined => {
    const variant = variantOf(look)
    if (previewLook || !variant) return batches[look.shape]
    const key = `${look.shape}:${variant}`
    let batch = bodies.get(key)
    if (!batch) {
      batch = makeBatch(look.shape, variant)
      bodies.set(key, batch)
      group.add(batch.mesh)
    }
    return batch
  }
  // 怪东西（漂流瓶、旧靴子、小宝箱）和小收藏（贝壳、海玻璃……）：单实例的顶点色网格，和鱼的批次
  // 并排挂着、按需显示。共用一种材质；用到哪样才造哪样（小收藏同一种样子不同颜色是不同的网格）。
  const oddities = new Map<string, THREE.InstancedMesh>()
  const oddityMaterial = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, flatShading: true }),
  )
  const oddityKey = (look: FishLook) =>
    isKeepsakeShape(look.shape) ? `${look.shape}:${look.color}:${look.accent}` : look.shape
  const oddityMesh = (look: FishLook): THREE.InstancedMesh => {
    const key = oddityKey(look)
    let mesh = oddities.get(key)
    if (!mesh) {
      const shape = look.shape as OddityShape
      mesh = new THREE.InstancedMesh(ctx.geometry(oddityGeometry(shape, look)), oddityMaterial, 1)
      mesh.name = `${name} · ${shape}`
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.visible = false
      oddities.set(key, mesh)
      group.add(mesh)
    }
    return mesh
  }
  if (previewLook && !previewFish) oddityMesh(previewLook)
  const matrix = new THREE.Matrix4()
  let current: FishBatch | null = null
  let shownLook: FishLook | null = null
  return {
    group,
    show(look, length = 0.75) {
      group.visible = Boolean(look)
      if (!look) return
      for (const mesh of oddities.values()) mesh.visible = false
      if (isOddityShape(look.shape)) {
        current = null
        for (const batch of [...Object.values(batches), ...bodies.values()]) batch.mesh.visible = false
        if (previewLook && oddityKey(previewLook) !== oddityKey(look))
          throw new Error(`Catch preview cannot switch to ${look.shape}`)
        const mesh = oddityMesh(look)
        mesh.visible = true
        matrix.makeScale(length, length, length)
        mesh.setMatrixAt(0, matrix)
        mesh.instanceMatrix.needsUpdate = true
        return
      }
      const batch = batchFor(look as FishLook & { shape: FishShape })
      if (!batch) throw new Error(`Fish preview cannot switch to ${look.shape}`)
      for (const other of [...Object.values(batches), ...bodies.values()])
        other.mesh.visible = other === batch
      current = batch
      if (look !== shownLook) {
        batch.setLook(0, look)
        shownLook = look
      }
      const [l, h, w] = look.proportions
      // 魟的几何体翼展是 2：同样的「体长」下整体缩一点，不然举起来比人还宽。
      const size = look.shape === 'ray' ? length * 0.6 : length
      matrix.makeScale(size * w, size * h, size * l)
      batch.mesh.setMatrixAt(0, matrix)
      batch.commit(1)
    },
    animate(phase, amplitude, inflate = 0) {
      const batch = current
      if (!batch) return
      batch.setSwim(0, phase, amplitude)
      batch.setInflate(0, inflate)
      batch.commit(1)
    },
  }
}
