import * as THREE from 'three'
import { CLIFF_ROCK_SHELVES } from './cliffFortressRockShelfAnchors'

/** 一块岩盘的占地与配色，从 Blender 原件提取；几何由本文件生成。 */
export interface RockShelfAnchor {
  x: number
  z: number
  /** 占地半径。石头的形体从它派生，不是反过来——见《场景与设施尺度规范》。 */
  rx: number
  rz: number
  /** 顶面高度，照抄原件，保证和草地的关系不变。 */
  top: number
  /** 原件该块的平均顶点色，直接作基色——明度标量反推不回原色，石头会整体发灰。 */
  rgb: readonly [number, number, number]
}

/** 可建造地面的高度（`groundSurfaceY`）。露出多少决定这块石头配几层。 */
const GRASS_Y = 8

/** 位置驱动的确定性随机：同一块岩石每次构建都长一样，不需要存种子。 */
function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/**
 * 崖顶岩盘：程序化的分层岩板。
 *
 * 阶段 1 把 Blender 的 `cliff-shelves` 剥出了网格（原 3,352 面），这里按低多边形自然地貌
 * 的既有手法重建，占地与配色仍用原件提取的锚点。
 *
 * **分层幅度必须随露出高度缩放**：这批锚点从露出草地 0.1 到 1.6 单位都有，在一块 0.27 高的
 * 薄板上套三层台阶只会做出一地碎片（第一版就是这么翻车的）。所以矮板是带裙摆的平顶薄板，
 * 只有够高的块才真分层：
 *
 * - **不等间距分层**：层厚各自浮动，等厚的层一眼就假。
 * - **连续裙摆**：最底层外扩并埋进草里，石头不会像贴上去的。
 * - **破口顶盖**：够高的块顶层咬掉一个缺口；薄板上咬一口只会变成缺角，所以不给。
 * - **双向顶点色**：明度自裙摆向顶盖爬升，层理靠顶点色而不是靠加面数。
 *
 * 全部合并成一份几何 → 一次绘制。
 */
export function buildRockShelves(): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const base = new THREE.Color()
  const shade = new THREE.Color()
  const baseByAnchor: (readonly [number, number, number])[] = []

  // 连通性聚类会把挨在一起的一排石头并成一个长包围盒（最长的到 9:1）。照着这种锚点
  // 直接长一块，出来的是躺在草地上的木板。按「簇状」拆成一串短块，长宽比压到 2:1 以内。
  const blocks: { x: number; z: number; rx: number; rz: number; top: number; seed: number }[] = []
  CLIFF_ROCK_SHELVES.forEach((anchor, index) => {
    const seed = index * 7.13 + anchor.x * 0.31 + anchor.z * 0.17
    const alongZ = anchor.rz >= anchor.rx
    const long = alongZ ? anchor.rz : anchor.rx
    const short = alongZ ? anchor.rx : anchor.rz
    const count = Math.max(1, Math.min(4, Math.round(long / short / 1.4)))
    for (let n = 0; n < count; n++) {
      // 沿长轴均匀落位，再各自偏一点，免得排成一条直线。
      const t = count === 1 ? 0 : (n / (count - 1) - 0.5) * 2
      const drift = (hash(seed + n * 4.7) - 0.5) * short * 0.5
      const reach = long - long / count
      blocks.push({
        x: anchor.x + (alongZ ? drift : t * reach),
        z: anchor.z + (alongZ ? t * reach : drift),
        rx: alongZ ? anchor.rx : Math.min(anchor.rx, long / count) * 1.15,
        rz: alongZ ? Math.min(anchor.rz, long / count) * 1.15 : anchor.rz,
        // 同一簇里各块高低略错开，不然像一排等高的桩。
        top: anchor.top + (hash(seed + n * 8.3) - 0.5) * 0.22,
        seed: seed + n * 19.7,
      })
    }
    baseByAnchor.push(...blocks.slice(baseByAnchor.length).map(() => anchor.rgb))
  })

  blocks.forEach((anchor, index) => {
    const seed = anchor.seed
    const rgb = baseByAnchor[index]!
    base.setRGB(rgb[0], rgb[1], rgb[2])

    // 太薄的块会退化成贴在草上的色斑，给一个最小露出高度。
    const exposed = Math.max(0.26, anchor.top - GRASS_Y)
    // 每层至少要有 0.3 单位才看得出是一层，否则只是一道噪点。
    const layers = Math.max(1, Math.min(4, Math.round(exposed / 0.3)))
    const sides = 6 + Math.floor(hash(seed + 11) * 3)
    const notch = Math.floor(hash(seed + 23) * sides)

    const thickness: number[] = []
    for (let layer = 0; layer < layers; layer++)
      // 不等间距：各层在平均厚度上下浮动约 ±35%。
      thickness.push((exposed / layers) * (0.65 + hash(seed + layer * 3.7) * 0.7))
    const body = thickness.reduce((a, b) => a + b, 0)

    // 环高由顶面倒推，顶环必须正好落在 `anchor.top`——把裙摆算进这条链里，
    // 整摞石头连同露出草地的部分会一起下沉，只剩顶面一层薄片浮在草上。
    const top = GRASS_Y + exposed
    const heights = [top - body - 0.55, top - body]
    for (let layer = 0; layer < layers; layer++)
      heights.push(heights[heights.length - 1]! + thickness[layer]!)

    // 收窄幅度随露出高度走：矮板几乎不收，保住那张平顶；高块才做出明显台阶。
    const step = Math.min(0.11, 0.04 + exposed * 0.05)

    let previousRing: number[] | null = null
    const spin = hash(seed + 31) * Math.PI
    for (let ring = 0; ring < heights.length; ring++) {
      const isSkirt = ring === 0
      const isCap = ring === heights.length - 1
      const taper = isSkirt ? 1.18 : 1 - (ring - 1) * step
      const current: number[] = []
      for (let s = 0; s < sides; s++) {
        const angle = (s / sides) * Math.PI * 2 + spin
        // 每个角单独抖动，避免规整多边形；幅度收着给，过了就从岩板变成碎片。
        const wobble = 0.84 + hash(seed + ring * 5.3 + s * 2.9) * 0.28
        let reach = taper * wobble
        if (isCap && s === notch && exposed > 0.5) reach *= 0.55
        current.push(positions.length / 3)
        positions.push(
          anchor.x + Math.cos(angle) * anchor.rx * reach,
          heights[ring]!,
          anchor.z + Math.sin(angle) * anchor.rz * reach,
        )
        const ramp = 0.86 + (ring / heights.length) * 0.24
        const bedding = (hash(seed + ring * 13.3) - 0.5) * 0.1
        shade.copy(base).multiplyScalar(ramp + bedding)
        colors.push(shade.r, shade.g, shade.b)
      }
      if (previousRing) {
        for (let s = 0; s < sides; s++) {
          const a = previousRing[s]!,
            b = previousRing[(s + 1) % sides]!
          const c = current[s]!,
            d = current[(s + 1) % sides]!
          indices.push(a, c, d, a, d, b)
        }
      }
      previousRing = current
    }
    // 平顶：扇形封口，不抬中心——原件是被海风磨平的岩板，起脊会让它变成小山包。
    const centre = positions.length / 3
    positions.push(anchor.x, top, anchor.z)
    shade.copy(base).multiplyScalar(1.14)
    colors.push(shade.r, shade.g, shade.b)
    for (let s = 0; s < sides; s++)
      indices.push(centre, previousRing![s]!, previousRing![(s + 1) % sides]!)
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
