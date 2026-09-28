import * as THREE from 'three'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import type { LandmarkPlacement } from '../types'
import { jadeOverwaterLayout } from './jadePeakOverwater'
import {
  GROUND_Y,
  JADE_RADII,
  JADE_RIDGE,
  jadePeakHeight,
  shapedRadius,
  shoreDrift,
} from './jadePeakTerrain'

/**
 * 岩石：山脊露岩、沟谷碎石、岸外礁石。
 *
 * 用共享上下文里的 `rock`（`ConvexGeometry`，约 18 面）——低多边形自然地貌的"多尺度散布"：
 * 同一块几何靠**非均匀缩放 + 三轴随机旋转**变出完全不同的体块，比准备十种岩石便宜得多，
 * 观感也更像同一种岩层风化出来的。
 *
 * 三处的作用不同：
 * - **山脊露岩**在树线以上，是山体的"骨"，让峰顶不只是一块绿。
 * - **沟谷碎石**顺坡堆在陡处，把光滑的坡面打散。
 * - **岸外礁石**零星立在浅水里，给平直的岸线加断点。
 */

/**
 * 海滩火山黑岩：玄武岩。不是纯黑——纯黑在正交俯视下读成一个洞；带一点暖灰和冷灰，
 * 同一簇里深浅错开。与白沙对比最强，是全景尺度下"这是火山岛"最直接的信号（P3-3）。
 */
// 底色取炭灰而非近黑：潮线要在它上面再压暗、叠藻带，底色一黑两道带就都看不见了；
// 湿的下半截压暗后自然接近黑色，干的顶部留在炭灰。
const BASALT = [0x5a5d60, 0x666866, 0x505357, 0x6a645d, 0x4b4e52]

/** 砂岩到玄武岩：火山岛的岩色偏冷偏暗，和暖沙拉开。 */
const ROCK_TONES = [0x85867b, 0x70776f, 0x98998a, 0x626b64, 0xa1a08d]
const MOSS_ROCK = [0x697d69, 0x647765, 0x788678, 0x586f5d]
/** 浸在水里的礁石压暗偏绿——长了藻。 */
const WET_ROCK = [0x5f6a5c, 0x515a50, 0x6b7565]

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** 一块岩石。非均匀缩放 + 三轴旋转，同一份几何看不出重复。 */
function rock(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  x: number,
  y: number,
  z: number,
  size: number,
  seed: number,
  tones: readonly number[],
  material: THREE.Material = ctx.solid,
) {
  ctx.add(
    root,
    ctx.rock,
    tones[Math.floor(hash(seed + 1.1) * tones.length)]!,
    [x, y, z],
    [
      size * (0.7 + hash(seed + 2.3) * 0.7),
      size * (0.45 + hash(seed + 3.7) * 0.6),
      size * (0.7 + hash(seed + 5.1) * 0.7),
    ],
    [hash(seed + 7.3) * 0.5, hash(seed + 11.7) * Math.PI * 2, hash(seed + 13.1) * 0.5],
    material,
  )
}

/**
 * 海岸岩石的潮线材质（P3-8）：按**世界高度**给靠近水面的那一段压暗、叠一道藻带。
 *
 * 岩石是实例化批次、一块一色，没法逐块画色带，所以放在着色器里：
 * - 水线上下一道暗绿褐的藻带（藤壶、海藻），边缘用世界坐标噪声打散，不是一条尺子线；
 * - 往上一段"被浪打湿"的暗带，到水线上约 1 个单位淡出。
 * 只挂在海岸的岩石上（岸外礁石、沙嘴碎石、火山黑岩），山上的岩石照旧用 `ctx.solid`。
 * 多出来的只是一次绘制（同一份岩石几何换一种材质）。
 */
export function createTidelineRockMaterial(
  ctx: LowPolyModelContext,
  waterLevel = 0,
): THREE.MeshStandardMaterial {
  const material = ctx.material(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }))
  material.name = 'Jade Tideline Rock'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tidelineWater = { value: waterLevel }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTidelineWorld;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 tidelineWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          tidelineWorld = instanceMatrix * tidelineWorld;
        #endif
        vTidelineWorld = (modelMatrix * tidelineWorld).xyz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vTidelineWorld;\nuniform float tidelineWater;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float tidelineRag = sin(vTidelineWorld.x * 3.1 + vTidelineWorld.z * 1.7) * 0.09
          + sin(vTidelineWorld.x * 7.3 - vTidelineWorld.z * 5.9) * 0.05;
        float tidelineY = vTidelineWorld.y - tidelineWater + tidelineRag;
        float tidelineWet = 1.0 - smoothstep(0.25, 1.05, tidelineY);
        float tidelineAlgae = smoothstep(-0.7, -0.15, tidelineY) * (1.0 - smoothstep(0.12, 0.42, tidelineY));
        diffuseColor.rgb *= mix(1.0, 0.62, tidelineWet);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.21, 0.13), tidelineAlgae * 0.7);`,
      )
  }
  material.customProgramCacheKey = () => 'jade-tideline-rock'
  return material
}

export interface VolcanicRockCluster {
  x: number
  z: number
  /** 这簇石头的外包半径（码头避让用）。 */
  radius: number
  seed: number
}

/**
 * 海滩火山黑岩的成簇落点。纯函数：世界建模和水岸障碍格（码头避让）共用同一份结果。
 *
 * 只挑**宽沙滩**（沙嘴、岬角）放：窄沙岸再压一堆石头就没有沙了。落点在滩坡上、
 * 离可建带外缘至少 2 个单位（不压玩家的格子），约一半的簇压在水线附近，让潮线露出来。
 * 离浮桥、渔家晒场、独木舟、漂流木、椰林、小舍太近的方位整簇跳过——黑岩是背景，
 * 不能抢生活节点的戏。
 */
export function jadeVolcanicRockClusters(
  landmarks: readonly LandmarkPlacement[],
): VolcanicRockCluster[] {
  const { coastEdge, shore } = JADE_RADII
  const keepOut: { x: number; z: number; radius: number }[] = []
  for (const placement of landmarks) {
    if (placement.id === 'jade-summit' || placement.id.startsWith('jade-waterhouse')) continue
    // 生活节点（小舍、晒场、独木舟）留足；椰林、漂流木这些本身就是海岸景物，挨着无妨。
    const living = ['jade-mountain-cottage', 'jade-fishing-camp', 'jade-canoe'].includes(
      placement.id,
    )
    keepOut.push({ x: placement.position[0], z: placement.position[2], radius: living ? 12 : 7 })
  }
  const route = jadeOverwaterLayout().route
  for (const point of route) keepOut.push({ x: point.x, z: point.y, radius: 12 })

  const clusters: VolcanicRockCluster[] = []
  for (let i = 0; i < 24; i++) {
    const seed = i * 31.7 + 5200
    const angle = (i / 24) * Math.PI * 2 + (hash(seed) - 0.5) * 0.2
    const drift = shoreDrift(angle)
    // 窄沙岸（岸线外推量为负的一段）留白。
    if (drift < 1.5) continue
    const lobeFactor = 100 / shapedRadius(Math.cos(angle) * 100, Math.sin(angle) * 100)
    const beach = shore + drift - coastEdge
    // 一半压在水线附近，一半在滩坡中段。
    // 水线簇的中心留在岸上一点，外侧几块自然伸进浪里。
    const along = i % 2 === 0 ? beach - 5 : beach * (0.35 + hash(seed + 2.1) * 0.25)
    const r = (coastEdge + Math.max(2.5, along)) * lobeFactor
    const x = Math.cos(angle) * r
    const z = Math.sin(angle) * r
    if (keepOut.some((k) => Math.hypot(x - k.x, z - k.z) < k.radius)) continue
    if (jadePeakHeight(x, z) > GROUND_Y - 0.4) continue
    clusters.push({ x, z, radius: 4.5, seed })
  }
  return clusters
}

/**
 * 按簇摆放火山黑岩：一块半埋的大石 + 四块中石，成组而不是撒点。
 *
 * 不铺碎石：0.3～0.6 的小石在全景画幅（约 3.3 像素/单位）下只有一两个像素，面数却
 * 和中石一样（同一份几何），第一版每簇四块碎石占了黑岩总面数的一半。
 */
function buildVolcanicRocks(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  material: THREE.Material,
  landmarks: readonly LandmarkPlacement[],
): void {
  for (const cluster of jadeVolcanicRockClusters(landmarks)) {
    const pieces = 5
    for (let i = 0; i < pieces; i++) {
      const seed = cluster.seed + i * 4.7
      const a = hash(seed) * Math.PI * 2
      const d = i === 0 ? 0 : 1.3 + Math.sqrt(hash(seed + 1.3)) * 2.2
      const x = cluster.x + Math.cos(a) * d
      const z = cluster.z + Math.sin(a) * d
      // 一大四中，大石半埋（中心压到地面以下）。
      const size = i === 0 ? 2.4 + hash(seed + 2.9) * 0.9 : 0.9 + hash(seed + 2.9) * 0.7
      const tone = BASALT[Math.floor(hash(seed + 1.1) * BASALT.length)]!
      ctx.onGround(x, z, () =>
        ctx.add(
          root,
          ctx.rock,
          tone,
          [x, size * (i === 0 ? 0.05 : 0.15), z],
          [
            size * (0.85 + hash(seed + 3.3) * 0.5),
            size * (0.55 + hash(seed + 3.7) * 0.4),
            size * (0.85 + hash(seed + 5.1) * 0.5),
          ],
          [hash(seed + 7.3) * 0.4, hash(seed + 11.7) * Math.PI * 2, hash(seed + 13.1) * 0.4],
          material,
        ),
      )
    }
  }
}

export function buildJadeRocks(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  landmarks: readonly LandmarkPlacement[] = [],
): void {
  const { peakFoot, coastEdge, shore } = JADE_RADII
  const tideline = createTidelineRockMaterial(ctx)
  buildVolcanicRocks(ctx, root, tideline, landmarks)

  // 安静沙嘴只留几组半埋的小石，给稀疏棕榈之间的裸沙一个自然尺度。
  for (let i = 0; i < 30; i++) {
    const seed = i * 9.43 + 3800
    const angle = 2.05 + hash(seed) * 0.96
    const r = coastEdge + 4 + hash(seed + 2.1) * 5.5
    const factor = 100 / shapedRadius(Math.cos(angle) * 100, Math.sin(angle) * 100)
    const x = Math.cos(angle) * r * factor
    const z = Math.sin(angle) * r * factor
    if (jadePeakHeight(x, z) < 0.45) continue
    const size = i % 7 === 0 ? 1.1 : 0.32 + hash(seed + 4.8) * 0.48
    ctx.onGround(x, z, () => rock(ctx, root, x, size * 0.18, z, size, seed, ROCK_TONES, tideline))
  }

  // 与主脊同向、深埋进山体的节理岩片，强调连续骨架而非撒一层石子。
  for (let i = 1; i < JADE_RIDGE.length - 1; i++) {
    const p = JADE_RIDGE[i]!,
      next = JADE_RIDGE[i + 1]!
    const yaw = Math.atan2(next.x - p.x, next.z - p.z)
    for (let j = 0; j < 2; j++) {
      const x = p.x + Math.sin(yaw) * (j - 0.5) * 3.2
      const z = p.z + Math.cos(yaw) * (j - 0.5) * 3.2
      ctx.onGround(x, z, () =>
        ctx.add(
          root,
          ctx.rock,
          ROCK_TONES[(i + j) % 5]!,
          [x, -1.4, z],
          [2.2 + j * 0.7, 4.2 + hash(i * 7 + j) * 1.5, 4.6],
          [0.15, yaw, -0.16],
        ),
      )
    }
  }

  // —— 山脊露岩：树线以上，成簇 ——
  // 树线在 GROUND_Y+31 附近渐稀，所以岩石从 +24 起就开始出现，两者有一段交错，
  // 不会出现"下面全是树、上面全是石"的分界线。
  for (let cluster = 0; cluster < 46; cluster++) {
    const cs = cluster * 19.7
    const angle = hash(cs) * Math.PI * 2
    const r = Math.sqrt(hash(cs + 2.3)) * peakFoot * 0.78
    const lobeFactor = 100 / shapedRadius(Math.cos(angle) * 100, Math.sin(angle) * 100)
    const cx = Math.cos(angle) * r * lobeFactor,
      cz = Math.sin(angle) * r * lobeFactor
    if (jadePeakHeight(cx, cz) < GROUND_Y + 24) continue
    for (let i = 0; i < 7; i++) {
      const seed = cs + i * 3.9
      const a = hash(seed) * Math.PI * 2
      const d = Math.sqrt(hash(seed + 1.3)) * 5.5
      const x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d
      const h = jadePeakHeight(x, z)
      if (h < GROUND_Y + 20) continue
      // 一大带几小：单一尺寸的石头堆一眼就是复制粘贴。
      const size = i === 0 ? 2.2 + hash(seed + 6.1) * 1.6 : 0.6 + hash(seed + 6.1) * 1.1
      ctx.onGround(x, z, () =>
        rock(ctx, root, x, size * 0.3, z, size, seed, h < GROUND_Y + 32 ? MOSS_ROCK : ROCK_TONES),
      )
    }
  }

  // —— 沟谷碎石：中坡带，顺坡成条 ——
  for (let i = 0; i < 300; i++) {
    const seed = i * 8.7 + 700
    const angle = hash(seed) * Math.PI * 2
    const r = peakFoot * (0.35 + hash(seed + 1.9) * 0.5)
    const lobeFactor = 100 / shapedRadius(Math.cos(angle) * 100, Math.sin(angle) * 100)
    const x = Math.cos(angle) * r * lobeFactor,
      z = Math.sin(angle) * r * lobeFactor
    const h = jadePeakHeight(x, z)
    if (h < GROUND_Y + 3 || h > GROUND_Y + 26) continue
    // 只落在陡处：平缓的地方碎石早就被草盖住了。取两点高差当坡度。
    const slope = Math.abs(jadePeakHeight(x + 1.5, z + 1.5) - h) / 2.1
    if (slope < 0.35) continue
    const size = 0.3 + hash(seed + 4.3) * 0.55
    ctx.onGround(x, z, () => rock(ctx, root, x, size * 0.25, z, size, seed, MOSS_ROCK))
  }

  // —— 岸外礁石：**成簇**，不是沿岸排一圈 ——
  // 均匀沿岸撒点出来是一条项链（椰林踩过同样的坑）。真实礁石是几处岬角外堆一堆、
  // 大段沙岸干干净净。
  for (let cluster = 0; cluster < 22; cluster++) {
    const cs = cluster * 23.9 + 2000
    // 只有一半方位有礁石，其余留白。
    if (hash(cs + 47) > 0.52) continue
    const clusterAngle = hash(cs) * Math.PI * 2
    const outer = shore + shoreDrift(clusterAngle)
    const lobeFactor =
      100 / shapedRadius(Math.cos(clusterAngle) * 100, Math.sin(clusterAngle) * 100)
    const cx = Math.cos(clusterAngle) * (outer + 5) * lobeFactor,
      cz = Math.sin(clusterAngle) * (outer + 5) * lobeFactor
    for (let i = 0; i < 9; i++) {
      const seed = cs + i * 6.3
      const a = hash(seed) * Math.PI * 2
      const d = Math.sqrt(hash(seed + 1.7)) * 7
      const x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d
      const depth = jadePeakHeight(x, z)
      // 只要浅水：礁石得露出来或刚没过水面，沉在深处就白做了。
      if (depth > 0.2 || depth < -1.8) continue
      // 一大带几小，尺寸拉开。
      const size = i === 0 ? 1.4 + hash(seed + 5.5) * 1.1 : 0.45 + hash(seed + 5.5) * 0.8
      ctx.onGround(x, z, () => rock(ctx, root, x, size * 0.35, z, size, seed, WET_ROCK, tideline))
    }
  }
}
