import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import type { CellTerrainOverride } from '../../domain/world/MapGrid'
import { wobble } from '../shared/proceduralMath'
import { createRandom } from './tidalCreeks'
import { distanceToBoardwalk } from './tidalScenery'
import { TIDAL_GRID, TRAM_X, cellCentre, dikeZ, shoreAt, tidalHeight } from './tidalTerrain'

/**
 * 岸上的植被与石头（2026-12-01 用户验收第二轮："岸边草地单调，加植被和树；草坪上弄点石头"）。
 *
 * 物种按北方海岸的真实组合挑，都耐盐耐风：
 * - **黑松**：海边防风林的主角，弯干、一层层平展的针叶垫，深冷绿；
 * - **杨树**：田边一行行的高瘦树，偏黄的亮绿，远景里给地平线竖向的节奏；
 * - **柽柳**：耐盐灌木，灰绿的羽状枝，梢头一点粉紫花穗（全场唯一的粉，用得很省）；
 * - **草丛**：鼠尾草绿的细叶，少数带黄、白小花；
 * - **石头**：浅灰花岗岩，顶面风化发亮、底面暗。
 *
 * 放在哪里——可建造的草地要留给玩家，所以 3D 植被只放在：
 * 1. 海堤后一道 8 单位宽的**防风林带**（受保护，不可建）；
 * 2. 草地上几处**石头小景**（每处半径 7 的受保护圆）；
 * 3. 格网以外：两端岬角的小山、北边远处一行行的杨树与松林。
 *
 * 配色见设计稿 §4：植被属于 30% 那一档，松是深冷绿、杨是亮黄绿，和偏灰的草坪拉开明度，
 * 但都不比盐沼的红更饱和。
 */

const PINE_GREENS = [0x3d5a3c, 0x46663f, 0x4f6f45, 0x395238] as const
const POPLAR_GREENS = [0x6f8f4a, 0x7b9a50, 0x86a356] as const
const TRUNK = 0x5b4a3c
const TAMARISK = [0x8aa07a, 0x7d9670, 0x95a985] as const
const TAMARISK_BLOOM = 0xd59ab4
const GRASS = [0x7f9a5c, 0x8ea866, 0x6e8a50] as const
const STONE = 0x9a958c

/** 按法线给顶点上明暗：顶面亮、侧面中、底面暗（体积感，不靠贴图）。 */
function shadeByNormal(geometry: THREE.BufferGeometry, hex: number, jitter: () => number) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.computeVertexNormals()
  const normal = g.getAttribute('normal')
  const base = new THREE.Color(hex)
  const colours = new Float32Array(normal.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < normal.count; i += 3) {
    // 每个三角面一个明度（面片之间有一点深浅差，像一簇簇针叶）。
    const up = (normal.getY(i) + normal.getY(i + 1) + normal.getY(i + 2)) / 3
    const shade = (up > 0.5 ? 1.12 : up < -0.3 ? 0.62 : 0.88) * (0.94 + jitter() * 0.12)
    c.copy(base).multiplyScalar(shade)
    for (let k = 0; k < 3; k++) c.toArray(colours, (i + k) * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  g.deleteAttribute('uv')
  return g
}

function placed(
  geometry: THREE.BufferGeometry,
  position: THREE.Vector3,
  scale: THREE.Vector3,
  rotation = new THREE.Euler(),
) {
  return geometry.applyMatrix4(
    new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromEuler(rotation), scale),
  )
}

function rod(
  a: THREE.Vector3,
  b: THREE.Vector3,
  r0: number,
  r1: number,
  sides: number,
): THREE.BufferGeometry {
  const direction = b.clone().sub(a)
  const g = new THREE.CylinderGeometry(r1, r0, direction.length(), sides, 1)
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      a.clone().add(b).multiplyScalar(0.5),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()),
      new THREE.Vector3(1, 1, 1),
    ),
  )
  return g
}

/** 枝叶团块：二十面体细分后按方向推拉，表面起伏，不是光溜溜的球。 */
function lumpy(detail: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail)
  const position = g.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const k =
      1 + 0.16 * wobble(x * 3 + seed, z * 3 - seed, 1.1) + 0.08 * wobble(y * 4, x * 4 + seed, 1.9)
    position.setXYZ(i, x * k, y * k, z * k)
  }
  return g
}

/** 黑松：弯干，四层平展的针叶垫左右错开。`detail` 0 是远景版。 */
function pineGeometry(detail: number): THREE.BufferGeometry {
  const random = createRandom(41 + detail)
  const parts: THREE.BufferGeometry[] = []
  const sides = detail ? 8 : 5
  const a = new THREE.Vector3(0, -0.3, 0),
    b = new THREE.Vector3(0.35, 3.1, 0.1),
    c = new THREE.Vector3(0.95, 5.6, 0.35)
  parts.push(shadeByNormal(rod(a, b, 0.34, 0.24, sides), TRUNK, random))
  parts.push(shadeByNormal(rod(b, c, 0.24, 0.12, sides), TRUNK, random))
  const pads: [x: number, y: number, z: number, w: number, h: number][] = [
    [-0.9, 3.7, 0.3, 2.3, 0.85],
    [1.6, 4.5, -0.4, 2.0, 0.8],
    [0.1, 5.5, 0.9, 1.9, 0.75],
    [1.0, 6.3, 0.2, 1.5, 0.7],
  ]
  pads.forEach(([x, y, z, w, h], i) => {
    // 枝：从干上伸到每块针叶垫底下。
    const from = b.clone().lerp(c, (y - 3.4) / 3)
    if (detail)
      parts.push(
        shadeByNormal(rod(from, new THREE.Vector3(x, y - 0.3, z), 0.09, 0.05, 5), TRUNK, random),
      )
    const pad = placed(
      lumpy(detail, i * 3.7),
      new THREE.Vector3(x, y, z),
      new THREE.Vector3(w, h, w * 0.85),
      new THREE.Euler(0, i * 1.3, 0.06),
    )
    parts.push(shadeByNormal(pad, PINE_GREENS[i % PINE_GREENS.length]!, random))
  })
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

/** 杨树：直干，两团上下叠的细长树冠。`detail` 0 是远景版。 */
function poplarGeometry(detail: number): THREE.BufferGeometry {
  const random = createRandom(53)
  const parts = [
    shadeByNormal(
      rod(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, 4.5, 0), 0.26, 0.14, detail ? 7 : 4),
      0x8a8378,
      random,
    ),
    shadeByNormal(
      placed(lumpy(detail, 2.1), new THREE.Vector3(0, 5.2, 0), new THREE.Vector3(1.35, 3.1, 1.35)),
      POPLAR_GREENS[0],
      random,
    ),
    shadeByNormal(
      placed(
        lumpy(detail, 5.3),
        new THREE.Vector3(0.1, 7.6, 0.05),
        new THREE.Vector3(0.95, 2.1, 0.95),
      ),
      POPLAR_GREENS[1],
      random,
    ),
  ]
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

/** 柽柳：几根细枝撑起一蓬羽状灰绿枝叶，梢头一点粉紫花穗。 */
function tamariskGeometry(): THREE.BufferGeometry {
  const random = createRandom(67)
  const parts: THREE.BufferGeometry[] = []
  for (let k = 0; k < 6; k++) {
    const angle = (k / 6) * Math.PI * 2 + random() * 0.5
    const lean = 0.5 + random() * 0.6
    const top = new THREE.Vector3(
      Math.cos(angle) * lean,
      1.4 + random() * 0.7,
      Math.sin(angle) * lean,
    )
    parts.push(shadeByNormal(rod(new THREE.Vector3(0, 0, 0), top, 0.06, 0.03, 4), 0x6d5a4a, random))
    const puff = placed(
      lumpy(0, k),
      top.clone().add(new THREE.Vector3(0, 0.1, 0)),
      new THREE.Vector3(0.55, 0.8, 0.55),
      new THREE.Euler(0.3 * Math.cos(angle), angle, 0.3 * Math.sin(angle)),
    )
    parts.push(shadeByNormal(puff, TAMARISK[k % TAMARISK.length]!, random))
    if (k % 2 === 0) {
      const bloom = placed(
        new THREE.OctahedronGeometry(0.22, 0),
        top.clone().add(new THREE.Vector3(Math.cos(angle) * 0.25, 0.7, Math.sin(angle) * 0.25)),
        new THREE.Vector3(0.8, 1.6, 0.8),
      )
      parts.push(shadeByNormal(bloom, TAMARISK_BLOOM, random))
    }
  }
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

/** 草丛：七片弯叶，三分之一的草丛带一朵小花。 */
function tuftGeometry(withFlower: boolean): THREE.BufferGeometry {
  const random = createRandom(withFlower ? 81 : 83)
  const positions: number[] = [],
    colours: number[] = []
  const c = new THREE.Color()
  for (let k = 0; k < 7; k++) {
    const angle = (k / 7) * Math.PI * 2 + random() * 0.6
    const length = 0.45 + random() * 0.35
    const lean = 0.25 + random() * 0.3
    const w = 0.05
    const px = Math.cos(angle + Math.PI / 2) * w,
      pz = Math.sin(angle + Math.PI / 2) * w
    const tx = Math.cos(angle) * lean,
      tz = Math.sin(angle) * lean
    c.setHex(GRASS[k % GRASS.length]!)
    const dark = c.clone().multiplyScalar(0.7)
    positions.push(-px, 0, -pz, px, 0, pz, tx, length, tz)
    for (const col of [dark, dark, c]) colours.push(col.r, col.g, col.b)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  g.computeVertexNormals()
  if (!withFlower) return g
  const flower = shadeByNormal(
    placed(
      new THREE.OctahedronGeometry(0.09, 0),
      new THREE.Vector3(0.1, 0.55, 0.05),
      new THREE.Vector3(1, 0.6, 1),
    ),
    0xf2f0e6,
    random,
  )
  const merged = mergeGeometries([g, flower])!
  g.dispose()
  flower.dispose()
  return merged
}

/** 花岗岩：细分两级、按方向推拉，底压平。 */
function boulderGeometry(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2)
  const position = g.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const k =
      1 + 0.2 * wobble(x * 1.6 + seed, z * 1.6 - seed, 1.4) + 0.07 * wobble(y * 5, x * 5, 2.3)
    position.setXYZ(i, x * k * 1.15, Math.max(-0.35, y * k * 0.7), z * k)
  }
  return shadeByNormal(g, STONE, createRandom(seed))
}

/** 草地上的石头小景：位置与半径（受保护，不可建）。避开入口一带。 */
export const LAWN_OUTCROPS: readonly { x: number; z: number; radius: number }[] = [
  { x: -142, z: -118, radius: 7 },
  { x: -98, z: -152, radius: 6 },
  { x: -56, z: -128, radius: 6 },
  { x: 34, z: -148, radius: 7 },
  { x: 72, z: -112, radius: 6 },
  { x: 118, z: -146, radius: 7 },
  { x: 152, z: -104, radius: 6 },
]

/** 防风林带：海堤顶往陆地 8 单位。 */
export const WINDBREAK_DEPTH = 8

export function inWindbreak(x: number, z: number): boolean {
  const s = shoreAt(x, z)
  return s <= 0.5 && s > -WINDBREAK_DEPTH
}

/** 草地上被林带与石头小景占用的格子，记为受保护。 */
export function floraProtectedCells(): CellTerrainOverride[] {
  const result: CellTerrainOverride[] = []
  for (let y = 0; y < TIDAL_GRID.height; y++)
    for (let x = 0; x < TIDAL_GRID.width; x++) {
      const [wx, wz] = cellCentre(x, y)
      const outcrop = LAWN_OUTCROPS.some((o) => Math.hypot(wx - o.x, wz - o.z) < o.radius)
      if (outcrop || inWindbreak(wx, wz))
        result.push({ coordinate: { x, y }, terrain: 'protected' })
    }
  return result
}

export interface FloraSpot {
  kind: 'pine' | 'pineFar' | 'poplar' | 'poplarFar' | 'tamarisk' | 'tuft' | 'flower' | 'boulder'
  x: number
  z: number
  scale: number
  yaw: number
}

export function floraSpots(): FloraSpot[] {
  const random = createRandom(1717)
  const spots: FloraSpot[] = []
  const push = (kind: FloraSpot['kind'], x: number, z: number, scale: number) => {
    const yaw = random() * Math.PI * 2
    // 小火车栈桥穿过林带：树冠离线路至少 4.2，草丛 2（先取随机数，别的树位置不动）。
    const clearance = kind === 'tuft' || kind === 'flower' ? 2 : 4.2
    if (Math.abs(x - TRAM_X) < clearance && Math.abs(z - dikeZ(TRAM_X)) < 16) return
    spots.push({ kind, x, z, scale, yaw })
  }

  // 1) 防风林带：黑松成团、团与团之间留口子，口子里是柽柳和草丛。避开栈道上堤的地方。
  for (let x = -262; x <= 262; x += 2.6 + random() * 1.4) {
    if (Math.abs(x - 22) < 7) continue
    // 离林带内缘至少留 2 单位：树所在的格子（格心最多偏 1.4）一定在受保护带里。
    const s = -1.5 - random() * (WINDBREAK_DEPTH - 4)
    const z = dikeZ(x) + s
    const grove = wobble(x, 0, 0.045) * 0.6 + wobble(x + 31, 7, 0.13) * 0.4
    if (grove > -0.05) push('pine', x, z, 0.8 + random() * 0.45)
    else if (random() < 0.7)
      push('tamarisk', x, dikeZ(x) - 1 - random() * 2.5, 0.8 + random() * 0.5)
    // 树下与林缘的草丛。
    for (let k = 0; k < 2; k++) {
      const tx = x + (random() - 0.5) * 3
      push(
        random() < 0.3 ? 'flower' : 'tuft',
        tx,
        dikeZ(tx) - 0.6 - random() * (WINDBREAK_DEPTH - 2.6),
        0.8 + random() * 0.6,
      )
    }
  }
  // 2) 石头小景：三到六块大小不一的花岗岩挤在一起，旁边一两棵树、一圈草丛。
  LAWN_OUTCROPS.forEach((o, i) => {
    const stones = 3 + (i % 4)
    for (let k = 0; k < stones; k++) {
      const a = random() * Math.PI * 2,
        r = random() * o.radius * 0.45
      push(
        'boulder',
        o.x + Math.cos(a) * r,
        o.z + Math.sin(a) * r,
        k === 0 ? 1.6 + random() * 0.7 : 0.5 + random() * 0.8,
      )
    }
    const trees = 1 + (i % 2)
    for (let k = 0; k < trees; k++) {
      const a = random() * Math.PI * 2,
        r = o.radius * (0.4 + random() * 0.3)
      push(
        i % 3 === 1 ? 'poplar' : 'pine',
        o.x + Math.cos(a) * r,
        o.z + Math.sin(a) * r,
        0.85 + random() * 0.3,
      )
    }
    if (i % 2 === 0) push('tamarisk', o.x + o.radius * 0.5, o.z - o.radius * 0.3, 0.9)
    for (let k = 0; k < 9; k++) {
      const a = random() * Math.PI * 2,
        r = (o.radius - 1.5) * (0.3 + random() * 0.7)
      push(
        random() < 0.35 ? 'flower' : 'tuft',
        o.x + Math.cos(a) * r,
        o.z + Math.sin(a) * r,
        0.8 + random() * 0.5,
      )
    }
  })
  // 3) 两端岬角的小山：松林为主，夹几棵杨树。
  for (let k = 0; k < 520 && spots.length < 2000; k++) {
    const side = random() < 0.5 ? -1 : 1
    const x = side * (186 + random() * 84)
    const z = -260 + random() * 420
    if (shoreAt(x, z) > -4) continue
    if (wobble(x, z, 0.05) < -0.2) continue
    push(
      random() < 0.18 ? 'poplarFar' : Math.abs(x) < 205 ? 'pine' : 'pineFar',
      x,
      z,
      0.8 + random() * 0.5,
    )
  }
  // 4) 北边远处：田埂上一行行的杨树（每 46 单位一行，行里有缺口），行间零星松树。
  for (let row = 0; row < 3; row++) {
    const z = -192 - row * 46 + (random() - 0.5) * 6
    for (let x = -320; x <= 320; x += 4.2 + random() * 1.5) {
      if (wobble(x, row * 50, 0.03) < -0.35) continue
      push('poplarFar', x, z + (random() - 0.5) * 1.5, 0.85 + random() * 0.3)
    }
  }
  for (let k = 0; k < 70; k++) {
    const x = -330 + random() * 660,
      z = -300 + random() * 115
    if (wobble(x, z, 0.04) < 0.1) continue
    push('pineFar', x, z, 0.8 + random() * 0.5)
  }
  return spots.filter((s) => distanceToBoardwalk(s.x, s.z) > 2.5)
}

/** 风里轻摆：只摆上半截（位移 ∝ 高度²），相位按实例位置错开。研究报告 §8 的做法。 */
function swayingMaterial(name: string, time: { value: number }, strength: number) {
  const material = new THREE.MeshStandardMaterial({
    name,
    vertexColors: true,
    roughness: 0.85,
    flatShading: true,
  })
  if (strength > 0)
    material.onBeforeCompile = (shader) => {
      shader.uniforms.tfTime = time
      shader.vertexShader =
        'uniform float tfTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            vec3 rootPos = vec3(0.0);
            #ifdef USE_INSTANCING
            rootPos = instanceMatrix[3].xyz;
            #endif
            float bend = max(transformed.y, 0.0) * max(transformed.y, 0.0) * ${strength.toFixed(4)};
            float gust = sin(tfTime * 1.1 - rootPos.x * 0.07 + rootPos.z * 0.04) * 0.7 + sin(tfTime * 2.6 + rootPos.x * 0.5) * 0.3;
            transformed.x += bend * (0.5 + gust);
            transformed.z += bend * 0.3 * gust;
          }`,
        )
    }
  material.customProgramCacheKey = () => `tidal-flora-${name}-${strength}`
  return material
}

export interface TidalFlora {
  group: THREE.Group
  update(time: number): void
  dispose(): void
}

export function createTidalFlora(): TidalFlora {
  const time = { value: 0 }
  const group = new THREE.Group()
  group.name = '岸上植被与石头'
  group.userData.sceneElementId = 'tidal-flats-flora'
  const spots = floraSpots()
  const random = createRandom(2718)
  const kinds: {
    kind: FloraSpot['kind']
    geometry: THREE.BufferGeometry
    material: THREE.MeshStandardMaterial
    tints: readonly number[]
    shadow: boolean
  }[] = [
    {
      kind: 'pine',
      geometry: pineGeometry(1),
      material: swayingMaterial('黑松', time, 0.0035),
      tints: [0xffffff, 0xf0f4ec, 0xe6ece4],
      shadow: true,
    },
    {
      kind: 'pineFar',
      geometry: pineGeometry(0),
      material: swayingMaterial('黑松远景', time, 0.0035),
      tints: [0xffffff, 0xeef2ea],
      shadow: false,
    },
    {
      kind: 'poplar',
      geometry: poplarGeometry(1),
      material: swayingMaterial('杨树', time, 0.004),
      tints: [0xffffff, 0xf4f0dc, 0xe8eee0],
      shadow: true,
    },
    {
      kind: 'poplarFar',
      geometry: poplarGeometry(0),
      material: swayingMaterial('杨树远景', time, 0.004),
      tints: [0xffffff, 0xf4f0dc, 0xe8eee0],
      shadow: false,
    },
    {
      kind: 'tamarisk',
      geometry: tamariskGeometry(),
      material: swayingMaterial('柽柳', time, 0.02),
      tints: [0xffffff, 0xeef0f2],
      shadow: true,
    },
    {
      kind: 'tuft',
      geometry: tuftGeometry(false),
      material: swayingMaterial('草丛', time, 0.08),
      tints: [0xffffff, 0xf2f4e4, 0xe4ecdc],
      shadow: false,
    },
    {
      kind: 'flower',
      geometry: tuftGeometry(true),
      material: swayingMaterial('草花', time, 0.08),
      tints: [0xffffff],
      shadow: false,
    },
    {
      kind: 'boulder',
      geometry: boulderGeometry(7),
      material: swayingMaterial('花岗岩', time, 0),
      tints: [0xffffff, 0xf4eee4, 0xe4e6e8],
      shadow: true,
    },
  ]
  for (const kind of kinds)
    if (kind.kind === 'tuft' || kind.kind === 'flower') kind.material.side = THREE.DoubleSide
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    colour = new THREE.Color(),
    UP = new THREE.Vector3(0, 1, 0)
  for (const kind of kinds) {
    const mine = spots.filter((s) => s.kind === kind.kind)
    const mesh = new THREE.InstancedMesh(kind.geometry, kind.material, mine.length)
    mesh.name = kind.material.name
    mine.forEach((s, i) => {
      q.setFromAxisAngle(UP, s.yaw)
      // 石头半埋；树种进土里一点，坡上不悬空。
      const sink = kind.kind === 'boulder' ? s.scale * 0.2 : 0.05
      const flatten = kind.kind === 'boulder' ? 0.75 + random() * 0.35 : 1
      m.compose(
        new THREE.Vector3(s.x, tidalHeight(s.x, s.z) - sink, s.z),
        q,
        new THREE.Vector3(s.scale, s.scale * flatten, s.scale),
      )
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, colour.setHex(kind.tints[Math.floor(random() * kind.tints.length)]!))
    })
    mesh.castShadow = kind.shadow
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return {
    group,
    update(t) {
      time.value = t
    },
    dispose() {
      for (const kind of kinds) {
        kind.geometry.dispose()
        kind.material.dispose()
      }
    },
  }
}
