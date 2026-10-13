import * as THREE from 'three'
import { hashUnit } from '../shared/proceduralMath'
import { ROPEWAY, TUNNELS } from '../../data/alpineTransit'
import {
  GROUND_Y,
  goldenPeakHeight,
  goldenPeakTerrainAt,
  hamletClearing,
  inTown,
  railbedRelief,
  reliefParts,
  riverDistance,
} from './goldenPeakLakeTerrain'
import {
  HORN_SURFACE,
  MASSIF_SURFACE,
  massifBackness,
  massifStreamDistance,
} from './goldenPeakMountainShape'

/**
 * 林地：**一份密度场**决定树长在哪、地面哪里是林下的暗绿。
 *
 * 前几版的树是逐处各写一套规则撒的（台面一排、背坡一把、草甸边一圈），彼此不知道对方，
 * 于是林子稀、各处疏密一样、树底下露着亮草地——读成"插在地上的一根根棒棒糖"。
 * 现在台面、林沟、山裙、谷边林坡都问同一个 `forestDensity`：平缓、有土的地方林子密，
 * 陡崖和雪线以上没有；同一个值还给地面上色，所以树底下就是林下的颜色，林子读成一片。
 */

const smooth = THREE.MathUtils.smoothstep

/** 成片的林斑：两档尺度，大斑决定哪里是林、哪里是林间空地，小斑把林缘打散。 */
function clumps(x: number, z: number): number {
  const big =
    Math.sin(x * 0.045 + Math.sin(z * 0.037) * 1.7) * Math.cos(z * 0.052 - x * 0.019 + 0.6)
  const small = Math.sin(x * 0.13 + z * 0.09 + 1.3) * Math.sin(z * 0.15 - x * 0.06)
  return 0.5 + 0.38 * big + 0.12 * small
}

/** 局部坡度（世界高度的梯度模长）。 */
function slopeAt(x: number, z: number): number {
  const e = 0.6
  const dx = (goldenPeakHeight(x + e, z) - goldenPeakHeight(x - e, z)) / (2 * e)
  const dz = (goldenPeakHeight(x, z + e) - goldenPeakHeight(x, z - e)) / (2 * e)
  return Math.hypot(dx, dz)
}

/**
 * 林地密度（0～1）。山上：平缓有土的台面与林沟密、陡崖与高处没有；山裙与谷边林坡成片，
 * 中间留林间空地；可建草甸、小镇、湖、河、铁路与远山上是 0。
 */
export function forestDensity(x: number, z: number, slope = slopeAt(x, z)): number {
  return forestDensityRaw(x, z, slope) * (1 - hamletClearing(x, z))
}

function forestDensityRaw(x: number, z: number, slope: number): number {
  const h = goldenPeakHeight(x, z) - GROUND_Y
  if (h < 0.15) return 0
  const parts = reliefParts(x, z)
  // 远山是蓝灰色的剪影，不长树。
  if (parts.ridge > parts.rim + 0.5 && parts.ridge > Math.max(parts.massif, parts.horn)) return 0
  if (inTown(x, z) || railbedRelief(x, z) > 0.2 || riverDistance(x, z) < 4) return 0
  // 村落是林间空地。
  const clearing = hamletClearing(x, z)
  if (clearing > 0.98) return 0
  // 山顶溪两岸留一道草岸，溪水看得见。
  if (massifStreamDistance(x, z) < 3.2) return 0
  const patch = clumps(x, z)
  if (parts.massif >= parts.horn && parts.massif > 0.3) {
    // 左山：正面的台面长林、崖上不长；背坡与西坡是连续的林坡，陡一些也长满。
    const back = massifBackness(x, z)
    const soil = 1 - smooth(slope, 0.7 + 0.9 * back, 1.25 + 1.1 * back)
    // 正面三级台地必须有林间草坡，否则每一级都会被树描成规则的同心腰带；背坡仍保持连续密林。
    const frontGrove = 0.35 + 0.65 * smooth(patch, 0.25, 0.58)
    const backForest = 0.72 + 0.28 * patch
    return soil * THREE.MathUtils.lerp(frontGrove, backForest, smooth(back, 0.25, 0.72))
  }
  if (parts.horn > 0.3) {
    // 尖峰：下半山是陡林坡（阿尔卑斯的样子），林线随坡度下压，再陡就露岩。
    const line = 1 - smooth(h + Math.max(0, slope - 1.5) * 6, 36, 52)
    return line * (1 - smooth(slope, 2.0, 2.6)) * (0.55 + 0.45 * patch)
  }
  // 谷边林坡与小镇外缘的草坡：成片，林间留空地；坡脚一圈稀疏的过渡。
  const rise = Math.max(smooth(parts.rim, 0.2, 3), 0.7 * smooth(parts.village, 0.5, 4))
  return rise * smooth(patch, 0.22, 0.5) * (1 - smooth(slope, 1.3, 1.9))
}

export interface TreeSpot {
  x: number
  y: number
  z: number
  kind: 'spruce' | 'broad'
  height: number
  radius: number
  seed: number
}

/** 索道两条缆线下面留出净空。 */
function clearOfCables(x: number, y: number, z: number, height: number, radius: number): boolean {
  for (const [a, b, sag] of [
    [ROPEWAY.valley, ROPEWAY.shoulder, ROPEWAY.gondolaSag],
    [ROPEWAY.shoulder, ROPEWAY.summit, ROPEWAY.tramSag],
  ] as const) {
    const dx = b[0] - a[0],
      dz = b[2] - a[2]
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)))
    const distance = Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t)
    const cableY = a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t)
    if (distance < radius + 2.5 && y + height > cableY - 6) return false
  }
  return true
}

/** 不压可建格、不挡隧道口与山站。 */
function clearOfFeatures(x: number, z: number, radius: number): boolean {
  for (const [dx, dz] of [
    [0, 0],
    [radius, 0],
    [-radius, 0],
    [0, radius],
    [0, -radius],
  ] as const)
    if (goldenPeakTerrainAt(x + dx, z + dz) !== 'background') return false
  for (const tunnel of TUNNELS)
    if (Math.hypot(x - tunnel.portal[0], z - tunnel.portal[1]) < 7) return false
  for (const p of [ROPEWAY.summit, ROPEWAY.shoulder])
    if (Math.hypot(x - p[0], z - p[2]) < 8.5) return false
  return true
}

/**
 * 全部树位：抖动网格取样，按密度接受。云杉为主；低处、湖边和林缘混一些圆冠阔叶树。
 * 林子里的树挨得近（树冠互相压着）才读成一片林，而不是一棵棵站开的独树。
 */
export function forestSpots(): TreeSpot[] {
  const spots: TreeSpot[] = []
  const step = 2.9
  let seed = 0
  for (let z = -214; z <= 200; z += step)
    for (let x = -186; x <= 186; x += step) {
      seed++
      const px = x + (hashUnit(x, z, 1) - 0.5) * step * 0.9
      const pz = z + (hashUnit(x, z, 2) - 0.5) * step * 0.9
      const slope = slopeAt(px, pz)
      const density = forestDensity(px, pz, slope)
      // 远处林坡（镜头里很小）稀一些、单株大一些：林冠一样连成片，三角面省三成。
      const far = smooth(Math.hypot(px * 0.9, pz + 30), 110, 180)
      if (density <= 0.02 || hashUnit(px, pz, 3) > density * 0.92 * (1 - 0.5 * far)) continue
      const y = goldenPeakHeight(px, pz)
      const h = y - GROUND_Y
      const broadChance = (1 - smooth(h, 4, 26)) * 0.48 + (1 - smooth(density, 0.28, 0.72)) * 0.3
      const kind = hashUnit(px, pz, 4) < broadChance ? 'broad' : 'spruce'
      const size = (0.9 + 0.38 * hashUnit(px, pz, 5)) * (1 + 0.42 * far)
      // 约一成云杉是高出林冠一截的老树：林冠线有起伏，不是一张修剪过的绿毯。
      const emergent = kind === 'spruce' && hashUnit(px, pz, 6) < 0.12 ? 1.4 : 1
      const height = kind === 'spruce' ? 6.4 * size * emergent : 5 * size
      const radius = kind === 'spruce' ? 2.35 * size : 2.6 * size
      if (!clearOfFeatures(px, pz, radius * 0.7)) continue
      if (!clearOfCables(px, y, pz, height, radius)) continue
      // 竖崖边上的树往台面里收，不悬在崖沿外。
      const surface = px < 0 ? MASSIF_SURFACE : HORN_SURFACE
      const limit = px < 0 ? 1.15 + 1.6 * massifBackness(px, pz) : 2.4
      if (surface.height(px, pz) > 0.3 && surface.sample(px, pz).slope > limit) continue
      spots.push({ x: px, y, z: pz, kind, height, radius, seed })
    }
  return spots
}
