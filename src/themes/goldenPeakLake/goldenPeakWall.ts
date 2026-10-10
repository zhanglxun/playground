import * as THREE from 'three'

import { seedUnit } from '../shared/proceduralMath'
import { type AlpenglowUniforms, patchAlpenglow } from './goldenPeakAlpenglow'
import { GROUND_Y, PROW, goldenPeakHeight, massifFootZ } from './goldenPeakLakeTerrain'

/**
 * 花岗岩巨墙（S1）：一张**独立的墙体网格**，沿墙脚线扫掠，在东端拐过墙角包住朝峡谷的东壁。
 *
 * 为什么不用高度场：高度场做垂直面会把三角形拉成细长条，一抹就是一排锯齿竖纹（G0 与
 * Codex 第一轮都栽在这里）。这里墙面是**少量大棱面**——列距约 4、行距不等，顶点各自抖一点，
 * 平直着色下每个三角形一个朝向，读成一块块斜切的岩面；再叠三样酋长岩的辨识度：
 *
 * - **船首与岩柱**：墙脚线本身在船首处凸出（地形里的 `PROW`），再在墙面上加几道竖向岩柱，
 *   墙面分成一个个斜对镜头的面，迎光背光交替；
 * - **断续的岩台**：两层，每层只在部分列上出现——上沿后退一截，台面朝上，长几棵松；
 * - **竖向黑色水渍**：着色器里按沿墙方向取样，从岩台下沿往下流。
 *
 * 墙体整体站在地形墙面前面 2 个单位左右，底边埋进碎石坡，顶边折回去埋进墙顶穹顶，
 * 所以看不到地形墙面，也看不到接缝。峡谷边的隧道口一带墙面贴回地形，留给拱桥扎进去。
 */

/** 瀑布所在的列：墙面在这里凹进一道槽，瀑布贴着槽落下。 */
export const FALL_X = -30
/** 隧道口（与拱桥、轨道共用）。 */
export const TUNNEL = { z: -92, bottom: 13.55, halfWidth: 1.65 } as const

/** 行：高度占比。成对出现的两行是岩台（下一行是台沿，上一行退后）。 */
const ROWS = [0, 0.1, 0.22, 0.34, 0.352, 0.47, 0.6, 0.612, 0.72, 0.84, 0.93, 1] as const
const LEDGES = [
  { lower: 3, upper: 4, seed: 11 },
  { lower: 6, upper: 7, seed: 29 },
] as const
const SETBACK = 1.2
/** 墙面整体站在地形墙面前面的距离。 */
const STANDOFF = 2.4

/** 南面的竖向岩柱（按 x）。船首本身由墙脚线给出，这里只加次一级的。 */
const SOUTH_RIBS = [
  { x: -122, amp: 3.2, width: 8 },
  { x: -101, amp: 4.4, width: 7 },
  { x: -80, amp: 3, width: 9 },
  { x: PROW.x - 9, amp: 2.4, width: 5 },
  { x: -13, amp: 3.6, width: 6 },
] as const
/** 东壁的竖向岩柱（按 z）。 */
const EAST_RIBS = [
  { z: -104, amp: 2.6, width: 6 },
  { z: -126, amp: 2.2, width: 7 },
] as const

const bump = (d: number, width: number) => {
  const t = d / width
  return t >= 1 ? 0 : (1 - t * t) ** 2
}

interface Column {
  /** 墙脚点与向外的水平法线。 */
  x: number
  z: number
  nx: number
  nz: number
  east: boolean
  /** 墙底、墙沿高度与墙沿相对墙脚的内收量。 */
  bottom: number
  top: number
  inset: number
  rib: number
}

/**
 * 墙沿：从墙脚沿法线往里走，墙面陡升结束（每半个单位升不到 1——墙面每步升约 5，穹顶约 0.3～0.6，
 * 船首两侧斜着走时穹顶会更陡一点）的地方。不能取往里一段的
 * 最高点——那会落到墙沿后面隆起的穹顶上，墙整体后仰、陷到地形墙面后面去。
 */
function lipOf(x: number, z: number, nx: number, nz: number): { top: number; inset: number } {
  const base = goldenPeakHeight(x, z)
  let previous = base
  for (let d = 0.5; d <= 14; d += 0.5) {
    const h = goldenPeakHeight(x - nx * d, z - nz * d)
    if (h - previous < 1 && h > base + 8) return { top: h, inset: d }
    previous = h
  }
  return { top: previous, inset: 14 }
}

function columns(): Column[] {
  const feet: { x: number; z: number; east: boolean }[] = []
  // 南面：西端在 x ≈ −132 并进西侧森林坡，往东到墙角前。
  for (let x = -124; x <= -10; x += 4.1) {
    const jx = x + (seedUnit(Math.round(x * 7)) - 0.5) * 1.4
    feet.push({ x: jx, z: massifFootZ(jx), east: false })
  }
  // 墙角：两点圆过去。
  const corner = massifFootZ(-6)
  feet.push({ x: -6.2, z: corner - 1.6, east: false })
  feet.push({ x: -3.9, z: corner - 5.2, east: true })
  // 东壁：沿峡谷往北，到墙矮下去为止。
  for (let z = corner - 9.5; z >= -146; z -= 4.1) {
    const jz = z + (seedUnit(Math.round(z * 5) + 900) - 0.5) * 1.4
    feet.push({ x: -3.6, z: jz, east: true })
  }
  const result: Column[] = []
  for (let i = 0; i < feet.length; i++) {
    const prev = feet[Math.max(0, i - 1)]!,
      next = feet[Math.min(feet.length - 1, i + 1)]!
    const tx = next.x - prev.x,
      tz = next.z - prev.z
    const length = Math.hypot(tx, tz)
    const nx = -tz / length,
      nz = tx / length
    const foot = feet[i]!
    const { top, inset } = lipOf(foot.x, foot.z, nx, nz)
    const front = goldenPeakHeight(foot.x + nx * 2, foot.z + nz * 2)
    const bottom = foot.east ? front - 1.6 : GROUND_Y + 0.3
    let rib = 0
    if (foot.east) for (const r of EAST_RIBS) rib += r.amp * bump(Math.abs(foot.z - r.z), r.width)
    else for (const r of SOUTH_RIBS) rib += r.amp * bump(Math.abs(foot.x - r.x), r.width)
    // 瀑布槽：墙面凹进去，瀑布贴着它落。
    if (!foot.east) rib -= 1.6 * bump(Math.abs(foot.x - FALL_X), 6)
    result.push({ ...foot, nx, nz, bottom, top, inset: Math.max(inset, 3), rib })
  }
  // 东壁北段矮下去之后就不再是墙。
  return result.filter((c) => c.top - c.bottom > 8)
}

/** 沿这一列的法线往里，地形升到高度 `y` 的进深：墙面每个顶点都从这里往外站，不会陷到地形后面。 */
function terrainDepthAt(col: Column, y: number): number {
  for (let d = 0; d <= col.inset; d += 0.25)
    if (goldenPeakHeight(col.x - col.nx * d, col.z - col.nz * d) >= y) return d
  return col.inset
}

/** 隧道口一带（0～1）：墙面贴回地形，不抖动，给拱桥扎进去。 */
function tunnelZone(column: Column, y: number): number {
  if (!column.east) return 0
  return bump(Math.abs(column.z - TUNNEL.z), 6) * (1 - THREE.MathUtils.smoothstep(y, 20, 26))
}

/** 岩台在这一列出不出现（0～1）：每层只在部分列上，断断续续。 */
function ledgeStrength(columnIndex: number, seed: number): number {
  const wave = Math.sin(columnIndex * 0.55 + seed) + 0.6 * Math.sin(columnIndex * 1.37 + seed * 2)
  return THREE.MathUtils.smoothstep(wave, 0.2, 0.9)
}

interface Lattice {
  cols: Column[]
  /** [列][行] 的世界坐标；最后一行是折回穹顶的收口行。 */
  points: THREE.Vector3[][]
}

let cached: Lattice | null = null

function lattice(): Lattice {
  if (cached) return cached
  const cols = columns()
  const points = cols.map((col, i) => {
    const tx = col.nz,
      tz = -col.nx
    const rows: THREE.Vector3[] = []
    let setback = 0
    ROWS.forEach((f, j) => {
      for (const ledge of LEDGES)
        if (j === ledge.upper) setback += SETBACK * ledgeStrength(i, ledge.seed)
      // 岩台高度沿墙起伏 ±1.8，不是一条水平线。
      const pair = LEDGES.find((l) => j === l.lower || j === l.upper)
      const ledgeLift = pair ? 1.8 * Math.sin(i * 0.62 + pair.seed) : 0
      const y0 = THREE.MathUtils.lerp(col.bottom, col.top + 0.4, f) + ledgeLift
      const tunnel = tunnelZone(col, y0)
      const edgeRow = j === 0 || j === ROWS.length - 1
      const seed = i * 97 + j * 13
      const jitter = (1 - tunnel) * (edgeRow ? 0.25 : 1)
      const out = THREE.MathUtils.lerp(
        Math.max(0.5, STANDOFF + col.rib * (1 - 0.2 * f) - setback) +
          (seedUnit(seed) - 0.5) * (1.6 + 1.4 * f) * jitter,
        0.25,
        tunnel,
      )
      const lean = terrainDepthAt(col, y0)
      const along = (seedUnit(seed + 5) - 0.5) * 1.6 * jitter
      // 岩台那两行只在岩台真的出现的列上保持齐平；岩台断掉的地方照常抖动，读不出一条横线。
      const flat = pair ? ledgeStrength(i, pair.seed) : 0
      const y = y0 + (seedUnit(seed + 9) - 0.5) * 2.2 * jitter * (1 - flat)
      const point = new THREE.Vector3(
        col.x + col.nx * (out - lean) + tx * along,
        y,
        col.z + col.nz * (out - lean) + tz * along,
      )
      // 抖动之后再兜一次底：顶点若被地形顶穿（高出 y − 0.4），沿法线往外推到露出来为止。
      // 底行本来就该埋在碎石坡里，不推。
      for (let k = 0; j > 0 && k < 40 && goldenPeakHeight(point.x, point.z) > y - 0.4; k++) {
        point.x += col.nx * 0.3
        point.z += col.nz * 0.3
      }
      rows.push(point)
    })
    // 收口行：折回墙沿后面 3 个单位，埋进穹顶表面以下。
    const bx = col.x - col.nx * (col.inset + 3),
      bz = col.z - col.nz * (col.inset + 3)
    rows.push(new THREE.Vector3(bx, goldenPeakHeight(bx, bz) - 0.5, bz))
    return rows
  })
  cached = { cols, points }
  return cached
}

/** 岩台上种树的位置（台面中线，世界坐标）。 */
export function graniteLedgeSpots(): THREE.Vector3[] {
  const { cols, points } = lattice()
  const spots: THREE.Vector3[] = []
  cols.forEach((_col, i) => {
    if (i === cols.length - 1) return
    for (const ledge of LEDGES) {
      if (ledgeStrength(i, ledge.seed) < 0.6) continue
      const lower = points[i]![ledge.lower]!,
        upper = points[i]![ledge.upper]!
      if (seedUnit(i * 3 + ledge.seed) < 0.35) continue
      spots.push(lower.clone().lerp(upper, 0.55).add(new THREE.Vector3(0, 0.1, 0)))
    }
  })
  return spots
}

/** 瀑布所在列上，某高度处墙面的世界 z（瀑布带贴着它）。 */
export function wallFaceZAt(y: number): number {
  const { cols, points } = lattice()
  let best = 0
  cols.forEach((c, i) => {
    if (!c.east && Math.abs(c.x - FALL_X) < Math.abs(cols[best]!.x - FALL_X)) best = i
  })
  const rows = points[best]!.slice(0, ROWS.length)
  for (let j = 0; j < rows.length - 1; j++)
    if (y <= rows[j + 1]!.y || j === rows.length - 2) {
      const t = THREE.MathUtils.clamp((y - rows[j]!.y) / (rows[j + 1]!.y - rows[j]!.y), 0, 1)
      return THREE.MathUtils.lerp(rows[j]!.z, rows[j + 1]!.z, t)
    }
  return rows[0]!.z
}

/** 东壁在隧道口那一列的墙面 x（隧道门脸贴着它）。 */
export function tunnelFaceX(y: number): number {
  const { cols, points } = lattice()
  let best = -1
  cols.forEach((c, i) => {
    if (c.east && (best < 0 || Math.abs(c.z - TUNNEL.z) < Math.abs(cols[best]!.z - TUNNEL.z)))
      best = i
  })
  const rows = points[best]!
  for (let j = 0; j < ROWS.length - 1; j++)
    if (y <= rows[j + 1]!.y) {
      const t = THREE.MathUtils.clamp((y - rows[j]!.y) / (rows[j + 1]!.y - rows[j]!.y), 0, 1)
      return THREE.MathUtils.lerp(rows[j]!.x, rows[j + 1]!.x, t)
    }
  return rows[0]!.x
}

const COLOURS = {
  granite: new THREE.Color(0xcdc8bc),
  dusty: new THREE.Color(0xa29d92),
  moss: new THREE.Color(0x7f8a6c),
  forest: new THREE.Color(0x5f7a4e),
}

/** 墙面着色：竖向黑色水渍 + 大块浅色剥落面。世界坐标取样，不依赖 UV。 */
const WALL_GLSL = /* glsl */ `
varying vec3 gpWall;
float gpHash(float n) { return fract(sin(n) * 43758.5453); }
float gpNoise1(float x) { float i = floor(x), f = fract(x); return mix(gpHash(i), gpHash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
float gpNoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  float a = gpHash(dot(i, vec2(1.0, 57.0))), b = gpHash(dot(i + vec2(1.0, 0.0), vec2(1.0, 57.0)));
  float c = gpHash(dot(i + vec2(0.0, 1.0), vec2(1.0, 57.0))), d = gpHash(dot(i + vec2(1.0, 1.0), vec2(1.0, 57.0)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`

export function createGraniteWall(glow: AlpenglowUniforms) {
  const { cols, points } = lattice()
  const rowCount = ROWS.length + 1
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  cols.forEach((col, i) => {
    points[i]!.forEach((p, j) => {
      positions.push(p.x, p.y, p.z)
      const f = j < ROWS.length ? ROWS[j]! : 1
      const tone = 0.9 + 0.18 * seedUnit(i * 41 + j * 17)
      colour.copy(COLOURS.granite).multiplyScalar(tone * (0.88 + 0.12 * Math.min(col.rib / 4, 1)))
      colour.lerp(COLOURS.dusty, 1 - THREE.MathUtils.smoothstep(f, 0.02, 0.18))
      if (LEDGES.some((l) => j === l.upper) && ledgeStrength(i, LEDGES.find((l) => l.upper === j)!.seed) > 0.5)
        colour.lerp(COLOURS.moss, 0.45)
      if (j === ROWS.length) colour.copy(COLOURS.forest)
      colors.push(colour.r, colour.g, colour.b)
    })
  })
  for (let i = 0; i < cols.length - 1; i++)
    for (let j = 0; j < rowCount - 1; j++) {
      const a = i * rowCount + j,
        b = a + 1,
        c = a + rowCount,
        d = c + 1
      // 对角线交替，棱面不朝一个方向倒。
      if ((i + j) % 2) indices.push(a, c, b, b, c, d)
      else indices.push(a, c, d, a, d, b)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    flatShading: true,
    // 单面：双面材质在阴影贴图里自遮挡，岩柱侧面会出一层细密的斜纹（shadow acne）。
    side: THREE.FrontSide,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 gpWall;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngpWall = (modelMatrix * vec4(position, 1.0)).xyz;',
      )
    shader.fragmentShader =
      WALL_GLSL +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // 隧道口：墙面在洞口处开孔，拱桥的轨道从这里钻进去。
        float roof = ${(TUNNEL.bottom + 2.75).toFixed(2)} + sqrt(max(0.0, ${(TUNNEL.halfWidth ** 2).toFixed(4)} - pow(gpWall.z - (${TUNNEL.z.toFixed(1)}), 2.0)));
        if (gpWall.x > -15.0 && gpWall.x < 2.0 && abs(gpWall.z - (${TUNNEL.z.toFixed(1)})) < ${TUNNEL.halfWidth.toFixed(2)} && gpWall.y > ${TUNNEL.bottom.toFixed(2)} && gpWall.y < roof) discard;
        vec3 faceN = normalize(cross(dFdx(gpWall), dFdy(gpWall)));
        // 沿墙方向：南面用 x，东壁用 z。
        float along = mix(gpWall.x, -gpWall.z, step(0.7, abs(faceN.x)));
        float upright = 1.0 - smoothstep(0.55, 0.8, abs(faceN.y));
        // 竖向黑色水渍：沿墙几档频率叠出疏密，竖向长短不一，越往下越淡。
        float streak = pow(gpNoise1(along * 0.42), 3.0) * 0.65 + pow(gpNoise1(along * 1.35 + 7.0), 5.0) * 0.5;
        float run = smoothstep(0.25, 0.75, gpNoise2(vec2(along * 0.18, gpWall.y * 0.035)));
        float fade = smoothstep(${GROUND_Y + 8}.0, ${GROUND_Y + 30}.0, gpWall.y);
        diffuseColor.rgb *= 1.0 - 0.42 * clamp(streak * run * fade, 0.0, 1.0) * upright;
        // 片状剥落：几块偏亮、边缘利落的浅色面。
        float sheet = smoothstep(0.66, 0.7, gpNoise2(vec2(along * 0.07, gpWall.y * 0.05) + 3.0));
        diffuseColor.rgb *= 1.0 + 0.12 * sheet * upright;`,
      )
    patchAlpenglow(shader, glow, 'gpWall.y')
  }
  material.customProgramCacheKey = () => 'golden-granite-wall-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.name = '花岗岩巨墙 · 墙面'
  return { mesh, geometry, material }
}
