import * as THREE from 'three'
import { createPalmTrunkGeometry, createPalmFrondGeometry } from './palmGeometry'

import type { WorldDefinition, WorldRuntime } from '../types'
import { buildAnimalModel } from '../../rendering/animals/animalModels/animalModelCtx'
import { getAnimalModelBuilder } from '../../rendering/animals/animalModels/animalModelRegistry'
import { placeLandmark } from '../shared/landmarkPlacement'
import {
  ATOLL,
  CELL_SIZE,
  CORAL_PATCHES,
  MAP_HEIGHT,
  MAP_WIDTH,
  cellCenter,
  coralPatchSpans,
  islandRadiusAt,
  islandSpans,
  northSlopeCells,
  northSlopeLimitAt,
} from './atollLagoonTerrain'

/**
 * 热带环礁乐园的世界场景 —— **批次 A（灰盒）+ B（海面海岸样板）**。
 *
 * 全部几何都从 `atollLagoonTerrain.ts` 推导，不另写一份轮廓：M12 §2.1 要求"逻辑
 * 地形与视觉海岸线同源，禁止只改模型、不改网格"。岛体、沙滩环由同一份
 * `islandSpans()` 逐层外扩得到；浪花环与水色带走同一个 `islandRadiusAt()`。
 *
 * 见 docs/planning/milestones/M12-环岛礁湖乐园场景规划.md §4、§8。
 */

const COLORS = {
  deep: 0x11557f,
  lagoon: 0x197d99,
  shoal: 0x5fd8c6,
  shallow: 0x9eeed4,
  foam: 0xf7fff7,
  sand: 0xf2e2b8,
  wetSand: 0xdcc79a,
  grass: 0x7fc98a,
  slope: 0x6ba874,
  rock: 0x8b8578,
  reef: 0x6f7d78,
  reefShelf: 0x70765d,
  reefSand: 0x9fdcca,
  trench: 0x125d78,
  frond: 0x4f9e63,
  trunk: 0x8a6a45,
  coral: [0xd96ba0, 0xe89a4f, 0xc06fd9, 0x59c9c2],
  timber: 0xa9764a,
  deck: 0xc08f5c,
  hotelWall: 0xf7f1e2,
  hotelTrim: 0xe4d5b8,
  thatch: 0x9c6f3e,
  window: 0x2f4a55,
  poolWater: 0x53c8d6,
  lightBand: 0xd94f45,
  hull: 0xe8ded0,
  hullTrim: 0x2f6f8f,
  sail: 0xfdf8ee,
  buoy: 0xe8562f,
} as const

/** 平面着色是全项目的美术语言：低多边形棱面而不是平滑渐变。 */
function flat(color: number, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.92, ...extra })
}

type Span = { y: number; minX: number; maxX: number }

/**
 * 形态学膨胀/腐蚀逐行区间。`cells > 0` 向外扩，`< 0` 向内收。
 *
 * 用集合做而不是直接改 `minX/maxX`：向内收时行数会减少（细窄的行整行消失），
 * 只改端点会留下一排 1 格宽的残行——外岛的草帽层正是靠内收两格才不至于盖满整座
 * 礁盘，残行会让它读成"戴了顶歪帽子"。
 */
function morphSpans(spans: readonly Span[], cells: number): Span[] {
  if (cells === 0) return spans.map((span) => ({ ...span }))
  const source = new Set<string>()
  for (const span of spans) {
    for (let x = span.minX; x <= span.maxX; x += 1) source.add(`${x}:${span.y}`)
  }
  const radius = Math.abs(cells)
  const result = new Set<string>()
  const consider = (x: number, y: number) => {
    if (cells > 0) {
      // 膨胀：只要方形邻域里有一个源格子就算进来
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (source.has(`${x + dx}:${y + dy}`)) return true
        }
      }
      return false
    }
    // 腐蚀：方形邻域必须全是源格子
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (!source.has(`${x + dx}:${y + dy}`)) return false
      }
    }
    return true
  }
  const minY = Math.min(...spans.map((span) => span.y)) - radius
  const maxY = Math.max(...spans.map((span) => span.y)) + radius
  const minX = Math.min(...spans.map((span) => span.minX)) - radius
  const maxX = Math.max(...spans.map((span) => span.maxX)) + radius
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (consider(x, y)) result.add(`${x}:${y}`)
    }
  }
  const byRow = new Map<number, Span>()
  for (const key of result) {
    const [xs, ys] = key.split(':')
    const x = Number(xs)
    const y = Number(ys)
    if (y < 0 || y >= MAP_HEIGHT || x < 0 || x >= MAP_WIDTH) continue
    const existing = byRow.get(y)
    if (!existing) byRow.set(y, { y, minX: x, maxX: x })
    else {
      existing.minX = Math.min(existing.minX, x)
      existing.maxX = Math.max(existing.maxX, x)
    }
  }
  return [...byRow.values()].sort((a, b) => a.y - b.y)
}

/**
 * 把逐行区间铺成一层平板。
 *
 * 每行一个 `BoxGeometry` 再合并到一个 `THREE.Group`——网格强制的两单位台阶会被
 * 外层的沙滩环和浪花环盖住，这是新西兰海岸线用过的同一套办法。
 *
 * `origin` 给外岛用：外岛是可拖动的地标，几何必须建在**局部坐标**里，否则拖了
 * 模型等于把它平移两次。
 */
/**
 * 岛草板顶面高出场景底面的量。见 `createAtollLagoonWorld()` 里 `sceneBaseY` 的注释——
 * 这个数存在的唯一理由是让沙滩环比草地矮一档，读得出"草地—沙滩"两级台阶。
 */
const ISLAND_LIFT = 0.08

/**
 * 从格子行区间恢复连续岸缘，柔化轮廓后生成平顶与倾斜侧面。
 *
 * 返回的 `Group` 里只有**一个 `InstancedMesh`**。保留 `Group` 这层壳是因为调用方
 * （尤其是外岛）会把它挂进可拖动的地标子树，壳让那层结构保持稳定。
 */
function createPlate(
  spans: readonly Span[],
  y: number,
  thickness: number,
  material: THREE.Material,
  origin: { x: number; z: number } = { x: 0, z: 0 },
): THREE.Group {
  const group = new THREE.Group()
  if (spans.length === 0) return group
  // Recover a continuous silhouette from the same occupied rows. An outward
  // envelope keeps every playable cell covered while rounding the stair corners.
  const segments = origin.x === 0 && origin.z === 0 ? 192 : 64
  const radii: number[] = []
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2
    const dx = Math.cos(angle)
    const dz = Math.sin(angle)
    let radius = 0
    for (const span of spans) {
      const start = cellCenter(span.minX, span.y)
      const end = cellCenter(span.maxX, span.y)
      const bounds = [
        [start.x - CELL_SIZE / 2 - origin.x, end.x + CELL_SIZE / 2 - origin.x, dx],
        [start.z - CELL_SIZE / 2 - origin.z, start.z + CELL_SIZE / 2 - origin.z, dz],
      ]
      let near = 0
      let far = Infinity
      for (const [lo, hi, direction] of bounds) {
        if (Math.abs(direction!) < 1e-8) {
          if (lo! > 0 || hi! < 0) far = -1
        } else {
          near = Math.max(near, Math.min(lo! / direction!, hi! / direction!))
          far = Math.min(far, Math.max(lo! / direction!, hi! / direction!))
        }
      }
      if (far >= near) radius = Math.max(radius, far)
    }
    radii.push(radius)
  }
  // A ray can miss an exact grid corner between angular samples. Include all
  // boundary corners in both neighbouring bins before smoothing outward.
  for (const span of spans) {
    for (const x of [span.minX, span.maxX]) {
      const center = cellCenter(x, span.y)
      for (const dx of [-CELL_SIZE / 2, CELL_SIZE / 2]) {
        for (const dz of [-CELL_SIZE / 2, CELL_SIZE / 2]) {
          const px = center.x + dx - origin.x
          const pz = center.z + dz - origin.z
          const angle = (Math.atan2(pz, px) + Math.PI * 2) % (Math.PI * 2)
          const bin = Math.floor((angle / (Math.PI * 2)) * segments)
          for (const index of [bin, (bin + 1) % segments])
            radii[index] = Math.max(radii[index]!, Math.hypot(px, pz))
        }
      }
    }
  }
  const positions = [0, 0.5, 0]
  const indices: number[] = []
  const envelope = radii.map((_, i) => {
    let radius = 0
    for (let j = -4; j <= 4; j += 1)
      radius = Math.max(radius, radii[(i + j + segments) % segments]!)
    return radius
  })
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2
    let radius = 0
    for (let j = -2; j <= 2; j += 1) radius += envelope[(i + j + segments) % segments]! / 5
    radius += 0.22
    // A modest sandy pocket beside the entrance, entirely outside the grass.
    if (
      material instanceof THREE.MeshStandardMaterial &&
      material.color.getHex() === COLORS.sand &&
      origin.x === 0 &&
      origin.z === 0
    )
      radius += 2.4 * Math.exp(-((angleDistance(angle, 0.95) / 0.3) ** 2))
    positions.push(Math.cos(angle) * radius, 0.5, Math.sin(angle) * radius)
    positions.push(Math.cos(angle) * (radius + 0.45), -0.5, Math.sin(angle) * (radius + 0.45))
  }
  for (let i = 0; i < segments; i += 1) {
    const a = 1 + i * 2
    const b = 1 + ((i + 1) % segments) * 2
    indices.push(0, b, a, a, b, a + 1, b, b + 1, a + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.InstancedMesh(geometry, material, 1)
  mesh.setMatrixAt(
    0,
    new THREE.Matrix4().compose(
      new THREE.Vector3(0, y - thickness / 2, 0),
      new THREE.Quaternion(),
      new THREE.Vector3(1, thickness, 1),
    ),
  )
  mesh.instanceMatrix.needsUpdate = true
  mesh.receiveShadow = true
  group.add(mesh)
  return group
}

/**
 * 贴着**真实岸线**的环带（浪花、湿沙）。
 *
 * 半径逐角度取自 `islandRadiusAt()`，不是一个平均半径的正圆——第一版浪花用
 * `RingGeometry` + 平均半径，海岸线的 ±3.4 格扰动让它在凸出岸段被岛体埋掉，
 * 只剩西侧一段弧（M12 §8 B 记录）。
 */
function createCoastAnnulus(
  innerCells: number,
  outerCells: number,
  y: number,
  material: THREE.Material,
  segments = 192,
): THREE.Mesh {
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  for (let i = 0; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2
    const coast = islandRadiusAt(angle)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    for (const offset of [innerCells, outerCells]) {
      const radius = (coast + offset) * CELL_SIZE
      positions.push(cos * radius, 0, sin * radius)
      normals.push(0, 1, 0)
    }
  }
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setIndex(indices)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = y
  return mesh
}

/** Short broken shorelets at the entrance-side sandy pocket. */
function createEntranceSurf(waterLevel: number): THREE.Mesh {
  const positions: number[] = []
  for (let band = 0; band < 2; band += 1) {
    for (let i = 0; i < 32; i += 1) {
      if (i % 11 === 0 || i % 11 === 1) continue
      const angles = [0.65 + i * 0.018, 0.65 + (i + 1) * 0.018]
      const corners: number[][] = []
      for (const angle of angles) {
        const bulge = 2.4 * Math.exp(-((angleDistance(angle, 0.95) / 0.3) ** 2))
        const radius = (islandRadiusAt(angle) + 2.1) * CELL_SIZE + bulge + band * 0.9
        for (const width of [0, 0.15 + Math.sin(i * 0.4) * 0.04])
          corners.push([
            Math.cos(angle) * (radius + width),
            waterLevel + 0.55,
            Math.sin(angle) * (radius + width),
          ])
      }
      for (const index of [0, 2, 1, 1, 2, 3]) positions.push(...corners[index]!)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(
    geometry,
    flat(COLORS.foam, {
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  mesh.name = 'Entrance beach shorelets'
  return mesh
}

/**
 * 浮潜湾热带鱼群的群游中心（世界坐标）。
 *
 * 对齐观景木栈道的尽头平台：栈道是拿来看鱼的，鱼就得在栈道下面。改栈道段数
 * （`BOARDWALK_SEGMENTS`）时这个点要跟着走——两者不对齐，栈道就成了通往空水面的路。
 */
const FISH_SCHOOL_CENTRE = { x: -77.7, z: 22.7 } as const

/**
 * 浮潜湾的**平静水面**：这一片抹掉波浪起伏。
 *
 * 不是美术偏好，是让鱼群成立的前提。鱼贴着水面画（见 `reefFishModel.ts` 里 `base`
 * 为正的说明），而礁湖的浪峰能顶到水面之上 0.8——有浪的地方，鱼会被浪峰一半时间埋掉、
 * 一半时间露出来，读成一群在水里闪烁的碎片。
 *
 * 顺带也对得上两处设计意图：§10 风险表「建设区附近水面保持平静」，以及"背风的浅湾
 * 才看得清水下"这个真实经验——一片镜面平的浅湾本身就是"这里能浮潜"的视觉说明。
 */
const CALM_POCKET = { centre: FISH_SCHOOL_CENTRE, innerRadius: 15, outerRadius: 30 } as const

/**
 * 波形：三层不同频率/方向的正弦叠加（Gerstner 波的简化版）。
 *
 * 两个数要一起调，单调一个都会翻车：
 *
 * - **波陡** `Σ(振幅 × 频率)` 决定看不看得见。第一版是 0.34 × 0.055 ≈ 1°，平面着色
 *   需要面与面的法线有夹角才出棱，1° 在任何光照下都是一片纯色。但陡过头也不行：
 *   13° 的时候背光的面暗成深蓝，整片海读成一地波点。现在约 7°，只负责给海面
 *   一点浮动感；白沫只留给连续海岸浪线，避免逐面白色三角块掩盖礁床。
 * - **波长** `2π / 频率` 决定读成什么。频率 0.055 的波长是 114 世界单位，比主岛直径
 *   （约 116）还长——整个礁湖只放得下一个波峰，读成一块块深浅不一的"水坑"而不是浪。
 *   现在波长 12–22，礁湖宽度里能排下三四道浪脊。
 */
const WAVES = [
  { fx: 0.317, fz: 0.104, speed: 0.95, amplitude: 0.27 },
  { fx: -0.071, fz: 0.263, speed: -0.76, amplitude: 0.19 },
  { fx: 0.211, fz: -0.178, speed: 1.42, amplitude: 0.13 },
  // 一道长周期涌浪：只有三层同尺度的波时，它们的拍频会织出一张**规则的网**，读成
  // 一地深蓝色的鳞片/波点（实测现象）。加一层波长约 75 世界单位的涌浪把网打散。
  { fx: 0.061, fz: 0.048, speed: 0.31, amplitude: 0.22 },
] as const
/** 波形理论峰值，用来把全部顶点位移抬到静水面以上。 */
const WAVE_PEAK = WAVES.reduce((sum, wave) => sum + wave.amplitude, 0)

function waveHeight(x: number, z: number, elapsed: number): number {
  let height = 0
  for (const wave of WAVES) {
    height += Math.sin(x * wave.fx + z * wave.fz + elapsed * wave.speed) * wave.amplitude
  }
  return height
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * 环礁的水下视觉数据。它只驱动单张不透明海面的海床纹理和少量露水礁脊；不参与格子
 * 分类，因此不会改变可建设地、船路或外岛的编辑器位置。
 *
 * 每段刻意有不同的宽度、完整度与半径。空出来的方位就是航道：俯视时先读到的是
 * 破碎浅礁围住的开阔潟湖，而不是一条均匀的青色光圈。
 */
interface ReefShelfSegment {
  angle: number
  halfWidth: number
  innerCells: number
  outerCells: number
  seed: number
}

const REEF_SHELVES: readonly ReefShelfSegment[] = [
  { angle: -1.72, halfWidth: 0.58, innerCells: 42.5, outerCells: 55.5, seed: 1.2 },
  { angle: -0.18, halfWidth: 0.51, innerCells: 44, outerCells: 56.5, seed: 3.7 },
  { angle: 1.27, halfWidth: 0.43, innerCells: 43.5, outerCells: 53.5, seed: 6.1 },
  { angle: 2.58, halfWidth: 0.62, innerCells: 40.5, outerCells: 54.5, seed: 8.4 },
] as const

function angleDistance(a: number, b: number): number {
  let delta = Math.abs(a - b)
  if (delta > Math.PI) delta = Math.PI * 2 - delta
  return delta
}

/** Deterministic, smoothly interpolated seabed noise, evaluated only at creation. */
function reefNoise(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const u = smoothstep(0, 1, x - ix)
  const v = smoothstep(0, 1, z - iz)
  const hash = (a: number, b: number) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return n - Math.floor(n)
  }
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(ix, iz), hash(ix + 1, iz), u),
    THREE.MathUtils.lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), u),
    v,
  )
}

/** 0–1 的礁台覆盖度；孔洞与破碎边缘在这里一次预计算，不进每帧 update。 */
function reefShelfAt(x: number, z: number): { shelf: number; sandHole: number; trench: number } {
  const angle = Math.atan2(z, x)
  const radius = Math.hypot(x, z) / CELL_SIZE
  let shelf = 0
  let sandHole = 0
  let trench = 0
  for (const segment of REEF_SHELVES) {
    const lateral = angleDistance(angle, segment.angle) / segment.halfWidth
    if (lateral >= 1) continue
    // 边线缓慢起伏，避免四段都变成完美的扇形带。
    const wobble =
      (reefNoise(x * 0.075 + segment.seed, z * 0.075) - 0.5) * 7 +
      (reefNoise(x * 0.28, z * 0.28 + segment.seed) - 0.5) * 1.8
    const inner = segment.innerCells + wobble
    const outer = segment.outerCells + wobble * 0.8 - lateral ** 3 * 3
    const radial = Math.min(
      smoothstep(inner - 0.35, inner + 0.75, radius),
      1 - smoothstep(outer - 0.95, outer + 0.25, radius),
    )
    const coverage = radial * smoothstep(1, 0.68, lateral)
    shelf = Math.max(shelf, coverage)
    // 浅沙孔洞只落在礁台内部；低频项使它们是成片空洞，不是椒盐噪声。
    const warp = reefNoise(x * 0.09, z * 0.09) * 5
    const hole =
      reefNoise(x * 0.19 + warp, z * 0.19 - warp) * 0.55 +
      reefNoise(x * 0.64 + 7, z * 0.64) * 0.3 +
      reefNoise(x * 1.7, z * 1.7) * 0.15
    sandHole = Math.max(sandHole, coverage * smoothstep(0.36, 0.61, hole))
    // 礁台内侧的暗色深槽把浅礁和中央水体分开。
    trench = Math.max(
      trench,
      (1 - lateral) *
        smoothstep(inner - 4.4, inner - 1.2, radius) *
        (1 - smoothstep(inner - 0.35, inner + 0.8, radius)),
    )
  }
  return { shelf, sandHole, trench }
}

/**
 * 只让最外缘几段礁脊略微露出水面。合成一张几何体，保持一个 draw call；它们位于
 * 43 格之外，现有帆船最外航线是 41 格，视觉上也不会堵住航道。
 */
function createReefOutcrops(waterLevel: number): THREE.InstancedMesh {
  const outcrops: { x: number; z: number; scale: number; rotation: number }[] = []
  for (const shelf of REEF_SHELVES) {
    for (const fraction of [0.18, 0.48, 0.82]) {
      // 每段跳开一块，不能重新长成一条灰色堤坝。
      if ((shelf.seed + fraction * 10) % 2 > 1.45) continue
      const angle = shelf.angle + (fraction - 0.5) * shelf.halfWidth * 1.45
      const radius =
        (shelf.outerCells - 2.4 + Math.sin(fraction * 16 + shelf.seed) * 1.1) * CELL_SIZE
      outcrops.push({
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
        scale: 1.2 + fraction * 0.8,
        rotation: angle + shelf.seed,
      })
    }
  }
  const mesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    flat(COLORS.reef, { roughness: 1 }),
    outcrops.length,
  )
  const matrix = new THREE.Matrix4()
  for (const [index, outcrop] of outcrops.entries()) {
    matrix.compose(
      new THREE.Vector3(outcrop.x, waterLevel + 0.025, outcrop.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.16, outcrop.rotation, -0.09)),
      new THREE.Vector3(outcrop.scale * 2.5, 0.24, outcrop.scale * 1.45),
    )
    mesh.setMatrixAt(index, matrix)
  }
  mesh.instanceMatrix.needsUpdate = true
  mesh.name = 'Broken outer reef outcrops'
  mesh.receiveShadow = true
  return mesh
}

/**
 * 海床图案是静态 DataTexture，而不是低分辨率水面顶点色。1024² 像素让礁台的外轮廓、
 * 暗色礁斑和浅沙孔洞在常用俯视缩放下仍有清晰的形状；生成只发生在世界创建时。
 */
function createReefWaterTexture(halfExtent: number): THREE.DataTexture {
  const size = 1024
  const data = new Uint8Array(size * size * 4)
  const scratch = new THREE.Color()
  const shallow = new THREE.Color(COLORS.shallow)
  const shoal = new THREE.Color(COLORS.shoal)
  const lagoon = new THREE.Color(COLORS.lagoon)
  const deep = new THREE.Color(COLORS.deep)
  const reefShelf = new THREE.Color(COLORS.reefShelf)
  const reefSand = new THREE.Color(COLORS.reefSand)
  const trench = new THREE.Color(COLORS.trench)
  const lagoonEdge = ATOLL.lagoonRadius * CELL_SIZE
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const x = ((column + 0.5) / size - 0.5) * halfExtent * 2
      // PlaneGeometry 绕 X 旋转后，UV 的 v 与世界 z 方向相反。
      const z = (0.5 - (row + 0.5) / size) * halfExtent * 2
      const radius = Math.hypot(x, z)
      const coast = islandRadiusAt(Math.atan2(z, x)) * CELL_SIZE
      const depth = radius - coast
      if (depth < 6) scratch.copy(shallow).lerp(shoal, smoothstep(0, 6, depth))
      else scratch.copy(shoal).lerp(lagoon, smoothstep(6, 22, depth))
      const reef = reefShelfAt(x, z)
      scratch.lerp(trench, reef.trench * 0.82)
      const grain = reefNoise(x * 0.85, z * 0.85)
      scratch.lerp(reefShelf, reef.shelf * (0.55 + grain * 0.4))
      scratch.lerp(reefSand, reef.sandHole * 0.95)
      // 外海只接管开口，不能把外缘礁台重新染回深蓝。
      scratch.lerp(deep, smoothstep(lagoonEdge + 2, lagoonEdge + 16, radius) * (1 - reef.shelf))
      const pixel = (row * size + column) * 4
      const display = scratch.convertLinearToSRGB()
      data[pixel] = Math.round(display.r * 255)
      data[pixel + 1] = Math.round(display.g * 255)
      data[pixel + 2] = Math.round(display.b * 255)
      data[pixel + 3] = 255
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  // Mipmaps keep the fine reef grain stable at distant camera scales.
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}

/** Single opaque animated surface with a precomputed seabed texture.
 * Reef colours stay in world UVs; flat-shaded geometry supplies subtle wave light.
 * Keeping one top surface avoids transparent layer sorting and visible box walls.
 */
function createLagoonSurface(waterLevel: number) {
  // 半幅只要盖住环礁（外海格半径 49 × 2 = 98 世界单位）再留一圈过渡就够——镜头拉到
  // 最远时画面外围由那张静态外海底板顶上，细分应该花在看得清波浪的地方。
  // 礁台外缘延伸到约 113 世界单位，水面必须盖到 120 之外才能留出外海过渡。
  const halfExtent = 128
  // 3.5 世界单位一格：波长 12–22 里排得下 3.5–6 个面，切得出棱面又不至于产生摩尔纹。
  // 再细一档（88 段）顶点数会翻到 4.6 万，每帧三次 sin 的循环就超出 §7.3 的预算了。
  const segments = 62
  // Separate face normals retain the established low-poly water lighting.
  const geometry = new THREE.PlaneGeometry(
    halfExtent * 2,
    halfExtent * 2,
    segments,
    segments,
  ).toNonIndexed()
  geometry.rotateX(-Math.PI / 2)
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  const count = position.count

  const baseX = new Float32Array(count)
  const baseZ = new Float32Array(count)
  /** 波幅缩放：岸边与平面外沿都收到 0，免得波峰穿出沙滩或在拼接处露出台阶。 */
  const waveMask = new Float32Array(count)
  const lagoonEdge = ATOLL.lagoonRadius * CELL_SIZE

  for (let i = 0; i < count; i += 1) {
    const x = position.getX(i)
    const z = position.getZ(i)
    baseX[i] = x
    baseZ[i] = z

    const radius = Math.hypot(x, z)
    const coast = islandRadiusAt(Math.atan2(z, x)) * CELL_SIZE
    // depth = 离岸线多远（世界单位）。负数表示落在岛体底下，看不见。
    const depth = radius - coast
    // 礁湖到深海的界：按**绝对半径**判，不按离岸距离。离岸距离会把岸线的 ±6.8 世界
    // 单位扰动一路放大出去，色带于是从环礁向外长成一圈触手（第一版的实测现象）。
    const offshore = smoothstep(lagoonEdge - 8, lagoonEdge + 8, radius)

    const edgeFade = smoothstep(halfExtent, halfExtent - 18, Math.max(Math.abs(x), Math.abs(z)))
    // 外海的浪压到四成：满振幅时整片深蓝被棱面明暗切成一块块"水坑"，正是 §10 风险表
    // 头一条"海面过亮或过花"。礁湖里要看得见浪，外海只要看得见是海。
    const calm = smoothstep(
      CALM_POCKET.innerRadius,
      CALM_POCKET.outerRadius,
      Math.hypot(x - CALM_POCKET.centre.x, z - CALM_POCKET.centre.z),
    )
    waveMask[i] = smoothstep(1, 12, depth) * edgeFade * (1 - offshore * 0.62) * calm
  }

  const seaBed = createReefWaterTexture(halfExtent)

  const mesh = new THREE.Mesh(
    geometry,
    // 不透明是刻意的：这张面是海的**底色**，下面没有需要透出来的东西，而
    // `transparent: true` 会把它扔进按中心排序的透明队列，正是排序抖动的来源。
    flat(0xffffff, { map: seaBed, roughness: 0.72, metalness: 0 }),
  )
  mesh.position.y = waterLevel
  // 海面不接阴影：影子落在水上会把"水是透的"这个读感抵掉，低多边形水面也不需要。
  mesh.receiveShadow = false

  return {
    mesh,
    update(elapsed: number) {
      for (let i = 0; i < count; i += 1) {
        // ⚠ 位移**只向上**：`(raw + WAVE_PEAK) / 2` 把波形从 [-P, P] 抬进 [0, P]。
        //
        // 直接用 raw 时波谷会沉到 `waterLevel - 0.51`，而外海底板在 `waterLevel - 0.08`
        // ——底板于是从每一个够深的波谷里**顶出来**，在礁湖上画出一片硬边深蓝色斑块。
        // 那些斑块看着像光影，其实是另一张面：把太阳仰角调到 89° 它们纹丝不动，
        // 因为它们根本不是明暗。排查时先怀疑过顶点色带和自阴影，都不是。
        const raw = waveHeight(baseX[i]!, baseZ[i]!, elapsed)
        position.setY(i, (raw + WAVE_PEAK) * 0.5 * waveMask[i]!)
      }
      position.needsUpdate = true
      geometry.computeVertexNormals()
    },
    dispose() {
      seaBed.dispose()
    },
  }
}

/**
 * 外海底板：一张**静态**大平面，只负责在镜头拉到最远时填满画面。
 *
 * 它不动、不透明、只有两个三角面，所以不参与排序也不参与每帧更新；礁湖面的波幅
 * 在外沿已经收到 0，两者在 124 世界单位处齐平，接缝落在雾里。
 */
function createOuterOcean(waterLevel: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(MAP_WIDTH * CELL_SIZE * 6, MAP_HEIGHT * CELL_SIZE * 6)
  geometry.rotateX(-Math.PI / 2)
  // 粗糙度/金属度必须和礁湖面**逐字一致**：只要有一项不同，两张面的高光就不同，
  // 动画面的边界会在画面上显出一个 45° 的大菱形轮廓（实测现象）。
  const mesh = new THREE.Mesh(geometry, flat(COLORS.deep, { roughness: 0.72, metalness: 0 }))
  mesh.position.y = waterLevel - 0.08
  return mesh
}

/**
 * 椰子树/棕榈。比例照悉尼 `SydneyPlantKind` 的 `'palm'`：主干 6.1 世界单位、
 * 锥形叶片压扁成叶冠（M12 §4.2 记的"棕榈不用从零做"）。这里没有直接 import
 * 悉尼的几何体，因为 `sharedVegetationGeometries` 是悉尼世界文件的模块私有常量。
 */
/** 一棵棕榈的摆放。`scale` 同时决定树高与叶展，与旧 `createPalm(scale)` 口径一致。 */
interface PalmPlacement {
  x: number
  y: number
  z: number
  scale: number
  rotationY: number
}

/**
 * 一簇棕榈 —— **两个 `InstancedMesh`（树干一批、叶片一批），不是每棵 7 个 Mesh**。
 *
 * 前身 `createPalm()` 每棵树造 1 根干 + 6 片叶共 7 个独立 Mesh。外岛与酒店一共 18 棵，
 * 单这一项就是 126 次 draw call，占环礁全场的四分之一强。几何与材质本来就已经是共享的，
 * 逐棵之间只差一个变换矩阵——这正是实例化要买的东西。
 *
 * ⚠ **按簇实例化，不跨簇合并。** 三座外岛各是一个可在场景编辑器里拖动的地标，酒店也是；
 * 把它们的棕榈并进一个全场批次，拖动地标时树会留在原地（地标抽取的完整性问题）。所以
 * 每个簇自己一批：外岛 3 簇 + 酒店 1 簇 = 8 个 `InstancedMesh`，仍然比 126 个 Mesh 便宜。
 *
 * 单位高度弯曲树干与沿 +X 延伸的拱垂叶片，按每棵树的位置、朝向和尺度实例化。
 * 叶片长短不一，保留稀疏的低多边形树冠，不把每片小叶拆成独立模型。
 */
function createPalmCluster(
  placements: readonly PalmPlacement[],
  materials: { trunk: THREE.Material; frond: THREE.Material },
): THREE.Group {
  const group = new THREE.Group()
  if (placements.length === 0) return group

  const trunks = new THREE.InstancedMesh(
    createPalmTrunkGeometry(),
    materials.trunk,
    placements.length,
  )
  const fronds = new THREE.InstancedMesh(
    createPalmFrondGeometry(),
    materials.frond,
    placements.length * 6,
  )

  const palm = new THREE.Matrix4()
  const local = new THREE.Matrix4()
  const world = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const scaleVector = new THREE.Vector3()
  let frondIndex = 0

  for (const [index, placement] of placements.entries()) {
    const height = 6.1 * placement.scale
    palm.compose(
      position.set(placement.x, placement.y, placement.z),
      quaternion.setFromEuler(euler.set(0, placement.rotationY, 0)),
      scaleVector.set(1, 1, 1),
    )

    // 主干微微弯：直挺挺的圆柱在俯视镜头下读成电线杆
    local.compose(
      position.set(0, height / 2, 0),
      quaternion.setFromEuler(euler.set(0, 0, 0.09)),
      scaleVector.set(1, height, 1),
    )
    trunks.setMatrixAt(index, world.multiplyMatrices(palm, local))

    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2 + 0.4
      local.compose(
        position.set((-Math.sin(0.09) * height) / 2 + 0.1, height - 0.15, 0),
        quaternion.setFromEuler(euler.set(0, -angle, ((i % 3) - 1) * 0.06)),
        scaleVector.set(
          (3.2 + 0.45 * Math.sin(i * 2.7)) * placement.scale,
          2.4 * placement.scale,
          2.6 * placement.scale,
        ),
      )
      fronds.setMatrixAt(frondIndex, world.multiplyMatrices(palm, local))
      frondIndex += 1
    }
  }

  for (const mesh of [trunks, fronds]) {
    mesh.instanceMatrix.needsUpdate = true
    mesh.castShadow = true
    group.add(mesh)
  }
  return group
}

/** 确定性伪随机——外岛上的树石布点不能靠 `Math.random()`，否则每次刷新都换位置。 */
function hashUnit(a: number, b: number): number {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return n - Math.floor(n)
}

/**
 * 一座**外岛** —— 从灰礁盘改成了和主岛同色的绿岛，并且是**可在场景编辑器里拖动的
 * 地标**。
 *
 * 造型上分四层，从下往上：湿礁岩裙 → 沙滩鳍 → 草帽 → 草丘。第一版只有"礁岩 + 沙帽"
 * 两层且顶面是平的，在俯视镜头下读成一块摊在水里的水泥板；分层 + 逐层内收之后
 * 才有"小岛"的体积。
 *
 * 几何建在**局部坐标**（原点 = 地标摆放点），所以拖动地标时整座岛跟着走。
 * ⚠ 拖动只移动模型；`protected` 格由 `atollLagoonTerrain.ts` 从这份地标数据反推，
 * 要等**保存 + 刷新**才跟上。
 */
function createIslet(
  definition: Readonly<WorldDefinition>,
  patch: (typeof CORAL_PATCHES)[number],
  spans: readonly Span[],
  waterLevel: number,
  materials: {
    reef: THREE.Material
    sand: THREE.Material
    grass: THREE.Material
    slope: THREE.Material
    trunk: THREE.Material
    frond: THREE.Material
    rock: THREE.Material
  },
): THREE.Group {
  const root = placeLandmark(new THREE.Group(), definition, patch.id)
  root.name = patch.name
  if (spans.length === 0) return root
  const origin = cellCenter(patch.x, patch.y)
  // 大岛露出水面更多，小岛只是刚刚破水——三座不等高才有主次（M12 §1 第五层次）。
  const scale = patch.radius >= 5.5 ? 1 : patch.radius >= 4.6 ? 0.78 : 0.62

  const reefTop = waterLevel + 0.3 * scale
  const sandTop = waterLevel + 1.05 * scale
  const grassTop = waterLevel + 1.9 * scale
  const moundTop = waterLevel + 2.7 * scale

  root.add(createPlate(morphSpans(spans, 1), reefTop, 1.9, materials.reef, origin))
  root.add(createPlate(spans, sandTop, 1.0, materials.sand, origin))
  const cap = morphSpans(spans, -1)
  if (cap.length > 0) root.add(createPlate(cap, grassTop, 1.1, materials.grass, origin))
  const mound = morphSpans(spans, -3)
  if (mound.length > 0) root.add(createPlate(mound, moundTop, 1.1, materials.slope, origin))

  // 棕榈与礁石撒在草帽上：布点从格子中心取，所以永远落在真的陆地上。
  const capCells: { x: number; z: number }[] = []
  for (const span of cap) {
    for (let x = span.minX; x <= span.maxX; x += 1) {
      const world = cellCenter(x, span.y)
      capCells.push({ x: world.x - origin.x, z: world.z - origin.z })
    }
  }
  const palmCount = Math.min(capCells.length, patch.radius >= 5.5 ? 7 : 4)
  const palms: PalmPlacement[] = []
  for (let i = 0; i < palmCount; i += 1) {
    const cell = capCells[Math.floor((i / palmCount) * capCells.length + i * 3) % capCells.length]!
    palms.push({
      x: cell.x,
      y: grassTop,
      z: cell.z,
      scale: 0.55 + hashUnit(cell.x, cell.z) * 0.35,
      rotationY: hashUnit(cell.z, cell.x) * Math.PI * 2,
    })
  }
  // 这一簇挂在外岛自己的子树里，跟着地标一起拖动（见 `createPalmCluster` 的 ⚠）
  root.add(createPalmCluster(palms, materials))

  // 岸边礁石：几块低多边形岩石打断草帽的规整边缘。三块一批，同样走实例化。
  const rockSpans = [spans[0]!, spans[spans.length - 1]!, spans[spans.length >> 1]!]
  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    materials.rock,
    rockSpans.length,
  )
  const dummy = new THREE.Object3D()
  for (const [index, span] of rockSpans.entries()) {
    const world = cellCenter(span.minX, span.y)
    dummy.position.set(world.x - origin.x, sandTop, world.z - origin.z)
    dummy.scale.set(1.3 * scale, 0.85 * scale, 1.1 * scale)
    dummy.rotation.set(0.3, hashUnit(span.y, span.minX) * 6.28, 0.2)
    dummy.updateMatrix()
    rocks.setMatrixAt(index, dummy.matrix)
  }
  rocks.instanceMatrix.needsUpdate = true
  rocks.castShadow = true
  root.add(rocks)
  return root
}

/** 珊瑚：外岛周围的保护浅海，四色低多边形簇，实例化。 */
function createCoral(waterLevel: number): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Coral Patches'
  const geometry = new THREE.ConeGeometry(0.6, 1.8, 5)
  for (const [index, color] of COLORS.coral.entries()) {
    const matrices: THREE.Matrix4[] = []
    for (const [patchIndex, patch] of CORAL_PATCHES.entries()) {
      // 每片礁盘的珊瑚簇数：给多了，礁盘边缘一圈彩色小锥读成插了一圈生日蜡烛
      const count = Math.round(patch.radius * 2.6)
      for (let i = 0; i < count; i += 1) {
        const seed = i * 7 + patchIndex * 31 + index * 101
        if (seed % COLORS.coral.length !== index) continue
        const angle = hashUnit(seed, patchIndex) * Math.PI * 2
        // 贴着礁盘边缘一圈窄带：撒到 1.55 倍半径时珊瑚落在空水面上，每一簇都是孤立的
        // 小彩点，读成撒在水里的碎纸屑而不是裙礁
        const distance = patch.radius * (0.92 + hashUnit(seed * 3, index) * 0.26)
        const world = cellCenter(
          patch.x + Math.cos(angle) * distance,
          patch.y + Math.sin(angle) * distance,
        )
        const scale = 0.8 + hashUnit(seed, index) * 0.55
        matrices.push(
          new THREE.Matrix4().compose(
            // 沉到水面之下一点：珊瑚是**水里**的东西，露在水面上就成了岸上的装饰
            new THREE.Vector3(world.x, waterLevel - 0.18 * scale, world.z),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle),
            new THREE.Vector3(scale, scale * 1.3, scale),
          ),
        )
      }
    }
    if (matrices.length === 0) continue
    const mesh = new THREE.InstancedMesh(geometry, flat(color, { roughness: 0.7 }), matrices.length)
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.instanceMatrix.needsUpdate = true
    group.add(mesh)
  }
  return group
}

/**
 * 主岛的**背景植被**：沙滩上的椰子树 + 北坡上的树林。
 *
 * 两个作用，一个美术一个玩法：
 *
 * - 北坡是逐格盒子堆的高度场，光秃着看就是一片 Minecraft 台阶。铺上树冠之后，
 *   台阶变成"林子里露出来的地形"，观众读的是树而不是格子——这比继续给坡地加细分
 *   便宜得多，也更符合 §7.3 的性能红线。
 * - 岸线上一排椰子树是 §10 风险表点名的五个信号之一（"必须同时出现深海、浅海、
 *   白沙、棕榈、礁石"）。没有棕榈，这片地图读成一座普通的绿岛。
 *
 * ⚠ 这里全是 `InstancedMesh` 的**背景植被**，不是玩家能摆的装饰。两者归属不同，
 * 不要混：可摆放装饰走 `DECORATION_MODEL_REGISTRY` + 主题 `*Decorations.ts`（M12 §4.2
 * 的表）。
 */
function createIslandVegetation(
  spans: readonly Span[],
  groundSurfaceY: number,
  waterLevel: number,
): { group: THREE.Group; seasonalMaterials: THREE.MeshStandardMaterial[] } {
  const group = new THREE.Group()
  group.name = 'Island Vegetation'

  /**
   * 只有岸线椰林进摆动组，北坡树林与礁石**刻意留在外面**。
   *
   * `WindSwayController` 让每个实例绕**它脚下 y=0 的那一点**倾斜。椰林种在平地上
   * （`groundSurfaceY` 0.42），差 0.42 单位无所谓；北坡树林却站在逐格高度场上，最高
   * 抬到好几个单位，绕 y=0 转就不是"弯腰"而是"整棵横着滑"——最大风力下横移接近一
   * 个世界单位。礁石则根本不该动。
   *
   * ⚠ 摆动组**不得嵌套**，组内也不得混进静态几何：控制器把标记组的每个直接子节点
   * 都变成摆动目标（`swayGroupNesting.test.ts` 守住嵌套那一半）。所以这里是一个只
   * 装椰子树干与叶片的子组，挂在 `group` 下面。
   */
  const swaying = new THREE.Group()
  swaying.name = 'Shore Palm Sway'
  swaying.userData.isSwayGroup = true
  group.add(swaying)

  const slope = northSlopeCells()
  const slopeKeys = new Set(slope.map((cell) => `${cell.x}:${cell.y}`))

  // 岸线格：每行的两个端点。**必须随机跳过一部分**——把每个候选格都种上，等距的一圈
  // 棕榈会读成一道围着岛的绿篱，而不是自然生长的椰林。跳过率用哈希，所以刷新后
  // 位置不变。
  const shore: { x: number; y: number; jitterX: number; jitterZ: number }[] = []
  for (const span of spans) {
    for (const x of [span.minX, span.maxX]) {
      if (slopeKeys.has(`${x}:${span.y}`)) continue
      if (hashUnit(x * 5, span.y * 3) > 0.46) continue
      shore.push({
        x,
        y: span.y,
        // 格内再抖半格：正好落在格心上的树会和网格同频，读成"种在格子里"
        jitterX: (hashUnit(x, span.y * 11) - 0.5) * CELL_SIZE * 0.9,
        jitterZ: (hashUnit(x * 13, span.y) - 0.5) * CELL_SIZE * 0.9,
      })
    }
  }

  const trunkGeometry = createPalmTrunkGeometry()
  const frondGeometry = createPalmFrondGeometry()
  const canopyGeometry = new THREE.IcosahedronGeometry(1, 0)

  // —— 岸线椰子树：主干 6.1 世界单位，比例照悉尼 `'palm'`
  const palmTrunks = new THREE.InstancedMesh(trunkGeometry, flat(COLORS.trunk), shore.length)
  const palmFronds = new THREE.InstancedMesh(
    frondGeometry,
    flat(COLORS.frond, { side: THREE.DoubleSide }),
    shore.length * 6,
  )
  const dummy = new THREE.Object3D()
  let frondIndex = 0
  for (const [index, cell] of shore.entries()) {
    const base = cellCenter(cell.x, cell.y)
    const world = { x: base.x + cell.jitterX, z: base.z + cell.jitterZ }
    const scale = 0.72 + hashUnit(cell.x, cell.y) * 0.42
    const height = 6.1 * scale
    dummy.position.set(world.x, groundSurfaceY + height / 2, world.z)
    dummy.rotation.set(0, hashUnit(cell.y, cell.x) * 6.28, 0.08)
    dummy.scale.set(1, height, 1)
    dummy.updateMatrix()
    palmTrunks.setMatrixAt(index, dummy.matrix)
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2 + hashUnit(cell.x, i)
      dummy.position.set(
        world.x - (Math.sin(0.08) * height) / 2 + 0.1,
        groundSurfaceY + height - 0.15,
        world.z,
      )
      dummy.rotation.set(0, -angle, ((i % 3) - 1) * 0.06)
      dummy.scale.set((3.2 + 0.4 * hashUnit(cell.x, i)) * scale, 2.4 * scale, 2.6 * scale)
      dummy.updateMatrix()
      palmFronds.setMatrixAt(frondIndex, dummy.matrix)
      frondIndex += 1
    }
  }
  palmFronds.count = frondIndex
  for (const mesh of [palmTrunks, palmFronds]) {
    mesh.instanceMatrix.needsUpdate = true
    mesh.castShadow = true
    swaying.add(mesh)
  }

  // —— 北坡树林：隔格一棵，树冠色按高度分两档，读出坡地的高低
  const wooded = slope.filter((cell) => hashUnit(cell.x * 2.7, cell.y * 3.1) < 0.42)
  const woodTrunks = new THREE.InstancedMesh(trunkGeometry, flat(COLORS.trunk), wooded.length)
  const canopies = new THREE.InstancedMesh(canopyGeometry, flat(0xffffff), wooded.length)
  const tint = new THREE.Color()
  const lowCanopy = new THREE.Color(0x67b874)
  const highCanopy = new THREE.Color(0x3f8a58)
  for (const [index, cell] of wooded.entries()) {
    const world = cellCenter(cell.x, cell.y)
    const top = groundSurfaceY + slopeLiftAt(cell.x, cell.y)
    const scale = 0.65 + hashUnit(cell.x * 3, cell.y * 5) * 0.85
    const height = 2.4 * scale
    world.x += (hashUnit(cell.x, cell.y * 7) - 0.5) * 0.9
    world.z += (hashUnit(cell.y, cell.x * 7) - 0.5) * 0.9
    dummy.position.set(world.x, top + height / 2, world.z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(0.9, height, 0.9)
    dummy.updateMatrix()
    woodTrunks.setMatrixAt(index, dummy.matrix)
    dummy.position.set(world.x, top + height + 1.15 * scale, world.z)
    dummy.rotation.set(0.2, hashUnit(cell.y, cell.x) * 6.28, 0.15)
    dummy.scale.setScalar(1.55 * scale)
    dummy.updateMatrix()
    canopies.setMatrixAt(index, dummy.matrix)
    canopies.setColorAt(index, tint.copy(lowCanopy).lerp(highCanopy, hashUnit(cell.x, cell.y)))
  }
  for (const mesh of [woodTrunks, canopies]) {
    mesh.instanceMatrix.needsUpdate = true
    mesh.castShadow = true
    group.add(mesh)
  }
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true

  // —— 近岸礁石：§10 风险表的第五个信号
  const rocks = shore.filter((_, index) => index % 5 === 2)
  const rockMesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    flat(COLORS.rock),
    rocks.length,
  )
  for (const [index, cell] of rocks.entries()) {
    const world = cellCenter(cell.x, cell.y)
    const away = Math.atan2(cell.y + 0.5 - ATOLL.center.y, cell.x + 0.5 - ATOLL.center.x)
    const scale = 0.8 + hashUnit(cell.y * 7, cell.x) * 0.9
    dummy.position.set(
      world.x + Math.cos(away) * 2.6,
      waterLevel + 0.35 * scale,
      world.z + Math.sin(away) * 2.6,
    )
    dummy.rotation.set(0.3, hashUnit(cell.x, cell.y) * 6.28, 0.24)
    dummy.scale.set(scale * 1.25, scale * 0.8, scale)
    dummy.updateMatrix()
    rockMesh.setMatrixAt(index, dummy.matrix)
  }
  rockMesh.instanceMatrix.needsUpdate = true
  rockMesh.castShadow = true
  group.add(rockMesh)

  // 季节染色只给"绿色的东西"：椰叶与坡林树冠。热带海岛的季节感本来就弱，主题的
  // `seasonTint` 四档差异很小（春 0xffffff → 冬 0xe4eef2），把沙滩和礁石也算进来
  // 只会让整座岛跟着变冷色，读成"岛被调了个滤镜"。
  const seasonalMaterials = [
    palmFronds.material as THREE.MeshStandardMaterial,
    canopies.material as THREE.MeshStandardMaterial,
  ]

  return { group, seasonalMaterials }
}

/**
 * 热带鱼群 —— §5.2「在浅海绕固定体积做群游」。
 *
 * **模型复用注册表里的 `reef-fish`**，只是换了个每帧驱动：
 * `AnimalPopulationRenderer` 用的是"栖息地内随机游走"，鱼群要的是"绕固定体积群游"。
 * builder 是纯数据，本来就允许被两套运行时消费——这正是注册表化想要的分离。
 *
 * 为什么鱼群不走 `animal-population` 扩展：`interactionAnchor` 必须是可建造格，
 * 而鱼在水上。完整理由见 `atollLagoonExtensions.ts` 的注释。
 *
 * ⚠ 这是本主题局部的"轻量群游组件"雏形（§7.2 第 3 条）。**等第二个主题真的需要**
 * 再抽到 `src/themes/shared/`——现在抽出去等于为一个用例设计通用接口。
 */
function createFishSchool(waterLevel: number, count: number) {
  const model = buildAnimalModel(getAnimalModelBuilder('reef-fish'))
  const hover = model.hover ?? { base: 0, amplitude: 0, speed: 1 }
  const meshes = model.parts.map((spec) => {
    const mesh = new THREE.InstancedMesh(spec.geometry, spec.material, count)
    mesh.castShadow = model.castShadow ?? true
    // 每帧重写实例矩阵，包围盒永远过期——关掉视锥剔除，否则整群会在镜头边缘闪现
    mesh.frustumCulled = false
    // 排在浪花环（renderOrder 2）之后：鱼要画在水面之上才看得见
    mesh.renderOrder = 3
    return {
      mesh,
      localPosition: new THREE.Vector3(...spec.position),
      localRotation: spec.rotation
        ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...spec.rotation))
        : new THREE.Quaternion(),
      localScale: new THREE.Vector3(...(spec.scale ?? [1, 1, 1])),
    }
  })
  const group = new THREE.Group()
  group.name = 'Reef Fish School'
  for (const { mesh } of meshes) group.add(mesh)

  /**
   * 每条鱼一条自己的**李萨如轨迹**，不是同心圆。
   *
   * 第一版是 `radius/phase/speed` 三件套 —— 每条鱼绕同一个圆心转圆，只有半径和相位
   * 不同。半径错开并不能掩盖"大家都在同向转"，整群读成**一圈一圈同步旋转的珠子**
   * （2026-09-03 管理员：「不是单条鱼在动，是整体一起在旋转」）。
   *
   * 现在每条鱼有：一个固定的"家"（按序号均分圆周，所以鱼群自然铺开成一片而不是排成
   * 环）、家附近两个独立频率的正弦漂移（频率比不是简单整数比，轨迹不闭合）、再加一层
   * 2.3 倍频小谐波让游速有快有慢。这和 `AnimalPopulationSystem.wanderPosition()` 是同
   * 一套思路，只是鱼在世界文件里自驱动（原因见函数头注释）。
   *
   * ⚠ **半径上界要留住**：`home + 振幅 × 1.3 × √2 ≤ SCHOOL_RADIUS`，鱼群必须整群落在
   * 平静湾（`CALM_POCKET.innerRadius` 15）里，否则会被礁湖的浪峰一半时间埋掉。
   * `createAtollLagoonWorld.test.ts` 有一条断言钉着"每条鱼都在水格上"。
   */
  const SCHOOL_RADIUS = 11
  const orbits = Array.from({ length: count }, (_, i) => ({
    homeAngle: (i / count) * Math.PI * 2 + hashUnit(i, 23) * 0.7,
    homeRadius: SCHOOL_RADIUS * (0.25 + hashUnit(i, 11) * 0.2),
    amplitude: SCHOOL_RADIUS * (0.16 + hashUnit(i, 37) * 0.12),
    frequencyX: 0.24 + hashUnit(i, 41) * 0.18,
    frequencyZ: 0.24 + hashUnit(i, 43) * 0.18,
    phaseX: hashUnit(i, 47) * Math.PI * 2,
    phaseZ: hashUnit(i, 53) * Math.PI * 2,
    // 逐条错开一点高度，让群体有厚度。**只能往上错**：往下错会沉到不透明的礁湖面
    // 底下被深度测试剔掉（`reefFishModel.ts` 里记了这条），第一版这里写的是
    // `- depth`，整群一半的鱼就这么消失了
    rise: hashUnit(i, 71) * 0.18,
    // 数量从 16 减到 7 之后，单条鱼得自己撑得住画面——这个主题的镜头是 viewHeight 200
    scale: 2.0 + hashUnit(i, 97) * 0.9,
  }))

  const position = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  const rootMatrix = new THREE.Matrix4()
  const partMatrix = new THREE.Matrix4()
  const resultMatrix = new THREE.Matrix4()

  return {
    group,
    dispose() {
      model.geometries.forEach((geometry) => geometry.dispose())
      model.materials.forEach((material) => material.dispose())
    },
    update(elapsed: number) {
      for (const [index, orbit] of orbits.entries()) {
        const drift = (frequency: number, phase: number, t: number) =>
          Math.sin(t * frequency + phase) + 0.3 * Math.sin(t * frequency * 2.3 + phase * 1.7)
        const at = (t: number) => ({
          x:
            FISH_SCHOOL_CENTRE.x +
            Math.cos(orbit.homeAngle) * orbit.homeRadius +
            drift(orbit.frequencyX, orbit.phaseX, t) * orbit.amplitude,
          z:
            FISH_SCHOOL_CENTRE.z +
            Math.sin(orbit.homeAngle) * orbit.homeRadius +
            drift(orbit.frequencyZ, orbit.phaseZ, t) * orbit.amplitude,
        })
        const here = at(elapsed)
        // 朝向由 0.35 秒后的位置反推，和 `AnimalPopulationRenderer` 一个办法——轨迹不再
        // 是圆，没有解析切线可取
        const ahead = at(elapsed + 0.35)
        position.set(
          here.x,
          waterLevel +
            hover.base +
            orbit.rise +
            Math.sin(elapsed * hover.speed + orbit.phaseZ) * hover.amplitude,
          here.z,
        )
        rotation.setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          Math.atan2(ahead.x - here.x, ahead.z - here.z),
        )
        scale.setScalar(orbit.scale)
        rootMatrix.compose(position, rotation, scale)
        for (const part of meshes) {
          partMatrix.compose(part.localPosition, part.localRotation, part.localScale)
          resultMatrix.multiplyMatrices(rootMatrix, partMatrix)
          part.mesh.setMatrixAt(index, resultMatrix)
        }
      }
      for (const { mesh } of meshes) mesh.instanceMatrix.needsUpdate = true
    },
  }
}

/** 一艘帆船的航线：礁湖里的一个圆，半径按格、圆心即岛心。 */
interface SailRoute {
  /** 航线半径（格）。要落在礁湖环里：岸线约 29 格、礁湖外缘 46 格。 */
  radiusCells: number
  /** 角速度（弧度/游戏秒）。负数是逆时针。 */
  speed: number
  phase: number
  scale: number
}

const SAIL_ROUTES: readonly SailRoute[] = [
  { radiusCells: 36, speed: 0.035, phase: 0.4, scale: 1 },
  { radiusCells: 41, speed: -0.026, phase: 2.6, scale: 0.82 },
  { radiusCells: 33.5, speed: 0.048, phase: 4.5, scale: 0.7 },
]

/**
 * 帆船 —— §5.2「小船/快艇：在礁湖固定航线缓慢移动、上下浮动」。
 *
 * 走**固定航线**而不是随机游走，是因为随机游走的船读成漂流的垃圾；沿着礁湖绕圈的
 * 帆船才读成"有人在这儿度假"。三艘半径/转向/速度各不相同，避免读成同步的转盘。
 *
 * 航线半径必须落在礁湖环内（岸线约 29 格、礁湖外缘 46 格），由
 * `createAtollLagoonWorld.test.ts` 钉住——推岛形参数时这几个数会跟着失效。
 */
function createSailboats(waterLevel: number) {
  const group = new THREE.Group()
  group.name = 'Lagoon Sailboats'
  const hull = flat(COLORS.hull)
  const sailMaterial = flat(COLORS.sail, { side: THREE.DoubleSide })
  const timber = flat(COLORS.timber)

  const boats = SAIL_ROUTES.map((route) => {
    const boat = new THREE.Group()
    // 船体：压扁的八面体，前后拉长——低多边形船身用不着更多面
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), hull)
    body.scale.set(0.85, 0.5, 2.5)
    body.position.y = 0.24
    body.castShadow = true
    boat.add(body)
    boat.add(box([1.5, 0.16, 3.4], COLORS.hullTrim, [0, 0.5, 0]))
    // 桅杆 + 主帆 + 前帆
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.4, 5), timber)
    mast.position.y = 2.6
    mast.castShadow = true
    boat.add(mast)
    const mainsail = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.6, 3), sailMaterial)
    mainsail.position.set(0, 2.5, -0.55)
    mainsail.rotation.y = Math.PI / 2
    mainsail.scale.z = 0.18
    mainsail.castShadow = true
    boat.add(mainsail)
    const jib = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.3, 3), sailMaterial)
    jib.position.set(0, 1.9, 1.05)
    jib.rotation.y = Math.PI / 2
    jib.scale.z = 0.18
    boat.add(jib)
    boat.scale.setScalar(route.scale)
    group.add(boat)
    return { boat, route }
  })

  return {
    group,
    update(elapsed: number) {
      for (const [index, { boat, route }] of boats.entries()) {
        const angle = route.phase + elapsed * route.speed
        const radius = route.radiusCells * CELL_SIZE
        boat.position.set(
          Math.cos(angle) * radius,
          // 随浪起伏，每艘相位错开
          waterLevel + 0.16 + Math.sin(elapsed * 0.85 + index * 2.1) * 0.22,
          Math.sin(angle) * radius,
        )
        // 船头朝航线切线；`speed` 为负时自动反向，不用另写一套
        boat.rotation.y = -angle + (route.speed > 0 ? Math.PI / 2 : -Math.PI / 2)
        // 侧倾：帆船在走的时候是斜着的，正立的船读成停着的模型
        boat.rotation.z = 0.1 + Math.sin(elapsed * 0.62 + index) * 0.055
      }
    },
  }
}

/** 浮标：礁湖里的水面锚点，夜间发微光（§5.2）。 */
function createBuoys(waterLevel: number) {
  const group = new THREE.Group()
  group.name = 'Lagoon Buoys'
  // 夜光用**常量 emissive**，不随日照调：`WorldRuntime.update()` 只拿到 elapsed，
  // 拿不到 daylight。礁湖灯塔的灯室用的是同一招——白天被日光压住，入夜自然显出来。
  const body = flat(COLORS.buoy, { emissive: 0xff7a45, emissiveIntensity: 0.55 })
  const band = flat(COLORS.foam)
  const placements = [
    { angleDegrees: 152, radiusCells: 37 },
    { angleDegrees: 196, radiusCells: 40 },
    { angleDegrees: 24, radiusCells: 38 },
    { angleDegrees: 74, radiusCells: 41.5 },
  ]
  const buoys = placements.map(({ angleDegrees, radiusCells }, index) => {
    const buoy = new THREE.Group()
    const float = new THREE.Mesh(new THREE.SphereGeometry(0.62, 7, 5), body)
    float.scale.y = 0.82
    buoy.add(float)
    buoy.add(box([1.05, 0.18, 1.05], COLORS.foam, [0, 0.24, 0]))
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.5, 5), band)
    pole.position.y = 1.05
    buoy.add(pole)
    const angle = (angleDegrees * Math.PI) / 180
    const radius = radiusCells * CELL_SIZE
    buoy.position.set(Math.cos(angle) * radius, waterLevel, Math.sin(angle) * radius)
    group.add(buoy)
    return { buoy, phase: index * 1.7 }
  })
  return {
    group,
    update(elapsed: number) {
      for (const { buoy, phase } of buoys) {
        buoy.position.y = waterLevel + 0.1 + Math.sin(elapsed * 1.15 + phase) * 0.26
        buoy.rotation.z = Math.sin(elapsed * 0.95 + phase) * 0.16
        buoy.rotation.x = Math.cos(elapsed * 0.8 + phase) * 0.13
      }
    },
  }
}

function box(
  size: readonly [number, number, number],
  color: number,
  at: readonly [number, number, number],
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), flat(color))
  mesh.position.set(...at)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/**
 * 四坡屋顶（庑殿顶）。
 *
 * 做法照巴黎的 `mansardRoof()`：四边棱柱 = 转 45° 的四边形圆柱，两个水平轴各自
 * 缩放就能拉成任意矩形。45° 转在**几何体**上而不是 mesh 上——three.js 先缩放后
 * 旋转，转 mesh 会把底面拉歪。
 */
function hipRoof(
  width: number,
  depth: number,
  height: number,
  color: number,
  taper = 0.34,
): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(taper, 1, height, 4)
  geometry.rotateY(Math.PI / 4)
  const roof = new THREE.Mesh(geometry, flat(color, { roughness: 0.95 }))
  roof.scale.set(width / Math.SQRT2, 1, depth / Math.SQRT2)
  roof.castShadow = true
  roof.receiveShadow = true
  return roof
}

/** 灰盒地标：形体和体量正确即可，精细建模在批次 C。 */
function createJetty(definition: Readonly<WorldDefinition>): THREE.Group {
  const root = placeLandmark(new THREE.Group(), definition, 'atoll-entrance-jetty')
  root.name = '海湾入口码头'
  root.add(box([14, 0.6, 5], COLORS.timber, [0, 0.3, 0]))
  for (const x of [-5, 5]) {
    root.add(box([1, 5, 1], COLORS.timber, [x, 2.5, 0]))
    root.add(box([1, 1, 5.6], COLORS.timber, [x, 5.2, 0]))
  }
  root.add(box([12, 1.1, 0.9], COLORS.foam, [0, 5.9, 0]))
  return root
}

function createLighthouse(definition: Readonly<WorldDefinition>): {
  root: THREE.Group
  beam: THREE.Group
} {
  const root = placeLandmark(new THREE.Group(), definition, 'atoll-reef-lighthouse')
  root.name = '礁湖灯塔'
  root.add(box([7, 1.6, 7], COLORS.rock, [0, 0.8, 0]))
  for (let i = 0; i < 5; i += 1) {
    const radius = 2.3 - i * 0.28
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(radius - 0.28, radius, 3, 10),
      flat(i % 2 === 0 ? COLORS.foam : COLORS.lightBand),
    )
    band.position.y = 2.4 + i * 3
    band.castShadow = true
    root.add(band)
  }
  const lantern = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.5, 2.2, 10),
    flat(0xfff0bf, { emissive: 0xffb347, emissiveIntensity: 1.3, roughness: 0.28 }),
  )
  lantern.position.y = 18.6
  root.add(lantern)
  const beam = new THREE.Group()
  beam.position.y = 18.6
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(3.4, 26, 4, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xffe6a8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  cone.rotation.z = Math.PI / 2
  cone.position.x = 13
  beam.add(cone)
  root.add(beam)
  return { root, beam }
}

/**
 * 海岛度假酒店。
 *
 * **第一版是三个同心方盒叠起来的，读成金字塔/婚礼蛋糕而不是酒店**——管理员的原话是
 * "有那种阶梯的感觉，但又不像酒店"。阶梯感正是同心收分造成的：那是庙塔的构成，
 * 不是旅馆的构成。
 *
 * 让一栈盒子读成酒店，靠的是三个信号，缺一个就不成立：
 *
 * 1. **坡屋顶**。平顶盒子读成仓库——巴黎的卢浮宫栽过同一个坑，注释就写在
 *    `mansardRoof()` 上面。这里三个体量各戴一顶四坡草顶。
 * 2. **重复的水平分层**：楼板/阳台挑檐每 2.4 世界单位一道。一栋没有分层的白盒子
 *    没有尺度，观众读不出它有几层，也就读不出它是给人住的。
 * 3. **成排的窗**。窗洞是唯一能说"这里面住着人"的细节，还顺带在黄昏点亮暖光
 *    （M12 §5.3 要求的"暖光窗"）。
 *
 * 层高定 2.4 而不是原来的 3.4–4：游客头顶只有 1.34 世界单位
 * （`src/rendering/visitors/visitorFigure.ts:14`），4 单位一层等于三个人叠起来，
 * 这是第一版看着像巨石的另一半原因。见《场景与设施尺度规范》。
 */
function createHotel(definition: Readonly<WorldDefinition>): THREE.Group {
  const root = placeLandmark(new THREE.Group(), definition, 'atoll-island-hotel')
  root.name = '海岛度假酒店'
  const STOREY = 2.4
  const wall = flat(COLORS.hotelWall)
  const trim = flat(COLORS.hotelTrim)
  const glass = flat(COLORS.window, { emissive: 0xffc46a, emissiveIntensity: 0.5, roughness: 0.4 })

  /** 一个楼段：墙体 + 每层的挑檐 + 一排窗 + 顶上的四坡草顶。 */
  const wing = (
    at: readonly [number, number],
    width: number,
    depth: number,
    storeys: number,
    roofHeight: number,
  ) => {
    const group = new THREE.Group()
    group.position.set(at[0], 0.45, at[1])
    const height = storeys * STOREY
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wall)
    body.position.y = height / 2
    body.castShadow = true
    body.receiveShadow = true
    group.add(body)
    for (let floor = 1; floor <= storeys; floor += 1) {
      // 挑檐比墙体宽 0.7：出檐才有阴影，齐平的分色带只是画在墙上的线
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.7, 0.26, depth + 0.7),
        floor === storeys ? wall : trim,
      )
      band.position.y = floor * STOREY
      band.castShadow = true
      group.add(band)
      if (floor === storeys) continue
      // 南北两面各一排窗
      const columns = Math.max(2, Math.round(width / 2.6))
      for (let i = 0; i < columns; i += 1) {
        const x = -width / 2 + (width / columns) * (i + 0.5)
        for (const z of [depth / 2, -depth / 2]) {
          const window = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.25, 0.24), glass)
          window.position.set(x, floor * STOREY - 1.15, z)
          group.add(window)
        }
      }
    }
    const roof = hipRoof(width + 1.5, depth + 1.5, roofHeight, COLORS.thatch)
    roof.position.y = height + roofHeight / 2 + 0.13
    group.add(roof)
    return group
  }

  // 木甲板基座：把三个楼段、泳池和沙滩家具统一坐在一块台地上，酒店才像一个"院子"
  root.add(box([27, 0.45, 17], COLORS.deck, [0, 0.22, 0]))

  // 主楼（西翼，3 层）· 门厅塔（4 层，最高）· 东侧低翼（1 层）——高度阶梯让轮廓有主次
  root.add(wing([-7.5, -2], 13, 7, 3, 2.6))
  root.add(wing([3.5, -1], 7.5, 7.5, 4, 3.1))
  root.add(wing([11, 3.2], 7.5, 6, 1, 1.9))

  // 门厅雨篷 + 两根柱：入口在哪里，是酒店和公寓楼的区别
  root.add(box([6.4, 0.28, 3.4], COLORS.thatch, [3.5, 3.2, 4.2]))
  for (const x of [1.1, 5.9]) root.add(box([0.35, 2.75, 0.35], COLORS.timber, [x, 1.83, 5.6]))

  // 泳池：抬起的池沿 + 内嵌水面。§5.3 要的"泳池露台"第一版是一块贴在地上的蓝板，
  // 被甲板挡得看不见
  root.add(box([9, 0.55, 5.4], COLORS.hotelTrim, [-6, 0.72, 5.4]))
  root.add(box([7.8, 0.3, 4.2], COLORS.poolWater, [-6, 0.92, 5.4]))

  // 遮阳伞与躺椅：尺度参照物。没有它们，观众读不出这栋楼有多大
  for (const [x, z] of [
    [-11.5, 5.4],
    [-0.6, 5.4],
  ]) {
    root.add(box([0.22, 2.4, 0.22], COLORS.timber, [x!, 1.65, z!]))
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.7, 0.7, 8), flat(COLORS.lightBand))
    canopy.position.set(x!, 3.05, z!)
    canopy.castShadow = true
    root.add(canopy)
  }
  for (const [x, z] of [
    [-9.6, 7.6],
    [-7.6, 7.6],
    [-2.6, 7.6],
  ]) {
    root.add(box([1.7, 0.24, 0.75], COLORS.foam, [x!, 0.57, z!]))
  }

  const palmMaterials = {
    trunk: flat(COLORS.trunk),
    frond: flat(COLORS.frond, { side: THREE.DoubleSide }),
  }
  // Small planted terraces soften the deck corners without changing its footprint.
  const planters = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), trim, 4)
  const shrubs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), flat(0x52875c), 4)
  const planterMatrix = new THREE.Object3D()
  for (const [index, [x, z]] of [
    [-12, -7],
    [11, -7],
    [11.7, 6.4],
    [-12, 2],
  ].entries()) {
    planterMatrix.position.set(x!, 0.78, z!)
    planterMatrix.scale.set(2.1, 0.65, 1.35)
    planterMatrix.updateMatrix()
    planters.setMatrixAt(index, planterMatrix.matrix)
    planterMatrix.position.y = 1.45
    planterMatrix.scale.set(1.25, 0.8 + index * 0.09, 0.9)
    planterMatrix.updateMatrix()
    shrubs.setMatrixAt(index, planterMatrix.matrix)
  }
  planters.instanceMatrix.needsUpdate = true
  shrubs.instanceMatrix.needsUpdate = true
  shrubs.castShadow = true
  root.add(planters, shrubs)
  root.add(
    createPalmCluster(
      [
        [12.6, -4.2, 0.85],
        [-13.2, -5.6, 0.7],
        [8.5, 7.4, 0.6],
      ].map(([x, z, scale]) => ({ x: x!, y: 0.45, z: z!, scale: scale!, rotationY: x! })),
      palmMaterials,
    ),
  )
  return root
}

/**
 * 观景木栈道（浮潜湾）。
 *
 * ⚠ **段数从 9 减到 5，这是修 bug 不是调美术。** 9 段 × 4 世界单位 = 36，从岸边
 * （距岛心约 29 格）一路伸到 **47.5 格**——而礁湖外缘是 46 格，栈道的尽头平台落在
 * 礁盘之外的深海里。一条"浮潜湾观景栈道"的尽头不能在外海上。5 段之后尽头在 39.6 格，
 * 稳稳在礁湖中段，也正好对上鱼群的群游中心（见 `FISH_SCHOOL_CENTRE`）。
 */
const BOARDWALK_SEGMENTS = 5
const BOARDWALK_SEGMENT_LENGTH = 4

function createBoardwalk(definition: Readonly<WorldDefinition>): THREE.Group {
  const root = placeLandmark(new THREE.Group(), definition, 'atoll-snorkel-boardwalk')
  root.name = '观景木栈道'
  for (let i = 0; i < BOARDWALK_SEGMENTS; i += 1) {
    const x = -i * BOARDWALK_SEGMENT_LENGTH
    root.add(box([4.2, 0.4, 3], COLORS.timber, [x, 0.6, i * 0.7]))
    if (i % 2 === 0) root.add(box([0.5, 1.8, 0.5], COLORS.timber, [x, -0.2, i * 0.7]))
  }
  const endX = -BOARDWALK_SEGMENTS * BOARDWALK_SEGMENT_LENGTH
  root.add(box([5, 0.5, 5], COLORS.timber, [endX, 0.6, BOARDWALK_SEGMENTS * 0.7 + 1]))
  // 尽头的观景栏杆：告诉玩家"这里是站着往下看的地方"，鱼群就在下面
  for (const z of [-1.4, 3.4]) {
    root.add(box([5, 0.22, 0.22], COLORS.timber, [endX, 1.5, BOARDWALK_SEGMENTS * 0.7 + 1 + z]))
  }
  return root
}

/**
 * 北侧观景坡。
 *
 * 走过两版都不成立，第三版才对：
 *
 * 1. **逐行一个盒子、每行抬高 0.55** → 读成一片灯芯绒条纹。整行等高，行与行之间
 *    一道等距台阶，条纹密度还刚好和网格同频。
 * 2. **四行一级归并成台地** → 读成一道笔直的绿墙。台地的南边界是一条 y = 常数 的
 *    直线，正是 §4.2 记的"画上去的线"，只是尺度换成了台地。
 * 3. **逐格高度场 + 侧向起伏 + 高度量化**（现在这版）：高度既随 y（离坡脚多远）也
 *    随 x（两层低频正弦）变化，再量化到 0.85 的台阶。于是台地边界自己就是弯的，
 *    低多边形的"层"读感保住了，条纹和直墙都没了。
 *
 * 一个 `InstancedMesh` 一次 draw call —— §7.3 的性能红线不允许 272 个盒子各发一次。
 *
 * ⚠ 坡地只能落在 `background` 格上：放置逻辑锚定单一常量高度，可建造格之上不能有
 * 起伏，否则设施会漂浮或陷进地里（M12 §4.2）。所以格子清单直接来自
 * `northSlopeCells()`，不是"y 小于某个数"的另一套判据。
 */
function slopeLiftAt(x: number, y: number): number {
  const STEP = 0.85
  const raw =
    1.0 +
    (northSlopeLimitAt(x) - y) * 0.52 +
    Math.sin(x * 0.31) * 0.95 +
    Math.sin(x * 0.17 + 1.4) * 0.7 +
    Math.sin(y * 0.44 + x * 0.08) * 0.4
  return Math.max(0.45, Math.round(raw / STEP) * STEP)
}

function createNorthSlope(groundSurfaceY: number): THREE.Group {
  const group = new THREE.Group()
  group.name = 'North Slope'
  const cells = northSlopeCells()
  if (cells.length === 0) return group

  // 材质色必须是白：`setColorAt()` 的实例色是**乘**在材质色上的，材质给了绿、实例
  // 再给一次绿，结果是两个绿相乘的墨绿——第一版整片坡地黑得像针叶林就是这么来的。
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), flat(0xffffff), cells.length)
  const matrix = new THREE.Matrix4()
  const tint = new THREE.Color()
  const low = new THREE.Color(COLORS.grass)
  const high = new THREE.Color(COLORS.slope)
  for (const [index, cell] of cells.entries()) {
    const lift = slopeLiftAt(cell.x, cell.y)
    const world = cellCenter(cell.x, cell.y)
    matrix.compose(
      new THREE.Vector3(world.x, groundSurfaceY + lift / 2, world.z),
      new THREE.Quaternion(),
      // 每格比格宽多 1%：相邻实例之间不留发丝缝，俯视镜头下那道缝会读成网格线
      new THREE.Vector3(CELL_SIZE * 1.01, lift, CELL_SIZE * 1.01),
    )
    mesh.setMatrixAt(index, matrix)
    // 越高越偏冷绿：给坡地一点空气透视，不然一整片同色的绿读不出高低
    mesh.setColorAt(index, tint.copy(low).lerp(high, Math.min(1, lift / 6)))
  }
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  return group
}

export function createAtollLagoonWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'Atoll Lagoon World'
  const { groundSurfaceY, waterLevel } = definition.environment
  /**
   * 场景底面 —— **岛草板之外的一切都以它为基准**，比 `groundSurfaceY` 低 `ISLAND_LIFT`。
   *
   * 为什么要分两个基准：`groundSurfaceY` 是**契约**，不是美术数值。设施、道路、游客、
   * 建造网格、动物群全部由各自的渲染器锚定在它上面：
   *
   * ```ts
   * group.position.set(centerX, this.groundSurfaceY, centerZ)   // PlacedFacilityRenderer
   * tile.position.set(world.x, this.groundSurfaceY + 0.08, …)   // RoadRenderer
   * const y = groundSurfaceY + 0.035                            // GridOverlay
   * ```
   *
   * 所以**可建造地面的可见顶面必须正好等于 `groundSurfaceY`**。批次 A 把岛草板画在
   * `groundSurfaceY + 0.08`，比契约高了 0.08，三处症状一次全犯（2026-09-03 才暴露，
   * 因为在那之前这张图上根本建不了东西）：
   *
   * | 症状 | 数字 |
   * |---|---|
   * | 旋转木马底盘**闪烁** | 它的广场圆盘顶面 0.42+0.08 = 0.50，与岛草顶面 0.50 **完全共面** |
   * | 道路闪烁 | 路面同样落在 `groundSurfaceY + 0.08` = 0.50，与岛草共面 |
   * | 「显示建造网格」在岛上看不见 | 网格线在 0.455，**埋在**岛草（0.50）下面 |
   *
   * 修法是把契约值抬到真实草面（主题里 `groundSurfaceY` 0.42 → 0.50），再让**世界文件
   * 内部**减回这 0.08——于是场景里每一样东西的绝对高度一格没动，只有锚点升到了草面。
   * 反过来（把草面降到 0.42）会让北坡坡脚与草面共面，只是把闪烁挪个地方。
   */
  const sceneBaseY = groundSurfaceY - ISLAND_LIFT

  // 海面：一张顶点着色的动画面（三层水色 = 顶点色带）+ 一张静态外海底板。
  // **不再是三层叠起来的半透明平面**——见 `createLagoonSurface()` 的注释。
  const outerOcean = createOuterOcean(waterLevel)
  const lagoon = createLagoonSurface(waterLevel)

  const spans = islandSpans()
  const beach = createPlate(morphSpans(spans, 1), sceneBaseY + 0.02, 1.6, flat(COLORS.sand))
  const islandGrass = flat(COLORS.grass)
  // 顶面正好落在 `groundSurfaceY` —— 这就是上面那条契约，别再给它加偏移
  const island = createPlate(spans, groundSurfaceY, 2.2, islandGrass)
  const slope = createNorthSlope(sceneBaseY)

  // 湿沙带 + 浪花线：两圈都贴着 `islandRadiusAt()` 的真实岸线
  const wetSand = createCoastAnnulus(
    0.6,
    1.9,
    sceneBaseY + 0.06,
    flat(COLORS.wetSand, { transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
  )
  const foam = createCoastAnnulus(
    1.8,
    2.02,
    waterLevel + 0.66,
    new THREE.MeshStandardMaterial({
      color: COLORS.foam,
      transparent: true,
      opacity: 0.48,
      roughness: 1,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  foam.renderOrder = 2
  const entranceSurf = createEntranceSurf(waterLevel).translateY(-foam.position.y)
  foam.add(entranceSurf)

  const isletMaterials = {
    reef: flat(COLORS.reef),
    sand: flat(COLORS.sand),
    grass: flat(COLORS.grass),
    slope: flat(COLORS.slope),
    trunk: flat(COLORS.trunk),
    frond: flat(COLORS.frond, { side: THREE.DoubleSide }),
    rock: flat(COLORS.rock),
  }
  const isletSpans = new Map(coralPatchSpans().map(({ id, spans: rows }) => [id, rows]))
  const islets = new THREE.Group()
  islets.name = 'Coral Islets'
  for (const patch of CORAL_PATCHES) {
    islets.add(
      createIslet(definition, patch, isletSpans.get(patch.id) ?? [], waterLevel, isletMaterials),
    )
  }

  const vegetation = createIslandVegetation(spans, sceneBaseY, waterLevel)
  // —— 批次 C：环境生命。寄居蟹与海鸟走 `animal-population` 扩展（见
  // `atollLagoonExtensions.ts`），这三样在水上，住在本文件的 `update()` 里。
  const fishSchool = createFishSchool(waterLevel, 7)
  const sailboats = createSailboats(waterLevel)
  const buoys = createBuoys(waterLevel)
  const coral = createCoral(waterLevel)
  // 与水下色斑共用 REEF_SHELVES；只留稀疏的低矮礁块，不能连成堤坝。
  coral.add(createReefOutcrops(waterLevel))
  const jetty = createJetty(definition)
  const lighthouse = createLighthouse(definition)
  const hotel = createHotel(definition)
  const boardwalk = createBoardwalk(definition)

  const register = (object: THREE.Object3D, id: string) => {
    object.userData.sceneElementId = id
    return object
  }
  register(outerOcean, 'atoll-open-ocean')
  register(lagoon.mesh, 'atoll-lagoon-water')
  register(beach, 'atoll-beaches')
  register(coral, 'atoll-coral-reefs')
  register(slope, 'atoll-north-slope')
  register(foam, 'atoll-surf-line')
  register(vegetation.group, 'atoll-island-vegetation')
  register(fishSchool.group, 'atoll-reef-fish')
  register(sailboats.group, 'atoll-sailboats')
  register(buoys.group, 'atoll-buoys')

  root.add(
    outerOcean,
    lagoon.mesh,
    beach,
    island,
    slope,
    wetSand,
    foam,
    vegetation.group,
    fishSchool.group,
    sailboats.group,
    buoys.group,
    islets,
    coral,
    jetty,
    lighthouse.root,
    hotel,
    boardwalk,
  )

  return {
    root,
    // 岛草 + 椰叶 + 坡林树冠。热带的季节差本来就该弱——主题 `seasonTint` 的四档
    // 只在暖/冷之间挪一点，够让"同一座岛在不同季节"有区别，又不至于让绿岛变黄。
    seasonalMaterials: [islandGrass, ...vegetation.seasonalMaterials, isletMaterials.frond],
    update(elapsedGameSeconds) {
      lagoon.update(elapsedGameSeconds)
      ;(entranceSurf.material as THREE.MeshStandardMaterial).opacity =
        0.38 + Math.sin(elapsedGameSeconds * 0.8) * 0.16
      fishSchool.update(elapsedGameSeconds)
      sailboats.update(elapsedGameSeconds)
      buoys.update(elapsedGameSeconds)
      lighthouse.beam.rotation.y = elapsedGameSeconds * 0.4
    },
    dispose() {
      fishSchool.dispose()
      lagoon.dispose()
      root.removeFromParent()
    },
  }
}
