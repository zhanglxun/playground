import * as THREE from 'three'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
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
  )
}

export function buildJadeRocks(ctx: LowPolyModelContext, root: THREE.Group): void {
  const { peakFoot, coastEdge, shore } = JADE_RADII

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
    ctx.onGround(x, z, () => rock(ctx, root, x, size * 0.18, z, size, seed, ROCK_TONES))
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
      ctx.onGround(x, z, () => rock(ctx, root, x, size * 0.35, z, size, seed, WET_ROCK))
    }
  }
}
