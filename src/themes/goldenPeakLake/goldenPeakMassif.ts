import * as THREE from 'three'

import { TUNNELS } from '../../data/alpineTransit'
import { seedUnit } from '../shared/proceduralMath'
import { type AlpenglowUniforms, patchAlpenglow } from './goldenPeakAlpenglow'
import {
  DOME,
  FALL_BEARING,
  GROUND_Y,
  LAKE_Y,
  RISER_WIDTH,
  TIER_RISERS,
  domeInset,
  domeOutline,
  goldenPeakHeight,
  ledgeWidth,
  massifRelief,
  terraceWeight,
  tierFootInset,
  tierTopY,
} from './goldenPeakLakeTerrain'
import { tunnelCutGlsl } from './goldenPeakTunnels'

/**
 * 退台圆顶山的岩块带（2026-10-10 按概念图重做，取代 S1 的单面巨墙）。
 *
 * 概念图里这座山的辨识度是**层次**：一排排大块多棱岩块一级级往上退，每一级顶上一条
 * 绿台、台上一排针叶树，再往上又是一排岩块……正面中段几级几乎连成一面高墙，瀑布从
 * 那里直落进湖；两侧台面宽、树多。
 *
 * 做法：高度场（`massifRelief`）给出每一级的台面与近乎直立的岩面；这里沿每一级岩面的
 * 墙脚线扫出一条**岩块带**——
 *
 * - 沿墙脚按弧长切成 8～14 单位宽的"块"，每块向外鼓、块与块之间凹一道缝，块顶高低
 *   不齐、略高出台面：读成一排垒起来的大石块，而不是一张贴面；
 * - 顶点各自抖动，平直着色下每块是几个大棱面（"棱角"）；
 * - 每个顶点沿法线找"地形升到该高度"的进深，再往外站——不会被高度场顶穿；
 * - 顶边折回、埋进上一级台面，底边埋进下一级台面（第一级埋进湖岸）。
 *
 * 台面上的树由 {@link massifLedgeSpots} 给位置，`goldenPeakScenery` 种。
 */

/** 每条岩块带的行（自下而上的高度占比）。 */
const ROWS = [0, 0.33, 0.66, 0.94, 1] as const
/** 列沿墙脚线的弧长间距。 */
const COLUMN_SPACING = 1.6
/** 岩块带的方位范围：退台程度过半的地方才做（背面是森林缓坡）。 */
const SECTOR_MIN = 0.68

interface BandColumn {
  x: number
  z: number
  nx: number
  nz: number
  theta: number
  /** 这一级岩面底、顶的高度。 */
  bottom: number
  top: number
  /**
   * 岩板：每块是一面竖直的平面（概念图里一根根高大的竖向岩板），中间一道竖棱把它
   * 折成两个平面、一明一暗。`bulge` 是这一列在岩板平面上的外鼓量（沿墙线性、沿高度
   * 线性 → 平面），`lean` 是岩板随高度往里收的斜率，`lift` 是板顶高出台面多少。
   */
  bulge: number
  lean: number
  lift: number
  tone: number
  groove: boolean
  /** 外面的地面（四周林坡、尖峰山裙）比这一级还高：岩面没露出来，不做。 */
  hidden: boolean
}

/** 轮廓线外法线（指向山外）：对进深求梯度取反。 */
function outwardNormal(x: number, z: number): [number, number] {
  const e = 0.4
  const gx = domeInset(x + e, z).inset - domeInset(x - e, z).inset
  const gz = domeInset(x, z + e).inset - domeInset(x, z - e).inset
  const length = Math.hypot(gx, gz) || 1
  return [-gx / length, -gz / length]
}

function footPoint(k: number, theta: number): [number, number] {
  const r = domeOutline(theta) - tierFootInset(k, theta)
  return [DOME.x + Math.cos(theta) * r, DOME.z + Math.sin(theta) * r]
}

/** 退台方位范围（弧度）。 */
function sector(): [number, number] {
  let lo = Math.PI / 2,
    hi = Math.PI / 2
  while (terraceWeight(lo - 0.01) > SECTOR_MIN) lo -= 0.01
  while (terraceWeight(hi + 0.01) > SECTOR_MIN) hi += 0.01
  return [lo, hi]
}

const WEST_PORTAL = TUNNELS.find((t) => t.id === 'west')!

/** 一条岩块带的列：按弧长等距取方位，再切成块。 */
function bandColumns(k: number): BandColumn[] {
  const [lo, hi] = sector()
  const columns: BandColumn[] = []
  let theta = lo
  let arc = 0
  let blockEnd = 0,
    blockStart = 0,
    blockIndex = 0,
    blockBase = 0,
    blockRidge = 0,
    blockApex = 0.5,
    blockLean = 0,
    blockLift = 0,
    blockTone = 0
  while (theta <= hi) {
    const [x, z] = footPoint(k, theta)
    if (arc >= blockEnd) {
      blockIndex++
      const seed = k * 311 + blockIndex * 7
      blockStart = arc
      blockEnd = arc + 4.5 + 4.5 * seedUnit(seed)
      blockBase = 0.6 + 1.6 * seedUnit(seed + 1)
      blockRidge = 1 + 1.6 * seedUnit(seed + 4)
      blockApex = 0.3 + 0.4 * seedUnit(seed + 5)
      blockLean = (seedUnit(seed + 6) - 0.35) * 0.12
      blockLift = 0.3 + 2.4 * seedUnit(seed + 2)
      blockTone = seedUnit(seed + 3)
    }
    const t = (arc - blockStart) / (blockEnd - blockStart)
    // 竖棱：板面在 `blockApex` 处折成两个平面（帐篷形，两边都是直线 → 平面）。
    const tent = 1 - Math.abs(t - blockApex) / Math.max(blockApex, 1 - blockApex)
    const [nx, nz] = outwardNormal(x, z)
    // 瀑布豁口：岩面平直、不鼓块，瀑布贴着它落。
    const cleft = 1 - THREE.MathUtils.smoothstep(Math.abs(theta - FALL_BEARING), 0.05, 0.14)
    // 隧道口（第二级）：岩面贴回地形，留给门脸。
    const portalNear =
      k === 1
        ? 1 - THREE.MathUtils.smoothstep(Math.hypot(x - WEST_PORTAL.portal[0], z - WEST_PORTAL.portal[1]), 3, 7)
        : 0
    const calm = Math.max(cleft, portalNear)
    const groove = t < 0.12 || t > 0.9
    // 岩面只做露在外面的那一截：底边抬到墙脚外 3 单位处的地面高度。
    const baseBottom = k === 0 ? GROUND_Y - 2.2 : tierTopY(k - 1, theta) - 0.6
    const outside = goldenPeakHeight(x + nx * 3, z + nz * 3) - 0.8
    const bottom = Math.max(baseBottom, outside)
    const top = tierTopY(k, theta)
    columns.push({
      x,
      z,
      nx,
      nz,
      theta,
      bottom,
      top,
      hidden: top - bottom < 2.5,
      bulge: (groove ? -0.4 : blockBase + blockRidge * tent) * (1 - calm),
      lean: blockLean * (1 - calm),
      lift: groove ? 0 : blockLift * (1 - calm),
      tone: blockTone,
      groove,
    })
    const r = domeOutline(theta) - tierFootInset(k, theta)
    const dTheta = COLUMN_SPACING / Math.max(r, 8)
    theta += dTheta
    arc += COLUMN_SPACING
  }
  return columns
}

/** 沿列法线往里，地形升到高度 y 的进深（最多 `limit`）。 */
function terrainDepth(col: BandColumn, y: number, limit: number): number {
  for (let d = 0; d <= limit; d += 0.25)
    if (goldenPeakHeight(col.x - col.nx * d, col.z - col.nz * d) >= y) return d
  return limit
}

interface Band {
  columns: BandColumn[]
  points: THREE.Vector3[][]
}

let cached: Band[] | null = null

function bands(): Band[] {
  if (cached) return cached
  cached = TIER_RISERS.map((_, k) => {
    const columns = bandColumns(k)
    const points = columns.map((col, i) => {
      const tx = col.nz,
        tz = -col.nx
      const rows: THREE.Vector3[] = []
      ROWS.forEach((f, j) => {
        const top = j === ROWS.length - 1
        const y = THREE.MathUtils.lerp(col.bottom, col.top, f) + (top ? col.lift : 0)
        const seed = k * 7919 + i * 97 + j * 13
        const lean = terrainDepth(col, Math.min(y, col.top - 0.2), RISER_WIDTH + 2)
        // 板面是平面：外鼓量只随高度线性变（往上略收），不逐点抖——抖了就是一堆小碎面。
        const height = y - col.bottom
        const out = top
          ? 0.3 + col.bulge * 0.35
          : 0.8 + col.bulge - col.lean * height + (seedUnit(seed) - 0.5) * 0.15
        const along = 0
        const point = new THREE.Vector3(
          col.x + col.nx * (out - lean) + tx * along,
          y,
          col.z + col.nz * (out - lean) + tz * along,
        )
        for (let n = 0; j > 0 && n < 12 && goldenPeakHeight(point.x, point.z) > y - 0.35; n++) {
          point.x += col.nx * 0.3
          point.z += col.nz * 0.3
        }
        // 推了 3.6 还顶不出来：外面的林坡往外越升越高，这一列等于埋在坡里，不做。
        if (j > 0 && j < ROWS.length - 1 && goldenPeakHeight(point.x, point.z) > y + 0.3) col.hidden = true
        rows.push(point)
      })
      // 收口：折回到台面里 2 个单位，埋在台面以下。
      const back = RISER_WIDTH + 2.2
      const bx = col.x - col.nx * back,
        bz = col.z - col.nz * back
      rows.push(new THREE.Vector3(bx, goldenPeakHeight(bx, bz) - 0.4, bz))
      return rows
    })
    return { columns, points }
  })
  return cached
}

/** 全部岩块带顶点（测试用）。 */
export function massifBandPoints(): THREE.Vector3[] {
  return bands().flatMap((band) =>
    band.points.flatMap((rows, i) => (band.columns[i]!.hidden ? [] : rows.slice(1, ROWS.length - 1))),
  )
}

/** 概念图里的花岗岩是偏亮的沙米色，迎光面接近奶白。 */
/** 概念图的岩板是灰米色，一块块深浅不一（亮的奶白、暗的灰褐），块缝更深。 */
const PALETTE = {
  light: new THREE.Color(0xe6dcc7),
  mid: new THREE.Color(0xcbbda3),
  dark: new THREE.Color(0xa59580),
  groove: new THREE.Color(0x7a6d5d),
  moss: new THREE.Color(0x98a46a),
}

const MASSIF_GLSL = /* glsl */ `
varying vec3 gpRock;
float gpRockHash(float n) { return fract(sin(n) * 43758.5453); }
float gpRockNoise(float x) { float i = floor(x), f = fract(x); return mix(gpRockHash(i), gpRockHash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
`

export function createMassifRock(glow: AlpenglowUniforms) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  const rowCount = ROWS.length + 1
  for (const band of bands()) {
    const base = positions.length / 3
    band.points.forEach((rows, i) => {
      const col = band.columns[i]!
      rows.forEach((p, j) => {
        positions.push(p.x, p.y, p.z)
        // 每块一个色调（三档之间），板顶略亮；块缝压暗。
        const tone = col.tone
        colour
          .copy(PALETTE.dark)
          .lerp(PALETTE.mid, THREE.MathUtils.smoothstep(tone, 0, 0.5))
          .lerp(PALETTE.light, THREE.MathUtils.smoothstep(tone, 0.5, 1) * (0.6 + 0.4 * (j / rowCount)))
        if (col.groove) colour.lerp(PALETTE.groove, 0.6)
        if (j >= ROWS.length - 1) colour.lerp(PALETTE.moss, 0.35)
        colors.push(colour.r, colour.g, colour.b)
      })
    })
    for (let i = 0; i < band.points.length - 1; i++) {
      if (band.columns[i]!.hidden || band.columns[i + 1]!.hidden) continue
      for (let j = 0; j < rowCount - 1; j++) {
        const a = base + i * rowCount + j,
          b = a + 1,
          c = a + rowCount,
          d = c + 1
        // 列沿方位角递增是绕山逆时针（俯视 +x→+z），行往上：(a, b, c) 的法线朝外。
        if ((i + j) % 2) indices.push(a, b, c, b, d, c)
        else indices.push(a, b, d, a, d, c)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    flatShading: true,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 gpRock;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngpRock = (modelMatrix * vec4(position, 1.0)).xyz;',
      )
    shader.fragmentShader =
      MASSIF_GLSL +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        ${tunnelCutGlsl('gpRock', ['west'], 3.5)}
        // 竖向浅色水痕：只在直立的面上，沿方位取样，长短不一。
        vec3 faceN = normalize(cross(dFdx(gpRock), dFdy(gpRock)));
        float upright = 1.0 - smoothstep(0.5, 0.75, abs(faceN.y));
        float along = atan(gpRock.z - (${DOME.z.toFixed(1)}), gpRock.x - (${DOME.x.toFixed(1)})) * 60.0;
        float streak = pow(gpRockNoise(along * 0.45), 4.0) * smoothstep(0.3, 0.7, gpRockNoise(gpRock.y * 0.06 + along * 0.05));
        diffuseColor.rgb *= 1.0 - 0.18 * streak * upright;`,
      )
    patchAlpenglow(shader, glow, 'gpRock.y')
  }
  material.customProgramCacheKey = () => 'golden-massif-rock-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.name = '退台圆顶山 · 岩块带'
  return { mesh, geometry, material }
}

/**
 * 台面上种树的位置：每一级台面沿中线一排、外沿再一排（台面够宽时），间距 2.4～3.6，
 * 随机空掉一些；瀑布豁口与隧道口附近不种。`scale` 给树高的倍率（越往上越小一点）。
 */
export function massifLedgeSpots(): { x: number; y: number; z: number; scale: number }[] {
  const [lo, hi] = sector()
  const spots: { x: number; y: number; z: number; scale: number }[] = []
  for (let k = 0; k < TIER_RISERS.length; k++) {
    let theta = lo + 0.02
    let n = 0
    while (theta <= hi - 0.02) {
      const w = ledgeWidth(theta, k)
      const r0 = domeOutline(theta) - tierFootInset(k + 1, theta) + w
      const rows = w > 7.5 ? [0.25, 0.55, 0.82] : w > 4.2 ? [0.32, 0.72] : w > 2.2 ? [0.5] : []
      for (const f of rows) {
        n++
        if (seedUnit(k * 997 + n * 13) < 0.12) continue
        const r = r0 - w * f
        const x = DOME.x + Math.cos(theta) * r,
          z = DOME.z + Math.sin(theta) * r
        if (Math.hypot(x - WEST_PORTAL.portal[0], z - WEST_PORTAL.portal[1]) < 7) continue
        const y = goldenPeakHeight(x, z)
        // 只种在台面上（不种在岩面坡上）。
        if (Math.abs(y - tierTopY(k, theta)) > 0.6) continue
        spots.push({ x, y, z, scale: (1.05 - k * 0.06) * (0.8 + 0.4 * seedUnit(k * 31 + n)) })
      }
      theta += (1.7 + 1.0 * seedUnit(k * 53 + n)) / Math.max(r0, 8)
    }
  }
  return spots
}

/**
 * 瀑布：从第五级台面的豁口顶上，贴着几乎连成一面墙的岩面落进湖湾。返回自上而下的
 * 中线点（世界坐标）：每个高度上取岩面再往外 3。
 */
export function waterfallPath(): THREE.Vector3[] {
  const theta = FALL_BEARING
  const outline = domeOutline(theta)
  const dir = [Math.cos(theta), Math.sin(theta)] as const
  const top = tierTopY(4, theta)
  const points: THREE.Vector3[] = []
  // 豁口里墙面到墙脚的最大进深：从这里往外站。
  let outer = 0
  for (let inset = 0; inset < 40; inset += 0.25) {
    const x = DOME.x + dir[0] * (outline - inset),
      z = DOME.z + dir[1] * (outline - inset)
    if (GROUND_Y + massifRelief(x, z) >= top) {
      outer = inset
      break
    }
  }
  for (let i = 0; i <= 24; i++) {
    const y = THREE.MathUtils.lerp(top, LAKE_Y + 0.2, i / 24)
    // 越往下离墙越远（水往外抛），到第一级台面高度时已经站到墙脚外面。
    const t = i / 24
    const r = outline - outer * Math.pow(1 - t, 1.4) + 3.2
    points.push(new THREE.Vector3(DOME.x + dir[0] * r, y, DOME.z + dir[1] * r))
  }
  return points
}

/** 西隧道口门脸的位置（岩面外 0.3）。 */
export function westPortalFace(): [number, number] {
  const [nx, nz] = outwardNormal(WEST_PORTAL.portal[0], WEST_PORTAL.portal[1])
  return [WEST_PORTAL.portal[0] + nx * 0.6, WEST_PORTAL.portal[1] + nz * 0.6]
}

export { DOME }
