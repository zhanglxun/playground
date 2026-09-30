import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { WorldDefinition } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { LowPolyModelContext, leafGeometry } from '../shared/lowPolyModelContext'
import { JADE_PALM_GROVES } from './jadePeakPalmGroves'
import {
  GROUND_Y,
  JADE_RADII,
  jadePeakHeight,
  jadeMountainSurface,
  shapedRadius,
} from './jadePeakTerrain'
import { jadeMotuPalmLayout } from './jadePeakMotu'

/**
 * 翡翠孤峰的植被——「翡翠」二字的来源。
 *
 * 工艺照搬珊瑚秘湾：共享几何原语 + 实例化批次 + 显式调色板，靠色差和剪影做层次，
 * 不靠贴图也不靠堆面数。分三层：
 *
 * - **海岸椰林**：沿海岸带外缘，弯曲树干 + 双层叶冠 + 椰子。
 * - **山体密林**：山坡成簇阔叶树，低处密、脊线疏、沟谷最密。
 * - **地被**：草丛与花，铺在椰林与密林之间的过渡带。
 *
 * 山林和地被避开可建格；椰林是可移动景观，由设计器调整与设施的关系。
 */

/**
 * 山林继续使用低面数冠团，海岸椰叶保留与珊瑚秘湾一致的近景曲面。
 *
 * 旧版按 viewHeight=300 将椰叶减到 5 段，但相机允许放大至可见高度 15；
 * 近景因此暴露折线、稀疏叶脉。只恢复海岸椰叶，山林叶片仍用低面数原语。
 */
function floraGeometries(ctx: LowPolyModelContext) {
  // 闭合冠团承担中远景体积，轮廓宽叶承担近景辨识度。
  const crown = new THREE.SphereGeometry(1, 7, 4)
  const p = crown.attributes.position!
  const colors: number[] = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const bulge = 1 + 0.12 * Math.sin(x * 5.1 + z * 3.7) + 0.07 * Math.cos(z * 6.3 - y * 3)
    p.setXYZ(i, x * bulge, y + x * 0.1, z * bulge)
    const light = THREE.MathUtils.lerp(0.57, 1, THREE.MathUtils.smoothstep(y, -1, 0.8))
    colors.push(light, light, light)
  }
  crown.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  crown.computeVertexNormals()
  const canopyMaterial = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }),
  )
  return {
    crown: ctx.geometry(crown),
    canopyMaterial,
    frond: palmFrond(ctx),
    blade: ctx.geometry(leafGeometry(3, false)),
    // 5 边、无端盖：10 面，而共享的 `cylinder` 是 32 面。树干一根接一根，差距成倍放大。
    trunk: ctx.geometry(new THREE.CylinderGeometry(0.8, 1, 1, 5, 1, true)),
    coconut: ctx.geometry(new THREE.IcosahedronGeometry(1, 0)),
  }
}

function palmFrond(ctx: LowPolyModelContext, segments = 5): THREE.BufferGeometry {
  // Match Coral Cove's curved, notched outline; retain Jade's broader crown.
  const leaf = leafGeometry(segments)
  const p = leaf.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    p.setZ(i, p.getZ(i) * 1.4)
    // Shallow alternating folds catch light along the lateral veins.
    if (i % 3 !== 1) p.setY(i, p.getY(i) + Math.cos(p.getX(i) * Math.PI * 14) * 0.009)
  }
  leaf.computeVertexNormals()
  return ctx.geometry(leaf)
}

/** 位置驱动的确定性随机——同一个岛每次构建长得一样，不需要存种子。 */
function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** 棕榈叶：同族五色，靠色差分出叶片层次，不靠贴图。 */
const PALM_GREENS = [0x5fa03a, 0x4c8f3e, 0x7cb44a, 0x3d7a46, 0x93c257]
/**
 * 山林：比椰林深一档。
 *
 * 树冠必须和脚下的地面拉开明度差才有剪影——珊瑚秘湾是深绿压在暖沙上，一眼就是树；
 * 同明度的绿叠在绿上，远看只会糊成一片。
 */
const FOREST_GREENS = [0x397557, 0x2c6148, 0x4d8657, 0x24563f, 0x62924e]
const FOREST_LIGHT = [0x668d4d, 0x789e55, 0x5e8547]
const FOREST_DARK = [0x254d3d, 0x305b46, 0x346449]
const TRUNK = 0xa9986b,
  TRUNK_LIGHT = 0xc4b589,
  BRANCH = 0x6b5637

/** 可建格（平坦海岸带）——植被一律避开。 */
function isBuildableGround(x: number, z: number): boolean {
  return Math.abs(jadePeakHeight(x, z) - GROUND_Y) < 0.01
}

const compose = (
  position: THREE.Vector3,
  scale: THREE.Vector3,
  rotation = new THREE.Quaternion(),
) => new THREE.Matrix4().compose(position, rotation, scale)

/** 把一个原语烘成带顶点色的零件，好和别的零件合并成一个实例化几何。 */
export function colouredPart(
  source: THREE.BufferGeometry,
  color: number,
  matrix: THREE.Matrix4,
  leaf = false,
): THREE.BufferGeometry {
  let part = source.clone()
  if (part.index) {
    const expanded = part.toNonIndexed()
    part.dispose()
    part = expanded
  }
  for (const key of Object.keys(part.attributes))
    if (key !== 'position' && key !== 'normal') part.deleteAttribute(key)
  const tint = new THREE.Color(color)
  const rgb = new Float32Array(part.getAttribute('position').count * 3)
  const local = part.getAttribute('position')
  for (let i = 0; i < rgb.length; i += 3) {
    const v = i / 3
    // A lighter central rib and subtle transverse bands keep each large
    // frond readable at close camera distances without a texture draw call.
    const ridge = leaf ? 1.08 - Math.abs(local.getZ(v)) * 0.36 : 1
    const vein = leaf ? 0.97 + Math.cos(local.getX(v) * Math.PI * 14) * 0.065 : 1
    rgb[i] = tint.r * ridge * vein
    rgb[i + 1] = tint.g * ridge * vein
    rgb[i + 2] = tint.b * ridge * vein
  }
  part.applyMatrix4(matrix)
  part.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
  return part
}

export function mergeParts(ctx: LowPolyModelContext, parts: THREE.BufferGeometry[], label: string) {
  const merged = mergeGeometries(parts, false)
  parts.forEach((part) => part.dispose())
  if (!merged) throw new Error(`${label}几何无法合并`)
  return ctx.geometry(merged)
}

/**
 * 倒伏椰树的弯曲形态。离竖直的偏角 `tilt` 从 `startTilt` 渐变到 `endTilt`，渐变发生在树干
 * 长度的 `[riseFrom, riseTo]` 段里：`riseFrom` 之前保持 `startTilt`（贴着地横着长），之后才
 * 向上翘起。默认（未给）是线性渐变，与原来的斜倒椰树完全一致。
 */
interface PalmBend {
  length: number
  startTilt: number
  endTilt: number
  riseFrom: number
  riseTo: number
  /** 树干横向蛇行的幅度与频率（周数）。 */
  wobble: number
  wobbleCycles: number
  baseRadius: number
}

/** 伏卧弯：几乎贴地横着爬出去一大段，最后一截才翘起来（沙洲上的"倒伏椰"）。 */
const PRONE_BEND: PalmBend = {
  length: 8.6,
  startTilt: 1.5,
  endTilt: 0.12,
  riseFrom: 0.32,
  riseTo: 0.96,
  wobble: 0.35,
  wobbleCycles: 0.65,
  baseRadius: 0.4,
}

/** 横斜蛇行：长而低的 S 形，先横着长、中段扭一下，再斜着往上。 */
const SPRAWL_BEND: PalmBend = {
  length: 10.4,
  startTilt: 1.4,
  endTilt: 0.5,
  riseFrom: 0.12,
  riseTo: 0.8,
  wobble: 1.15,
  wobbleCycles: 1,
  baseRadius: 0.36,
}

/** One coloured tree mesh, instanced once per grove so editable groups cost one draw each. */
function palmGeometry(
  ctx: LowPolyModelContext,
  frond: THREE.BufferGeometry,
  trunk: THREE.BufferGeometry,
  leaning = false,
  detailed = false,
  bend?: PalmBend,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = (source: THREE.BufferGeometry, color: number, matrix: THREE.Matrix4, leaf = false) =>
    parts.push(colouredPart(source, color, matrix, leaf))
  const segment = (start: THREE.Vector3, end: THREE.Vector3, radius: number, color: number) => {
    const delta = end.clone().sub(start)
    add(
      trunk,
      color,
      compose(
        start.clone().add(end).multiplyScalar(0.5),
        new THREE.Vector3(radius, delta.length(), radius),
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()),
      ),
    )
  }
  let crown: THREE.Vector3
  if (!leaning) {
    const height = 7.1,
      bendX = 1.15,
      bendZ = 0.62
    const segments = detailed ? 19 : 6
    for (let j = 0; j < segments; j++) {
      const a = j / segments,
        b = (j + 1) / segments
      segment(
        new THREE.Vector3(bendX * a * a, height * a, bendZ * a * a),
        new THREE.Vector3(bendX * b * b, height * b, bendZ * b * b),
        0.3 - a * 0.13,
        j % 3 ? TRUNK : TRUNK_LIGHT,
      )
    }
    crown = new THREE.Vector3(bendX, height, bendZ)
  } else {
    // 被风压斜、朝海伸出去的椰树：根部几乎贴着沙倒出去，越往上越朝光回弯——
    // 热带海滩上最有辨识度的那道"香蕉弧"。角度从 64° 渐收到 16°（离竖直的偏角）。
    const length = bend?.length ?? 10.2,
      segments = detailed ? 19 : 10
    const point = new THREE.Vector3(0, 0.2, 0)
    for (let j = 0; j < segments; j++) {
      const a = j / segments
      const blend = bend ? THREE.MathUtils.smoothstep(a, bend.riseFrom, bend.riseTo) : a
      const tilt = THREE.MathUtils.lerp(bend?.startTilt ?? 1.12, bend?.endTilt ?? 0.28, blend)
      const sway = bend
        ? (Math.sin((a + 1 / segments) * Math.PI * 2 * bend.wobbleCycles) -
            Math.sin(a * Math.PI * 2 * bend.wobbleCycles)) *
          bend.wobble
        : Math.sin(a * 2.4) * 0.12
      const next = point
        .clone()
        .add(
          new THREE.Vector3(
            Math.sin(tilt) * (length / segments),
            Math.cos(tilt) * (length / segments),
            sway,
          ),
        )
      const base = bend?.baseRadius ?? 0.34
      segment(point, next, base - a * (base * 0.47), j % 3 ? TRUNK : TRUNK_LIGHT)
      point.copy(next)
    }
    crown = point.clone()
    // 裸露的根团：被浪掏空了沙，一圈须根从树干底部斜扎进沙里。
    for (let j = 0; j < 11; j++) {
      const angle = (j / 11) * Math.PI * 2 + hash(40 + j) * 0.4
      const reach = 0.55 + hash(60 + j) * 0.45
      segment(
        new THREE.Vector3(
          Math.cos(angle) * 0.12,
          0.55 + hash(80 + j) * 0.2,
          Math.sin(angle) * 0.12,
        ),
        new THREE.Vector3(Math.cos(angle) * reach, -0.15, Math.sin(angle) * reach),
        0.06,
        j % 2 ? 0x7c6947 : 0x8f7b55,
      )
    }
  }
  for (let j = 0; j < 13; j++) {
    const tier = Math.floor(j / 7)
    const angle = ((j % 7) * Math.PI * 2) / 7 + tier * 0.39
    const length = (tier ? 3.1 : 3.8) + hash(91 + j * 7.3) * 0.65
    add(
      frond,
      PALM_GREENS[j % PALM_GREENS.length]!,
      compose(
        crown,
        new THREE.Vector3(length, length, length * 1.4),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, angle, tier ? 0.6 : -0.05)),
      ),
      true,
    )
  }
  const coconut = ctx.geometry(new THREE.IcosahedronGeometry(1, 0))
  for (let j = 0; j < 7; j++) {
    const bunch = Math.floor(j / 3)
    const angle = bunch * 2.1 + (j % 3) * 0.28
    add(
      coconut,
      j % 3 ? 0xa7844e : 0xc2a05b,
      compose(
        crown
          .clone()
          .add(
            new THREE.Vector3(
              Math.cos(angle) * 0.42,
              -1.16 - (j % 3) * 0.27,
              Math.sin(angle) * 0.42,
            ),
          ),
        new THREE.Vector3(0.28, 0.32, 0.28),
      ),
    )
  }
  return mergeParts(ctx, parts, '椰树')
}

/** 落椰：枯黄、褐色、还带青的混着。 */
const FALLEN_COCONUT = [0x8a6a3e, 0x6b4f2e, 0xa7924f, 0x7d5e35]
const DEAD_FROND = [0x7e6238, 0x6a5230, 0x8f7447]

/**
 * 一棵椰树冠下的一堆落椰 + 一片枯叶，**合成一个几何**，每丛树只多一个批次。
 *
 * 单颗椰子全景只有 1 像素，所以成堆；枯叶 3 单位长，全景约 10 像素，是这组里真正读得出来
 * 的东西。堆半径约 1.3，放在沙滩斜坡上高差不到 0.2，整堆一起贴地就够了。
 */
function litterPileGeometry(
  ctx: LowPolyModelContext,
  coconut: THREE.BufferGeometry,
  frond: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const nuts: [number, number, number][] = [
    [0, 0, 0.29],
    [0.5, 0.18, 0.27],
    [0.22, -0.46, 0.3],
    [-0.62, 0.35, 0.26],
    [1.15, -0.55, 0.28],
  ]
  nuts.forEach(([x, z, size], i) =>
    parts.push(
      colouredPart(
        coconut,
        FALLEN_COCONUT[i % FALLEN_COCONUT.length]!,
        compose(
          new THREE.Vector3(x, size * 0.6, z),
          new THREE.Vector3(size, size * 1.12, size),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(i * 0.7, i * 1.3, 0)),
        ),
      ),
    ),
  )
  // 压扁、收窄的叶片：原本拱起、梢头下垂，压扁后就是塌在沙上的一片枯叶；
  // 宽度不收，整片摊平读成一张纸板。
  parts.push(
    colouredPart(
      frond,
      DEAD_FROND[0]!,
      compose(
        new THREE.Vector3(-0.4, 0.12, 0.7),
        new THREE.Vector3(3, 0.66, 1.8),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.5, 0.06)),
      ),
      true,
    ),
  )
  return mergeParts(ctx, parts, '落椰')
}

/**
 * 漂浮物一簇：两颗椰子 + 一片还绿着的棕榈叶（0.6.1 P5-4）。
 *
 * 与落椰同一套原语和烘焙材质：**不新增材质**。叶子比沙滩上的枯叶更绿、更舒展，
 * 因为它泡在水里，没晒干。椰子露出水面的一半靠 y 偏移交代，模型本身不做"半沉"。
 */
function flotsamGeometry(
  ctx: LowPolyModelContext,
  coconut: THREE.BufferGeometry,
  frond: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const nuts: [number, number, number, number][] = [
    [0.15, 0.1, 0.3, 0x6b4a2f],
    [0.72, -0.34, 0.27, 0x7a5636],
  ]
  nuts.forEach(([x, z, size, color], i) =>
    parts.push(
      colouredPart(
        coconut,
        color,
        compose(
          new THREE.Vector3(x, size * 0.25, z),
          new THREE.Vector3(size, size * 1.05, size),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(i * 0.9, i * 1.7, 0)),
        ),
      ),
    ),
  )
  parts.push(
    colouredPart(
      frond,
      0x5d8f4e,
      compose(
        new THREE.Vector3(-0.5, 0.05, 0.25),
        new THREE.Vector3(2.7, 0.5, 1.5),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.35, 0.03)),
      ),
      true,
    ),
  )
  return mergeParts(ctx, parts, '漂浮椰叶')
}

/** 三处椰树（海岸椰林、小舍椰树、倾斜椰树）共用一套几何和材质：材质预算按主题算。 */
const palmKits = new WeakMap<LowPolyModelContext, ReturnType<typeof createPalmKit>>()
function createPalmKit(ctx: LowPolyModelContext) {
  const geometries = floraGeometries(ctx)
  const detailedFrond = palmFrond(ctx, 14)
  return {
    ...geometries,
    detailedUpright: palmGeometry(ctx, detailedFrond, geometries.trunk, false, true),
    detailedLeaning: palmGeometry(ctx, detailedFrond, geometries.trunk, true, true),
    upright: palmGeometry(ctx, geometries.frond, geometries.trunk),
    leaning: palmGeometry(ctx, geometries.frond, geometries.trunk, true),
    prone: palmGeometry(ctx, geometries.frond, geometries.trunk, true, false, PRONE_BEND),
    sprawl: palmGeometry(ctx, geometries.frond, geometries.trunk, true, false, SPRAWL_BEND),
    pile: litterPileGeometry(ctx, geometries.coconut, geometries.frond),
    flotsam: flotsamGeometry(ctx, geometries.coconut, geometries.frond),
    material: ctx.material(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        side: THREE.DoubleSide,
      }),
    ),
  }
}
/** 顶点色、双面的烘焙件共用这一份材质（椰树、落椰、潮线碎屑）。 */
export function jadeBakedMaterial(ctx: LowPolyModelContext): THREE.Material {
  return palmKit(ctx).material
}
/** 漂浮椰子+棕榈叶簇的几何与材质（与椰树共用烘焙材质，不新增材质）。 */
export function jadeFlotsamKit(ctx: LowPolyModelContext) {
  const { flotsam, material } = palmKit(ctx)
  return { geometry: flotsam, material }
}
function palmKit(ctx: LowPolyModelContext) {
  let kit = palmKits.get(ctx)
  if (!kit) palmKits.set(ctx, (kit = createPalmKit(ctx)))
  return kit
}

function placePile(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  x: number,
  z: number,
  seed: number,
): void {
  const { pile, material } = palmKit(ctx)
  const scale = 0.85 + hash(seed + 23.3) * 0.3
  ctx.onGround(x, z, () =>
    ctx.add(
      root,
      pile,
      0xffffff,
      [x, 0, z],
      [scale, scale, scale],
      [0, hash(seed + 24.1) * 6.28, 0],
      material,
    ),
  )
}

/**
 * 倾斜的椰树：可移动地标，局部 +x 就是它倒向的方向（摆放时朝海）。
 * 树冠远远伸出去，所以落椰在冠下而不是根旁。
 */
export function buildJadeLeaningPalms(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  definition: Readonly<WorldDefinition>,
): void {
  const { leaning: geometry, material } = palmKit(ctx)
  JADE_LEANING_PALMS.forEach((id, index) => {
    const palm = placeLandmark(new THREE.Group(), definition, id)
    palm.name = `倾斜椰树 ${index + 1}`
    root.add(palm)
    ctx.onGround(0, 0, () =>
      ctx.add(palm, geometry, 0xffffff, [0, 0, 0], [1, 1, 1], [0, 0, 0], material),
    )
    placePile(ctx, palm, 6.4, 0.1, 4200 + index * 17)
  })
}

export const JADE_LEANING_PALMS = ['jade-leaning-palm-1', 'jade-leaning-palm-2'] as const

/**
 * 礁环沙洲上的倒伏椰树（0.6.1 C7，第二版）。
 *
 * 第一版一个沙洲种 4～5 棵形状一样的直立树，太多也太规矩。现在**只有天然沙洲上两棵**，
 * 而且都是倒伏的：树干贴着沙横着爬出去一大段，最后才翘起来——沙洲上的椰树被风和浪压了很多年，
 * 本来就不会长得笔直。两棵**形态各异**：一棵伏卧弯，一棵横斜蛇行。
 *
 * **两棵合并成一个几何、一个批次**：它们是静态的、固定在沙洲上，不需要各自的实例变换。
 * 顶点直接烘成世界坐标（含地面高度），所以不走 `onGround`。材质仍是椰树的烘焙材质。
 */
export function buildJadeMotuPalms(ctx: LowPolyModelContext, root: THREE.Group): void {
  const { prone, sprawl, material } = palmKit(ctx)
  const parts = jadeMotuPalmLayout(jadePeakHeight).map((palm) => {
    const part = (palm.kind === 'prone' ? prone : sprawl).clone()
    part.applyMatrix4(
      compose(
        new THREE.Vector3(palm.x, jadePeakHeight(palm.x, palm.z), palm.z),
        new THREE.Vector3(palm.scale, palm.scale, palm.scale),
        // 局部 +x 是倒伏方向；yaw 转向它，绕 x 再滚一点，让两棵翘起的方向也不一样。
        new THREE.Quaternion().setFromEuler(new THREE.Euler(palm.roll, palm.yaw, 0)),
      ),
    )
    return part
  })
  if (parts.length === 0) return
  const pair = mergeParts(ctx, parts, '沙洲倒伏椰树')
  ctx.add(root, pair, 0xffffff, [0, 0, 0], [1, 1, 1], [0, 0, 0], material)
}

/** The cottage uses the same full-crowned palm asset as the movable coastal groves. */
export function buildJadeCottagePalms(ctx: LowPolyModelContext, root: THREE.Group): void {
  const { upright: geometry, material } = palmKit(ctx)
  for (const [x, z, scale, yaw] of [
    [-6.7, -4.6, 1.12, 0.3],
    [5.9, -5.4, 1.01, 2.2],
    [8.1, 0.6, 0.87, 1.1],
  ] as const)
    ctx.onGround(x, z, () =>
      ctx.add(root, geometry, 0xffffff, [x, 0, z], [scale, scale, scale], [0, yaw, 0], material),
    )
}

/** 三种剪影：偏心阔冠、高冠乔木、脊线矮灌木。 */
function forestTree(
  ctx: LowPolyModelContext,
  blade: THREE.BufferGeometry,
  trunk: THREE.BufferGeometry,
  crown: THREE.BufferGeometry,
  canopyMaterial: THREE.Material,
  root: THREE.Group,
  x: number,
  z: number,
  scale: number,
  seed: number,
  species: number,
  palette: readonly number[],
) {
  const shrub = species === 2
  const trunkHeight = (shrub ? 0.55 : species === 1 ? 4.3 : 2.6) * scale
  const spread = (shrub ? 1.7 : species === 1 ? 2.4 : 3.0) * scale
  ctx.onGround(x, z, () => {
    ctx.beam(
      root,
      [x, 0, z],
      [x + 0.22 * scale, trunkHeight + scale, z],
      (shrub ? 0.11 : 0.23) * scale,
      BRANCH,
      trunk,
    )
    for (let j = 0; j < 3; j++) {
      const angle = seed + j * 2.4
      const reach = j === 0 ? 0 : spread * 0.53
      const cx = x + Math.cos(angle) * reach,
        cz = z + Math.sin(angle) * reach
      const cy = trunkHeight + (j === 0 ? 1.0 : j === 1 ? 0.25 : 0.6) * scale
      if (!shrub && j > 0)
        ctx.beam(root, [x, trunkHeight * 0.62, z], [cx, cy, cz], 0.11 * scale, BRANCH, trunk)
      const width = spread * (j === 0 ? 0.85 : 0.62)
      ctx.add(
        root,
        crown,
        palette[Math.floor(hash(seed + j * 2.7) * palette.length)]!,
        [cx, cy, cz],
        [width, width * (species === 1 ? 0.85 : 0.61), width * 0.85],
        [0.08, angle, 0.1],
        canopyMaterial,
      )
    }
    // 少量阔叶只放在冠缘，不再用六片细叶代替整棵树的体积。
    for (let j = 0; j < (shrub ? 5 : 3); j++) {
      const angle = seed + j * 2.1
      ctx.add(
        root,
        blade,
        palette[(j + 2) % palette.length]!,
        [
          x + Math.cos(angle) * spread * 0.8,
          trunkHeight + scale * 0.6,
          z + Math.sin(angle) * spread * 0.8,
        ],
        [scale * 1.5, scale * 1.4, scale * 3.8],
        [0.18, angle, 0.1],
        ctx.foliage,
      )
    }
  })
}

/** 一丛草：几片叶子围着一点散开，偶尔带一朵花。 */
function grassTuft(
  ctx: LowPolyModelContext,
  blade: THREE.BufferGeometry,
  root: THREE.Group,
  x: number,
  z: number,
  seed: number,
) {
  ctx.onGround(x, z, () => {
    const blades = 3
    for (let j = 0; j < blades; j++) {
      const angle = (j / blades) * Math.PI * 2 + seed
      const length = 0.5 + hash(seed + j * 5.1) * 0.45
      ctx.add(
        root,
        blade,
        FOREST_GREENS[(j + Math.floor(seed)) % FOREST_GREENS.length]!,
        [x + Math.cos(angle) * 0.1, 0.05, z + Math.sin(angle) * 0.1],
        [length, length, length],
        [0.95, angle, 0],
        ctx.foliage,
      )
    }
    if (hash(seed + 17.7) > 0.72)
      ctx.add(
        root,
        ctx.round,
        [0xf0d05a, 0xe8836d, 0xdca7d8][Math.floor(hash(seed + 23) * 3)]!,
        [x, 0.42, z],
        [0.11, 0.11, 0.11],
      )
  })
}

/** 椰林丛内每棵树的组内局部位置——占地保护格与建模共用这一份。 */
export function jadeGroveTreeLayout(index: number) {
  const spec = JADE_PALM_GROVES[index]!
  return Array.from({ length: spec.count }, (_, i) => {
    const seed = 700 + index * 43.7 + i * 7.31
    const angle = i * 2.399 + hash(seed) * 0.6
    const radius = i === 0 ? 0 : (0.36 + Math.sqrt(hash(seed + 1.7)) * 0.64) * spec.spread
    return {
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      scale: 0.79 + hash(seed + 4.2) * 0.31,
      yaw: hash(seed + 3.1) * 6.28,
      seed,
    }
  })
}

/**
 * 铺满全岛的植被。
 *
 * 落位用**极坐标扫描**而不是矩形网格：这个岛是环形结构，按半径分层才能自然地表达
 * 「岸边椰林 → 过渡草地 → 山林 → 脊线裸岩」这条序列。
 */
export function buildJadeFlora(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  definition: Readonly<WorldDefinition>,
): void {
  const { peakFoot, coastEdge } = JADE_RADII
  const { blade, trunk, crown, canopyMaterial } = floraGeometries(ctx)
  const { upright: palmTree, material: palmMaterial } = palmKit(ctx)

  const pendingLitter: (() => void)[] = []
  // —— 海岸椰林：疏密不等的独立树丛，留出大片无树的沙滩 ——
  // 树的位置在组内用局部坐标；移动/旋转整丛后 updateGrounding 会逐棵重新贴地。
  for (const [index, spec] of JADE_PALM_GROVES.entries()) {
    const grove = placeLandmark(new THREE.Group(), definition, spec.id)
    grove.name = `椰林丛 ${index + 1}`
    root.add(grove)
    for (const { x, z, scale, yaw, seed } of jadeGroveTreeLayout(index)) {
      ctx.onGround(x, z, () =>
        ctx.add(
          grove,
          palmTree,
          0xffffff,
          [x, 0, z],
          [scale, scale, scale],
          [0, yaw, 0],
          palmMaterial,
        ),
      )
      // 树冠在树干弯过去的那一侧：局部 (1.15, 0.62) 按树的朝向转过去。约六成的树下有落椰。
      if (hash(seed + 21.3) < 0.6)
        pendingLitter.push(() =>
          placePile(
            ctx,
            grove,
            x + (1.15 * Math.cos(yaw) + 0.62 * Math.sin(yaw)) * scale,
            z + (-1.15 * Math.sin(yaw) + 0.62 * Math.cos(yaw)) * scale,
            seed,
          ),
        )
    }
    // 先把整丛椰树入批，再加落椰和枯叶：椰树批次保持是这个组的第一个子节点。
    pendingLitter.splice(0).forEach((build) => build())
  }

  // —— 山体密林：成簇生长，山脚最密、越高越疏 ——
  // 均匀随机撒点出来是一片"噪点"；真实林子是一团一团的，团与团之间有林窗。
  const planted: [number, number][] = []
  for (let cluster = 0; cluster < 95; cluster++) {
    const cs = cluster * 17.3 + 40
    // 整个林簇共享一种色系，远景才会出现可辨识的斑块，而不是逐叶杂色。
    const palette =
      hash(cs + 31.7) < 0.13 ? FOREST_LIGHT : hash(cs + 31.7) < 0.28 ? FOREST_DARK : FOREST_GREENS
    const clusterAngle = hash(cs) * Math.PI * 2
    // sqrt 分布让簇心在面积上均匀，不会全挤在圆心。
    const clusterR = Math.sqrt(hash(cs + 2.7)) * peakFoot
    const lobeFactor =
      100 / shapedRadius(Math.cos(clusterAngle) * 100, Math.sin(clusterAngle) * 100)
    const cx = Math.cos(clusterAngle) * clusterR * lobeFactor,
      cz = Math.sin(clusterAngle) * clusterR * lobeFactor
    const spread = 4 + hash(cs + 7.7) * 7
    for (let i = 0; i < 18; i++) {
      const seed = cs + i * 7.13
      const a = hash(seed) * Math.PI * 2
      const d = Math.sqrt(hash(seed + 2.1)) * spread
      const x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d
      const { height, rock, slope } = jadeMountainSurface(x, z)
      if (isBuildableGround(x, z)) continue
      if (shapedRadius(x, z) > peakFoot - 3 || height < GROUND_Y + 0.15 || height > 42) continue
      if (rock > 0.5 || slope > 1.55) continue
      const thinning = THREE.MathUtils.smoothstep(height, 23, 42)
      if (hash(seed + 5.5) < thinning * 0.65) continue
      // 防止簇心堆叠；冠层可以重叠，树干不要扎成一束。
      if (planted.some(([px, pz]) => Math.hypot(px - x, pz - z) < 2.5)) continue
      planted.push([x, z])
      const species = height > 27 || slope > 0.9 ? 2 : hash(seed + 12) > 0.76 ? 1 : 0
      forestTree(
        ctx,
        blade,
        trunk,
        crown,
        canopyMaterial,
        root,
        x,
        z,
        0.83 + hash(seed + 9.1) * 0.42,
        seed,
        species,
        palette,
      )
    }
  }

  // —— 地被：椰林与密林之间的过渡带 ——
  for (let i = 0; i < 300; i++) {
    const seed = i * 11.9 + 500
    const angle = hash(seed) * Math.PI * 2
    const r = peakFoot * 0.45 + hash(seed + 3.3) * (coastEdge - peakFoot * 0.45)
    const lobeFactor = 100 / shapedRadius(Math.cos(angle) * 100, Math.sin(angle) * 100)
    const x = Math.cos(angle) * r * lobeFactor,
      z = Math.sin(angle) * r * lobeFactor
    if (isBuildableGround(x, z)) continue
    if (jadePeakHeight(x, z) < 0.4) continue
    grassTuft(ctx, blade, root, x, z, seed)
  }
}

/** Standard THREE.LOD keeps whole-island cost unchanged while close views get
 * Coral Cove's 14-segment leaves. Both levels share the grounded instance buffer.
 */
export function installJadePalmDetail(ctx: LowPolyModelContext, root: THREE.Group): () => void {
  const kit = palmKit(ctx)
  const targets: THREE.InstancedMesh[] = []
  const detailMeshes: THREE.InstancedMesh[] = []
  root.traverse((node) => {
    if (
      node instanceof THREE.InstancedMesh &&
      (node.geometry === kit.upright || node.geometry === kit.leaning)
    )
      targets.push(node)
  })
  for (const low of targets) {
    const parent = low.parent!
    const high = new THREE.InstancedMesh(
      low.geometry === kit.upright ? kit.detailedUpright : kit.detailedLeaning,
      low.material,
      low.count,
    )
    detailMeshes.push(high)
    high.name = '椰叶 · 近景曲面与叶脉'
    low.name = '椰叶 · 远景轮廓'
    high.instanceMatrix = low.instanceMatrix
    high.instanceColor = low.instanceColor
    high.castShadow = low.castShadow
    high.receiveShadow = low.receiveShadow
    // A moved grove reprojects the shared matrices; do not retain a stale high-LOD sphere.
    high.frustumCulled = false
    const lod = new THREE.LOD()
    lod.name = '椰树 · 距离细节'
    parent.add(lod)
    lod.addLevel(high, 0)
    lod.addLevel(low, 48, 0.12)
    high.visible = false
    low.visible = true
  }
  return () => detailMeshes.forEach((mesh) => mesh.dispose())
}
