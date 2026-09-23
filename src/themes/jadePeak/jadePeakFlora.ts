import * as THREE from 'three'
import { LowPolyModelContext, leafGeometry, type Vec3 } from '../shared/lowPolyModelContext'
import {
  GROUND_Y,
  JADE_RADII,
  jadePeakHeight,
  jadeMountainSurface,
  shapedRadius,
  shoreDrift,
} from './jadePeakTerrain'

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
 * **全部避开可建格**：设施要落在平坦海岸带上，植被挡住建造面就是 bug 而不是装饰。
 */

/**
 * 本主题自备的**低分辨率**叶片。
 *
 * 珊瑚秘湾的 `leaf` 是 `leafGeometry(14)`（56 面/片），因为它的画幅只有 60、镜头贴得近。
 * 翡翠孤峰的开场 `viewHeight` 是 300，一片棕榈叶在全景里只有几个像素——照抄高分辨率叶片
 * 会把三角面顶到 72 万（实测），而画面上一点差别都看不出来。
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
    frond: ctx.geometry(leafGeometry(5)),
    blade: ctx.geometry(leafGeometry(3, false)),
    // 5 边、无端盖：10 面，而共享的 `cylinder` 是 32 面。树干一根接一根，差距成倍放大。
    trunk: ctx.geometry(new THREE.CylinderGeometry(0.8, 1, 1, 5, 1, true)),
  }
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

/** 一棵椰子树：弯曲树干 + 双层叶冠 + 椰子。 */
function palm(
  ctx: LowPolyModelContext,
  frond: THREE.BufferGeometry,
  trunk: THREE.BufferGeometry,
  root: THREE.Group,
  x: number,
  z: number,
  seed: number,
) {
  const height = 5.4 + hash(seed) * 3.2
  const direction = hash(seed + 3.1) * Math.PI * 2
  const bendX = Math.cos(direction) * 1.35,
    bendZ = Math.sin(direction) * 1.35
  ctx.onGround(x, z, () => {
    // 树干用二次曲线弯出去，逐段收细——直筒树干一眼就是圆柱。
    // 6 段就够：每段是一个 32 面的圆柱，19 段等于每棵树光树干就 608 面。
    for (let j = 0; j < 6; j++) {
      const a = j / 6,
        b = (j + 1) / 6
      ctx.beam(
        root,
        [x + bendX * a * a, height * a, z + bendZ * a * a],
        [x + bendX * b * b, height * b, z + bendZ * b * b],
        0.3 - a * 0.13,
        j % 3 ? TRUNK : TRUNK_LIGHT,
        trunk,
      )
    }
    const crown: Vec3 = [x + bendX, height, z + bendZ]
    // 两层叶：上层短而扬、下层长而垂，只有一层会像把伞。
    for (let j = 0; j < 12; j++) {
      const tier = Math.floor(j / 6)
      const angle = ((j % 6) * Math.PI * 2) / 6 + seed * 0.7 + tier * 0.52
      const length = (tier ? 2.9 : 3.5) + hash(seed + j * 7.3) * 0.7
      ctx.add(
        root,
        frond,
        PALM_GREENS[j % PALM_GREENS.length]!,
        crown,
        [length, length, length * 1.4],
        [0, angle, tier ? 0.6 : -0.05],
        ctx.foliage,
      )
    }
    for (let j = 0; j < 2; j++)
      ctx.add(
        root,
        ctx.round,
        0x8e8452,
        [crown[0] + Math.cos(j * 2.1) * 0.22, crown[1] - 0.22, crown[2] + Math.sin(j * 2.1) * 0.22],
        [0.2, 0.23, 0.2],
      )
  })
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

/**
 * 铺满全岛的植被。
 *
 * 落位用**极坐标扫描**而不是矩形网格：这个岛是环形结构，按半径分层才能自然地表达
 * 「岸边椰林 → 过渡草地 → 山林 → 脊线裸岩」这条序列。
 */
export function buildJadeFlora(ctx: LowPolyModelContext, root: THREE.Group): void {
  const { peakFoot, coastEdge, shore } = JADE_RADII
  const { frond, blade, trunk, crown, canopyMaterial } = floraGeometries(ctx)

  // —— 海岸椰林：沿沙滩内侧，**成簇**而不是等距单行 ——
  // 等距一圈一眼就是程序生成的；真实海岸是三五成群、群与群之间有豁口。
  for (let cluster = 0; cluster < 34; cluster++) {
    const cs = cluster * 13.7
    const clusterAngle = (cluster / 34) * Math.PI * 2 + (hash(cs) - 0.5) * 0.16
    // 东南迎宾湾疏开视线，北侧密林岬聚树，西南沙嘴留出整片裸沙。
    // 区域以世界方位为准，移动小屋不会带着整条海岸的植物迁移。
    const quietSpit = clusterAngle > 1.9 && clusterAngle < 3.2
    const welcomeBay = clusterAngle > 5.15 || clusterAngle < 0.35
    const forestCape = clusterAngle > 3.35 && clusterAngle < 5.05
    if (quietSpit ? hash(cs + 41) > 0.27 : welcomeBay ? hash(cs + 41) > 0.49 : hash(cs + 41) > 0.82)
      continue
    const count = quietSpit
      ? 1 + Math.floor(hash(cs + 5.1) * 2)
      : forestCape
        ? 3 + Math.floor(hash(cs + 5.1) * 4)
        : 2 + Math.floor(hash(cs + 5.1) * 3)
    for (let i = 0; i < count; i++) {
      const seed = cs + i * 3.77
      const angle = clusterAngle + (hash(seed) - 0.5) * 0.16
      // 在**整条沙带**上散开，不是贴着内缘排一行——只落在一条窄带上，做了簇也还是项链。
      // 沙嘴方位上跟着外推，沙舌上才有零星几棵椰子（参考图里正是这样）。
      const outer = shore + shoreDrift(angle)
      const r = coastEdge + 1.5 + hash(seed + 1.3) * (outer - coastEdge - 3)
      const lobeFactor = 100 / shapedRadius(Math.cos(angle) * 100, Math.sin(angle) * 100)
      const x = Math.cos(angle) * r * lobeFactor,
        z = Math.sin(angle) * r * lobeFactor
      if (isBuildableGround(x, z)) continue
      if (jadePeakHeight(x, z) < 0.6) continue // 别长到水里
      palm(ctx, frond, trunk, root, x, z, seed)
    }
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
