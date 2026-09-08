import * as THREE from 'three'

import { TERRACE_STEP_HEIGHT, type TerraceField, type TerraceLevel } from './terraceTerrain'

/**
 * 由 `TerraceField` 的层号生成台面与崖面几何。
 *
 * ## 两条不能违反的约定
 *
 * 1. **0 层台面的顶面正好等于 `groundSurfaceY`。** 那是设施/道路/游客/建造网格共同
 *    锚定的契约值，差 0.08 就一次犯三样（底盘闪烁、路面闪烁、网格被埋）。这里由构造
 *    保证，并有断言看着。
 * 2. **主题不要再另画一张覆盖全图的地面板。** 台面由本函数出，包括 0 层。若主题另
 *    画一张全图地面，谷底那一层会被它整个盖住。
 *
 * ## 为什么手写顶点而不是拼 `PlaneGeometry`
 *
 * 台面已经被 `plateaus()` 合成大矩形、崖面被 `cliffs()` 合成长条，剩下的量很小；把它们
 * 合并成"每层一个网格 + 崖面一个网格"能把整片地形压到三四个 draw call。用一堆
 * `PlaneGeometry` 各自成 mesh 反而回到了实例化之前的老账。
 *
 * UV 取世界坐标 `(x, -z)`，与 `ExtrudeGeometry` 在别处生成的一致——贴图能跨越拼缝
 * 连续平铺，不会在矩形边界上断开。
 */
export interface TerracedTerrainOptions {
  field: TerraceField
  cellSize: number
  originWorldX: number
  originWorldZ: number
  /** 契约值：0 层台面的顶面高度。 */
  groundSurfaceY: number
  /** 每层台面的材质。同一个材质可以被多层共用。 */
  surfaceMaterialFor: (level: TerraceLevel) => THREE.Material
  /** 崖面材质。省略时不生成崖面（只想要分层地面时用）。 */
  cliffMaterial?: THREE.Material
  /**
   * 崖面的横向层理色带——红岩的签名观感（纪念碑谷那种一层深一层浅的水平纹路）。
   *
   * 走顶点色而不是贴图：色带宽度要跟着崖高走，贴图得为每种崖高各准备一张；而且
   * 顶点色不占纹理内存也不多一次采样。用它的材质必须 `vertexColors: true`。
   */
  strata?: {
    /** 每条色带的世界高度。 */
    bandHeight: number
    /** 自下而上循环取用。 */
    colors: readonly number[]
  }
}

interface MeshBuffers {
  positions: number[]
  normals: number[]
  uvs: number[]
  colors: number[]
}

function emptyBuffers(): MeshBuffers {
  return { positions: [], normals: [], uvs: [], colors: [] }
}

/**
 * 压入一个三角形。
 *
 * 绕序在这里是正确性问题不是风格问题：新西兰那条整条河曾经因为绕序反了被背面剔除，
 * 单元测试全绿也照样什么都看不见。所以调用点一律按"从法线方向看去逆时针"排顶点，
 * 并由 `terraceTerrainGeometry.test.ts` 用叉积把方向钉死。
 */
function pushTriangle(
  buffers: MeshBuffers,
  a: THREE.Vector3Like,
  b: THREE.Vector3Like,
  c: THREE.Vector3Like,
  normal: THREE.Vector3Like,
  color: THREE.Color | null,
): void {
  for (const vertex of [a, b, c]) {
    buffers.positions.push(vertex.x, vertex.y, vertex.z)
    buffers.normals.push(normal.x, normal.y, normal.z)
    buffers.uvs.push(vertex.x, -vertex.z)
    if (color) buffers.colors.push(color.r, color.g, color.b)
  }
}

function toGeometry(buffers: MeshBuffers): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buffers.normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffers.uvs, 2))
  if (buffers.colors.length > 0) {
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(buffers.colors, 3))
  }
  geometry.computeBoundingSphere()
  return geometry
}

export function createTerracedTerrain(options: TerracedTerrainOptions): THREE.Group {
  const { field, cellSize, originWorldX, originWorldZ, groundSurfaceY } = options
  const group = new THREE.Group()
  group.name = '台地地形'

  const surfaceY = (level: TerraceLevel) => groundSurfaceY + level * TERRACE_STEP_HEIGHT
  const worldX = (column: number) => originWorldX + column * cellSize
  const worldZ = (row: number) => originWorldZ + row * cellSize

  // —— 台面：每层合并成一个网格
  const byLevel = new Map<TerraceLevel, MeshBuffers>()
  const up = { x: 0, y: 1, z: 0 }
  for (const plateau of field.plateaus()) {
    let buffers = byLevel.get(plateau.level)
    if (!buffers) byLevel.set(plateau.level, (buffers = emptyBuffers()))
    const y = surfaceY(plateau.level)
    const x0 = worldX(plateau.minX)
    const x1 = worldX(plateau.maxX + 1)
    const z0 = worldZ(plateau.minY)
    const z1 = worldZ(plateau.maxY + 1)
    // 法线 +y 时的逆时针序，见 pushTriangle 的注释。
    pushTriangle(buffers, { x: x0, y, z: z0 }, { x: x0, y, z: z1 }, { x: x1, y, z: z1 }, up, null)
    pushTriangle(buffers, { x: x0, y, z: z0 }, { x: x1, y, z: z1 }, { x: x1, y, z: z0 }, up, null)
  }
  for (const [level, buffers] of [...byLevel].sort((a, b) => a[0] - b[0])) {
    const mesh = new THREE.Mesh(toGeometry(buffers), options.surfaceMaterialFor(level))
    mesh.name = `台面 ${level} 层`
    mesh.receiveShadow = true
    group.add(mesh)
  }

  // —— 崖面
  if (options.cliffMaterial) {
    const buffers = emptyBuffers()
    const strata = options.strata
    const color = new THREE.Color()
    for (const cliff of field.cliffs()) {
      const yTop = surfaceY(cliff.topLevel)
      const yBottom = surfaceY(cliff.bottomLevel)
      const normal =
        cliff.axis === 'z' ? { x: cliff.facing, y: 0, z: 0 } : { x: 0, y: 0, z: cliff.facing }

      // 沿崖面延伸方向的两端，按法线方向排成逆时针（见 pushTriangle）。
      const from = cliff.axis === 'z' ? worldZ(cliff.start) : worldX(cliff.start)
      const to =
        cliff.axis === 'z' ? worldZ(cliff.start + cliff.length) : worldX(cliff.start + cliff.length)
      // 两根轴的手性相反：沿 z 延伸的墙法线在 x 上，沿 x 延伸的墙法线在 z 上，
      // 叉积的正方向因此对调。共用一个判断会让其中一半的墙整面被背面剔除——
      // 这正是新西兰那条河消失的成因，所以下面的测试用叉积把两根轴都钉住。
      const [near, far] = (cliff.axis === 'z') === (cliff.facing === 1) ? [to, from] : [from, to]
      const fixed = cliff.axis === 'z' ? worldX(cliff.line) : worldZ(cliff.line)
      const at = (along: number, y: number): THREE.Vector3Like =>
        cliff.axis === 'z' ? { x: fixed, y, z: along } : { x: along, y, z: fixed }

      // 分成色带，自下而上。没配 strata 时整面一条。
      //
      // 带号由**整数计数器**算，不能拿累加出来的 y 去反推：`y += bandHeight` 累积的
      // 浮点误差会让 `floor` 掉一档，实测第 3 条带以上全部取到同一个颜色，层理就
      // 变成了两块纯色。`bandHeight` 应当能整除 `TERRACE_STEP_HEIGHT`，否则不同
      // 高度的崖对不齐同一条岩层（`baseIndex` 的 round 只在整除时才有意义）。
      const bandHeight = strata ? strata.bandHeight : yTop - yBottom
      const bandCount = Math.max(1, Math.ceil((yTop - yBottom) / bandHeight - 1e-6))
      const baseIndex = Math.round((yBottom - groundSurfaceY) / bandHeight)
      for (let band = 0; band < bandCount; band += 1) {
        const y = yBottom + band * bandHeight
        const bandTop = Math.min(yBottom + (band + 1) * bandHeight, yTop)
        let bandColor: THREE.Color | null = null
        if (strata && strata.colors.length > 0) {
          // 用绝对高度而不是这段崖自己的第几条来取色：相邻的谷沿与台崖高度不同，
          // 各数各的会让同一条水平岩层在两处对不上，纪念碑谷那种连续层理就散了。
          const palette = strata.colors
          const index = baseIndex + band
          bandColor = color.setHex(
            palette[((index % palette.length) + palette.length) % palette.length]!,
          )
        }
        pushTriangle(buffers, at(near, y), at(far, y), at(far, bandTop), normal, bandColor)
        pushTriangle(buffers, at(near, y), at(far, bandTop), at(near, bandTop), normal, bandColor)
      }
    }
    if (buffers.positions.length > 0) {
      const mesh = new THREE.Mesh(toGeometry(buffers), options.cliffMaterial)
      mesh.name = '崖面'
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
    }
  }

  return group
}
