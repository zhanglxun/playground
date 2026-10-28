import * as THREE from 'three'
import type { FishLook } from '../../shared/boatFishing'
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

export type FishShape = FishLook['shape']

const PART_BODY = 0,
  PART_TAIL = 1,
  PART_DORSAL = 2,
  PART_PECTORAL = 3

interface Builder {
  positions: number[]
  along: number[]
  part: number[]
  anchor: number[]
  span: number[]
}

function builder(): Builder {
  return { positions: [], along: [], part: [], anchor: [], span: [] }
}

function vertex(b: Builder, p: readonly number[], part: number, anchor: readonly number[] = p) {
  b.positions.push(p[0]!, p[1]!, p[2]!)
  b.along.push(THREE.MathUtils.clamp(0.5 - p[2]!, 0, 1.2))
  b.part.push(part)
  b.anchor.push(anchor[0]!, anchor[1]!, anchor[2]!)
  b.span.push(Math.abs(p[0]!))
}

function triangle(
  b: Builder,
  a: readonly number[],
  c: readonly number[],
  d: readonly number[],
  part = PART_BODY,
  anchor?: readonly number[],
) {
  vertex(b, a, part, anchor ?? a)
  vertex(b, c, part, anchor ?? c)
  vertex(b, d, part, anchor ?? d)
}

function finish(b: Builder): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3))
  geometry.setAttribute('aAlong', new THREE.Float32BufferAttribute(b.along, 1))
  geometry.setAttribute('aPart', new THREE.Float32BufferAttribute(b.part, 1))
  geometry.setAttribute('aAnchor', new THREE.Float32BufferAttribute(b.anchor, 3))
  geometry.setAttribute('aSpan', new THREE.Float32BufferAttribute(b.span, 1))
  geometry.computeVertexNormals()
  return geometry
}

/** 普通鱼：六棱纺锤身（顶、底各一条脊），分叉尾，背鳍，一对胸鳍。约 70 面。 */
function fishGeometry(): THREE.BufferGeometry {
  const b = builder()
  // [z, 体高倍数, 体宽倍数]：鼻尖 → 尾柄。
  const rings: readonly (readonly [number, number, number])[] = [
    [0.36, 0.55, 0.6],
    [0.14, 1, 1],
    [-0.12, 0.85, 0.85],
    [-0.32, 0.42, 0.5],
    [-0.42, 0.2, 0.25],
  ]
  const H = 0.2,
    W = 0.09,
    SIDES = 6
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
  const notch = [0, 0.02, -0.53]
  triangle(b, end, [0, 0.21, -0.66], notch, PART_TAIL)
  triangle(b, end, notch, [0, -0.17, -0.64], PART_TAIL)
  // 背鳍：根在背脊上，按 `aFin.x` 往上拉高（镰鱼的长丝、狮子鱼的扇鳍）。
  const dorsalRoot = [0, H * 0.95, 0.02]
  triangle(
    b,
    [0, H * 0.98, 0.12],
    [0, H + 0.12, -0.04],
    [0, H * 0.8, -0.2],
    PART_DORSAL,
    dorsalRoot,
  )
  // 胸鳍：鳃后两侧各一片，按 `aFin.y` 放大。
  for (const side of [-1, 1]) {
    const root = [side * W * 0.95, -0.03, 0.16]
    triangle(
      b,
      root,
      [side * (W + 0.14), -0.1, 0.0],
      [side * W * 0.95, -0.07, 0.04],
      PART_PECTORAL,
      root,
    )
  }
  return finish(b)
}

/** 魟（蝠鲼）：扁平菱形，宽翼 + 中脊微隆，头前两片头鳍，一根细尾。翼展 2（x ±1）。 */
function rayGeometry(): THREE.BufferGeometry {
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
  // 细尾。
  triangle(b, [-0.025, 0.03, -0.36], [0.025, 0.03, -0.36], [0, 0.02, -0.95], PART_TAIL)
  return finish(b)
}

/** 盘（翻车鲀）：竖着的圆盘身（两面），一高一低两片长鳍，后缘一圈短舵鳍。 */
function discGeometry(): THREE.BufferGeometry {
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
  return finish(b)
}

const SHAPES: Record<FishShape, number> = { fish: 0, ray: 1, disc: 2 }

/** 被海水染的颜色（参考视频里水下的鱼都偏灰蓝、发虚）。 */
const WATER_TINT = new THREE.Color(0x1f6f80)

/** 每种形状一份材质（`SHAPE` 宏决定摆动方式），同一形状的所有鱼共用。 */
function fishMaterial(ctx: LowPolyModelContext, shape: FishShape, underwater: boolean) {
  const material = ctx.material(
    new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide }),
  )
  material.defines = { SHAPE: SHAPES[shape], UNDERWATER: underwater ? 1 : 0 }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTint = { value: WATER_TINT }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aAlong;
        attribute float aPart;
        attribute vec3 aAnchor;
        attribute float aSpan;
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
        if (aPart > 2.5) transformed = aAnchor + (transformed - aAnchor) * aFin.y;
        vLocal = transformed;
        // 鼓气（刺鲀钓上来）：身体往球形鼓。
        if (aPart < 0.5 && aPattern.z > 0.0) transformed = mix(transformed, normalize(transformed + vec3(0.0, 0.0, 0.04)) * 0.3, aPattern.z);
        #if SHAPE == 0
          // 后半截身体左右摆，波从头往尾传；头也跟着轻轻反向晃一点。
          float w = smoothstep(0.2, 1.0, aAlong);
          transformed.x += sin(aSwim.x - aAlong * 4.0) * aSwim.y * w * 0.2 - sin(aSwim.x) * aSwim.y * 0.015;
          if (aPart > 2.5) transformed.y += sin(aSwim.x * 1.7) * 0.03 * aFin.y;
        #elif SHAPE == 1
          // 魟扇翼：越靠翼梢起伏越大，波从前往后传一点。
          transformed.y += sin(aSwim.x - aAlong * 1.5) * aSwim.y * pow(aSpan, 1.5) * 0.4;
          if (aPart > 0.5 && aPart < 1.5) transformed.x += sin(aSwim.x * 0.7 - aAlong * 3.0) * 0.05;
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
          #if SHAPE == 0
            // 背：上半身是花纹色（沙丁鱼的蓝背、雀鲷的深背）。
            mark = smoothstep(0.02, 0.09, vLocal.y);
          #else
            // 魟、盘：花纹色在外缘一圈（腹面看不到，从上面看是浅色的翼缘/身缘）。
            mark = smoothstep(0.75, 0.95, length(vLocal.xz) / 0.9);
          #endif
        } else if (kind > 2.5) {
          // 斑点：体侧一格一格的圆点。
          vec2 cell = vec2(t * count * 1.6, vLocal.y * 14.0);
          vec2 g = fract(cell) - 0.5;
          mark = 1.0 - smoothstep(0.18, 0.26, length(g));
          mark *= step(0.12, t) * step(t, 0.8);
        }
        base = mix(base, vColorB, mark);
        if (vPart > 0.5 && vPart < 1.5) base = vColorT;
        #if UNDERWATER == 1
          // 水下的鱼被海水染一层：越深越灰蓝。
          float depth = clamp(-vWorldY, 0.0, 2.5);
          // 染得太重在青绿礁坪上就和海床一个颜色了（2026-10-28 用户反馈看不到鱼）。
          base = mix(base, uWaterTint, 0.12 + depth * 0.08);
        #endif
        diffuseColor.rgb = base;`,
      )
  }
  material.customProgramCacheKey = () => `archipelago-fish-${shape}-${underwater ? 1 : 0}`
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

const geometryCache = new WeakMap<LowPolyModelContext, Record<FishShape, THREE.BufferGeometry>>()

function shapeGeometry(ctx: LowPolyModelContext, shape: FishShape) {
  let cached = geometryCache.get(ctx)
  if (!cached) {
    cached = {
      fish: ctx.geometry(fishGeometry()),
      ray: ctx.geometry(rayGeometry()),
      disc: ctx.geometry(discGeometry()),
    }
    geometryCache.set(ctx, cached)
  }
  return cached[shape]
}

export function createFishBatch(
  ctx: LowPolyModelContext,
  shape: FishShape,
  capacity: number,
  options: { underwater?: boolean; name?: string } = {},
): FishBatch {
  // 每批自己一份几何体副本：实例属性挂在几何体上，不同批的实例数不一样。
  const geometry = ctx.geometry(shapeGeometry(ctx, shape).clone())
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
    fishMaterial(ctx, shape, options.underwater ?? true),
    capacity,
  )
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

export function createCatchFish(ctx: LowPolyModelContext, name: string): CatchFish {
  const group = new THREE.Group()
  group.name = name
  group.visible = false
  const batches = {
    fish: createFishBatch(ctx, 'fish', 1, { underwater: false, name: `${name} · fish` }),
    ray: createFishBatch(ctx, 'ray', 1, { underwater: false, name: `${name} · ray` }),
    disc: createFishBatch(ctx, 'disc', 1, { underwater: false, name: `${name} · disc` }),
  }
  for (const batch of Object.values(batches)) group.add(batch.mesh)
  const matrix = new THREE.Matrix4()
  let current: FishShape | null = null
  let shownLook: FishLook | null = null
  return {
    group,
    show(look, length = 0.75) {
      group.visible = Boolean(look)
      if (!look) return
      current = look.shape
      for (const [shape, batch] of Object.entries(batches)) batch.mesh.visible = shape === current
      const batch = batches[look.shape]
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
      if (!current) return
      const batch = batches[current]
      batch.setSwim(0, phase, amplitude)
      batch.setInflate(0, inflate)
      batch.commit(1)
    },
  }
}
