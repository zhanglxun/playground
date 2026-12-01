import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import type { ThemeBookEntry, ThemeFind, ThemeInteractable } from '../shared/themeInteractable'
import { createRandom, sampleField } from './tidalCreeks'
import { exposedFor, type TideState } from './tidalTide'
import {
  HIGH_TIDE,
  ISLET,
  creekCarve,
  dikeZ,
  flatU,
  marshEnd,
  tidalCreeks,
  tidalHeight,
  zoneWeights,
} from './tidalTerrain'

/**
 * 赶海（T6）：退潮以后，泥滩、沙脊、小岛潮池里冒出可以点的小东西，点一下收进「赶海图鉴」。
 *
 * - **跟着潮水走**：每样东西只在它那块地露出水面以后才出现；小章鱼要等到最低潮、小岛潮池
 *   完全露出来才有；漂流瓶躺在最高潮留下的那条漂积线上。涨潮淹过去就看不见了。
 * - **每一潮换一批**：每过一次满潮，从候选点里重新挑一批（确定性随机，按"第几潮"做种子）。
 * - **引导不靠读字**：每样东西脚下有一圈缓缓呼吸的浅色光环，孩子一眼就知道"那儿能点"。
 *
 * 设计见 `docs/design/specs/潮汐滩涂-场景设计.md` §10。
 */

export type ForageSpecies =
  'clam' | 'hermit' | 'starfish' | 'anemone' | 'octopus' | 'mudskipper' | 'seaglass' | 'bottle'

export const TIDE_BOOK: readonly (ThemeBookEntry & { id: ForageSpecies })[] = [
  {
    id: 'clam',
    name: '花蛤',
    emoji: '🐚',
    rarity: 'common',
    whereToFind: '靠岸那半边泥滩，退潮就有',
    fact: '花蛤用一条"脚"钻进泥里，退潮时只露出两个小孔喝水。',
  },
  {
    id: 'hermit',
    name: '寄居蟹',
    emoji: '🦀',
    rarity: 'common',
    whereToFind: '外面那几道浅色沙脊上',
    fact: '寄居蟹背着捡来的螺壳当房子，长大了就换一个更大的。',
  },
  {
    id: 'starfish',
    name: '海星',
    emoji: '⭐',
    rarity: 'uncommon',
    whereToFind: '沙脊上，或者小岛脚下的礁石边',
    fact: '海星断了一条腕还能再长出来。',
  },
  {
    id: 'anemone',
    name: '海葵',
    emoji: '🌸',
    rarity: 'uncommon',
    whereToFind: '小岛脚下的潮池里',
    fact: '海葵看起来像花，其实是动物，触手会轻轻抓住路过的小虾。',
  },
  {
    id: 'octopus',
    name: '小章鱼',
    emoji: '🐙',
    rarity: 'rare',
    whereToFind: '最低潮的时候，去小岛最外面的潮池看看',
    fact: '小章鱼会变颜色，躲在石头缝里几乎看不出来。',
  },
  {
    id: 'mudskipper',
    name: '弹涂鱼',
    emoji: '🐟',
    rarity: 'uncommon',
    whereToFind: '潮沟边的湿泥上',
    fact: '弹涂鱼能离开水在泥上跳，眼睛长在头顶，像一对小潜望镜。',
  },
  {
    id: 'seaglass',
    name: '海玻璃',
    emoji: '💎',
    rarity: 'uncommon',
    whereToFind: '沙脊上，被海浪磨得圆圆的',
    fact: '碎玻璃在海里滚上很多年，边角磨圆、表面变成磨砂的，就成了海玻璃。',
  },
  {
    id: 'bottle',
    name: '漂流瓶',
    emoji: '🍾',
    rarity: 'rare',
    whereToFind: '最高潮留下的那条深色漂积线上',
    fact: '漂流瓶可以在海上漂好几年，被冲上很远很远的海滩。',
  },
]

/** 每一潮各挑几个。 */
const PER_TIDE: Record<ForageSpecies, number> = {
  clam: 4,
  hermit: 3,
  starfish: 2,
  anemone: 2,
  octopus: 1,
  mudskipper: 2,
  seaglass: 2,
  bottle: 1,
}

export interface ForageSpot {
  species: ForageSpecies
  x: number
  z: number
  y: number
  /** 这个点可见时潮位必须低于它。 */
  maxLevel: number
}

function isletDistance(x: number, z: number) {
  return Math.hypot(x - ISLET.x, z - ISLET.z)
}

/** 每种东西的候选点（确定性）。 */
export function forageSpots(): ForageSpot[] {
  const random = createRandom(4321)
  const { field } = tidalCreeks()
  const spots: ForageSpot[] = []
  const want: Record<ForageSpecies, number> = {
    clam: 16,
    hermit: 12,
    starfish: 10,
    anemone: 8,
    octopus: 6,
    mudskipper: 10,
    seaglass: 10,
    bottle: 8,
  }
  const accept = (species: ForageSpecies, x: number, z: number): ForageSpot | null => {
    const y = tidalHeight(x, z)
    const w = zoneWeights(x, z)
    const u = flatU(x, z)
    const carve = creekCarve(x, z)
    const shelf = isletDistance(x, z)
    switch (species) {
      case 'clam':
        return w.mud > 0.9 && u > 0.06 && u < 0.45 && carve < 0.02
          ? { species, x, z, y, maxLevel: y - 0.04 }
          : null
      case 'hermit':
      case 'seaglass':
        return w.sand > 0.7 && carve < 0.02 ? { species, x, z, y, maxLevel: y - 0.04 } : null
      case 'starfish':
        return (w.sand > 0.7 && carve < 0.02) ||
          (w.rock > 0.5 && shelf > ISLET.radius + 2 && y < 0.6)
          ? { species, x, z, y, maxLevel: y - 0.04 }
          : null
      case 'anemone':
        return w.rock > 0.5 && shelf > ISLET.radius + 3 && y < 0.7
          ? { species, x, z, y, maxLevel: y - 0.08 }
          : null
      case 'octopus':
        // 最外圈、最低的潮池：潮位要比它再低 0.3 才露出来。
        return w.rock > 0.3 && shelf > ISLET.shelf - 4 && y < 0.45
          ? { species, x, z, y, maxLevel: y - 0.3 }
          : null
      case 'mudskipper': {
        const bank = sampleField(field, field.bank, x, z)
        return w.mud > 0.8 && bank > 0.45 && carve < 0.03 && u > 0.08 && u < 0.6
          ? { species, x, z, y, maxLevel: y - 0.03 }
          : null
      }
      case 'bottle':
        // 漂积线：最高潮位那一圈；潮位退下去一点它就露出来了。
        return w.mud + w.sand > 0.8 && Math.abs(y - HIGH_TIDE - 0.02) < 0.05 && carve < 0.02
          ? { species, x, z, y, maxLevel: HIGH_TIDE - 0.15 }
          : null
    }
  }
  for (const species of Object.keys(want) as ForageSpecies[]) {
    let found = 0
    for (let tries = 0; tries < 20000 && found < want[species]; tries++) {
      let x: number, z: number
      if (
        species === 'anemone' ||
        species === 'octopus' ||
        (species === 'starfish' && random() < 0.4)
      ) {
        const a = random() * Math.PI * 2,
          r = ISLET.radius + 2 + random() * (ISLET.shelf - ISLET.radius)
        x = ISLET.x + Math.cos(a) * r
        z = ISLET.z + Math.sin(a) * r
      } else {
        x = -165 + random() * 330
        // 在盐沼外缘到外海之间撒。
        z = dikeZ(x) + marshEnd(x) - 2 + random() * 130
      }
      const spot = accept(species, x, z)
      // 同种之间至少隔 6 单位，不挤成一堆。
      if (!spot || spots.some((s) => s.species === species && Math.hypot(s.x - x, s.z - z) < 6))
        continue
      spots.push(spot)
      found++
    }
  }
  return spots
}

// —— 模型：每样东西一个小低模，顶点色，脚底在原点，约 0.8～1 单位大（远景也看得见） ——

function tint(
  geometry: THREE.BufferGeometry,
  hex: number,
  matrix?: THREE.Matrix4,
): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  if (matrix) g.applyMatrix4(matrix)
  g.deleteAttribute('uv')
  const c = new THREE.Color(hex)
  const colours = new Float32Array(g.getAttribute('position').count * 3)
  for (let i = 0; i < colours.length; i += 3) c.toArray(colours, i)
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return g
}
const T = (
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  s: [number, number, number] = [1, 1, 1],
) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(...s),
  )
const merge = (parts: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  g.computeVertexNormals()
  return g
}

function starShape(points: number, outer: number, inner: number) {
  const shape = new THREE.Shape()
  for (let i = 0; i <= points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2
    const r = i % 2 === 0 ? outer : inner
    const x = Math.cos(a) * r,
      y = Math.sin(a) * r
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  return shape
}

export function speciesGeometry(species: ForageSpecies): THREE.BufferGeometry {
  switch (species) {
    case 'clam': {
      // 两瓣贝壳半开，一圈深色生长纹。
      const half = new THREE.SphereGeometry(0.42, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2)
      return merge([
        tint(half.clone(), 0xe9dcc4, T(0, 0.02, 0, 0, 0, 0, [1, 0.42, 0.78])),
        tint(half, 0xd8c3a0, T(0, 0.04, -0.06, -0.55, 0, 0, [0.96, 0.4, 0.74])),
        tint(
          new THREE.TorusGeometry(0.36, 0.025, 4, 16),
          0x9b7a58,
          T(0, 0.05, 0, Math.PI / 2, 0, 0, [1, 0.78, 1]),
        ),
      ])
    }
    case 'hermit': {
      const shell = new THREE.ConeGeometry(0.32, 0.7, 9)
      return merge([
        tint(shell, 0xd9b48a, T(0, 0.3, -0.05, -1.2, 0.3, 0)),
        tint(new THREE.TorusGeometry(0.22, 0.05, 4, 12), 0xb5875e, T(0, 0.26, 0.14, 0.2, 0, 0)),
        tint(new THREE.BoxGeometry(0.34, 0.16, 0.22), 0xc8553a, T(0, 0.12, 0.32)),
        tint(new THREE.BoxGeometry(0.14, 0.1, 0.16), 0xd8664a, T(0.2, 0.14, 0.46, 0, 0.3, 0)),
        tint(new THREE.BoxGeometry(0.1, 0.08, 0.12), 0xd8664a, T(-0.16, 0.12, 0.44)),
      ])
    }
    case 'starfish': {
      const star = new THREE.ExtrudeGeometry(starShape(5, 0.55, 0.2), {
        depth: 0.08,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 1,
      })
      return merge([tint(star, 0xe07a3a, T(0, 0.04, 0, -Math.PI / 2, 0, 0))])
    }
    case 'anemone': {
      const parts = [
        tint(new THREE.CylinderGeometry(0.26, 0.32, 0.28, 10), 0x5f8f6a, T(0, 0.14, 0)),
      ]
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        parts.push(
          tint(
            new THREE.ConeGeometry(0.05, 0.36, 4),
            0xe58aa6,
            T(
              Math.cos(a) * 0.22,
              0.42,
              Math.sin(a) * 0.22,
              Math.sin(a) * 0.5,
              0,
              -Math.cos(a) * 0.5,
            ),
          ),
        )
      }
      parts.push(tint(new THREE.SphereGeometry(0.12, 8, 4), 0xf3c1cf, T(0, 0.3, 0)))
      return merge(parts)
    }
    case 'octopus': {
      const parts = [
        tint(new THREE.SphereGeometry(0.3, 10, 7), 0xb04a5c, T(0, 0.3, 0, 0, 0, 0, [1, 1.15, 1])),
      ]
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2
        parts.push(
          tint(
            new THREE.CylinderGeometry(0.05, 0.08, 0.6, 5),
            0xc05a6a,
            T(
              Math.cos(a) * 0.32,
              0.06,
              Math.sin(a) * 0.32,
              Math.sin(a) * 1.35,
              0,
              -Math.cos(a) * 1.35,
            ),
          ),
        )
      }
      for (const dx of [-0.12, 0.12])
        parts.push(tint(new THREE.SphereGeometry(0.06, 6, 4), 0xf4f1ea, T(dx, 0.36, 0.26)))
      return merge(parts)
    }
    case 'mudskipper': {
      const body = new THREE.SphereGeometry(0.2, 10, 6)
      return merge([
        tint(body, 0x7d7262, T(0, 0.14, 0, 0, 0, 0, [0.9, 0.7, 2.4])),
        tint(
          new THREE.ConeGeometry(0.16, 0.3, 4),
          0x6a604f,
          T(0, 0.14, -0.58, -Math.PI / 2, 0, 0, [1, 1, 0.3]),
        ),
        tint(new THREE.SphereGeometry(0.07, 6, 4), 0x2c2a28, T(-0.07, 0.28, 0.3)),
        tint(new THREE.SphereGeometry(0.07, 6, 4), 0x2c2a28, T(0.07, 0.28, 0.3)),
        tint(new THREE.BoxGeometry(0.04, 0.2, 0.18), 0x9cc4d8, T(0, 0.3, -0.05)),
      ])
    }
    case 'seaglass': {
      const g = new THREE.IcosahedronGeometry(0.28, 1)
      return merge([
        tint(g, 0x7fd1c0, T(0, 0.12, 0, 0, 0, 0, [1.2, 0.55, 0.9])),
        tint(
          new THREE.IcosahedronGeometry(0.18, 1),
          0xa9c7e8,
          T(0.36, 0.08, 0.12, 0, 0, 0, [1.1, 0.5, 0.9]),
        ),
      ])
    }
    case 'bottle': {
      return merge([
        tint(
          new THREE.CylinderGeometry(0.2, 0.2, 0.7, 10),
          0x4f9a6e,
          T(0, 0.2, 0, Math.PI / 2, 0, 0.15),
        ),
        tint(
          new THREE.CylinderGeometry(0.08, 0.17, 0.22, 10),
          0x4f9a6e,
          T(0.06, 0.2, 0.44, Math.PI / 2, 0, 0.15),
        ),
        tint(
          new THREE.CylinderGeometry(0.07, 0.07, 0.12, 6),
          0xb38b5a,
          T(0.08, 0.2, 0.59, Math.PI / 2, 0, 0.15),
        ),
        tint(
          new THREE.CylinderGeometry(0.1, 0.1, 0.42, 8),
          0xf3eedf,
          T(0, 0.2, 0.02, Math.PI / 2, 0, 0.15),
        ),
      ])
    }
  }
}

interface LiveItem {
  id: string
  spot: ForageSpot
  index: number
  yaw: number
  phase: number
  /** 收下以后的动画时间（秒），null = 还在地上。 */
  collectedAt: number | null
}

export interface TidalForaging extends ThemeInteractable {
  group: THREE.Group
  update(state: TideState, time: number): void
  dispose(): void
  /** 测试用：现在地上看得见的东西。 */
  visibleItems(): { id: string; species: ForageSpecies; x: number; y: number; z: number }[]
}

const PICK_RADIUS = 2.2

export function createTidalForaging(): TidalForaging {
  const group = new THREE.Group()
  group.name = '赶海'
  group.userData.sceneElementId = 'tidal-flats-foraging'
  const spots = forageSpots()
  const material = new THREE.MeshStandardMaterial({
    name: '赶海小物',
    vertexColors: true,
    roughness: 0.55,
  })
  const meshes = new Map<ForageSpecies, THREE.InstancedMesh>()
  for (const entry of TIDE_BOOK) {
    const max = PER_TIDE[entry.id]
    const mesh = new THREE.InstancedMesh(speciesGeometry(entry.id), material, max)
    mesh.name = `赶海 · ${entry.name}`
    mesh.castShadow = true
    mesh.frustumCulled = false
    mesh.count = 0
    meshes.set(entry.id, mesh)
    group.add(mesh)
  }
  // 提示光环：一圈很细的暖白环，缓缓呼吸。
  const ringGeometry = new THREE.RingGeometry(1.05, 1.25, 28)
  ringGeometry.rotateX(-Math.PI / 2)
  const ringMaterial = new THREE.MeshBasicMaterial({
    name: '赶海光环',
    color: 0xfff4d6,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  })
  const totalMax = Object.values(PER_TIDE).reduce((a, b) => a + b, 0)
  const rings = new THREE.InstancedMesh(ringGeometry, ringMaterial, totalMax)
  rings.name = '赶海光环'
  rings.renderOrder = 4
  rings.frustumCulled = false
  rings.count = 0
  group.add(rings)

  let tideCycle = -1
  let lastTheta = 0
  let live: LiveItem[] = []
  let visible: LiveItem[] = []
  let currentTime = 0

  const reroll = (cycle: number) => {
    const random = createRandom(9000 + cycle * 7919)
    live = []
    for (const entry of TIDE_BOOK) {
      const pool = spots.filter((s) => s.species === entry.id)
      const chosen = new Set<number>()
      while (chosen.size < Math.min(PER_TIDE[entry.id], pool.length))
        chosen.add(Math.floor(random() * pool.length))
      ;[...chosen].forEach((k, index) =>
        live.push({
          id: `${cycle}:${entry.id}:${k}`,
          spot: pool[k]!,
          index,
          yaw: random() * Math.PI * 2,
          phase: random() * 10,
          collectedAt: null,
        }),
      )
    }
  }

  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler(),
    p = new THREE.Vector3(),
    s = new THREE.Vector3()
  const point = new THREE.Vector3()

  return {
    group,
    collectionId: 'tideflat',
    bookTitle: '赶海图鉴',
    entries: TIDE_BOOK,
    metricPrefix: 'tideflat',
    update(state, time) {
      currentTime = time
      // 每过一次满潮（潮相从 2π 绕回 0；潮相只会往前走，变小就是绕回了）换一批。
      if (tideCycle < 0) {
        tideCycle = Math.floor(time / 1e6)
        reroll(tideCycle)
      } else if (state.theta < lastTheta - 1e-6) {
        tideCycle += 1
        reroll(tideCycle)
      }
      lastTheta = state.theta
      visible = []
      const counts = new Map<ForageSpecies, number>()
      let ringCount = 0
      for (const item of live) {
        const { spot } = item
        const age = item.collectedAt === null ? -1 : time - item.collectedAt
        if (age > 0.7) continue
        // 露出来以后一小会儿才"冒出来"（泥里的东西要等水退干净）。
        const out =
          state.level < spot.maxLevel &&
          (spot.species === 'bottle' || exposedFor(spot.y, state.theta) > 0.04)
        if (!out && item.collectedAt === null) continue
        const mesh = meshes.get(spot.species)!
        const k = counts.get(spot.species) ?? 0
        counts.set(spot.species, k + 1)
        let lift = 0,
          scale = 1
        if (age >= 0) {
          // 收下：往上一跳、转一圈、缩小消失。
          const t = age / 0.7
          lift = Math.sin(t * Math.PI) * 1.4 + t * 0.6
          scale = 1 - t * t
        }
        const wiggle =
          spot.species === 'mudskipper'
            ? Math.max(0, Math.sin(time * 2.2 + item.phase)) ** 8 * 0.35
            : spot.species === 'hermit'
              ? Math.sin(time * 0.6 + item.phase) * 0.05
              : 0
        e.set(0, item.yaw + (age >= 0 ? age * 9 : Math.sin(time * 0.4 + item.phase) * 0.15), 0)
        q.setFromEuler(e)
        p.set(spot.x, spot.y + lift + wiggle, spot.z)
        s.setScalar(1.15 * scale)
        m.compose(p, q, s)
        mesh.setMatrixAt(k, m)
        if (item.collectedAt === null) {
          visible.push(item)
          const breathe = 1 + 0.18 * Math.sin(time * 2.4 + item.phase)
          s.set(breathe, 1, breathe)
          p.set(spot.x, spot.y + 0.04, spot.z)
          m.compose(p, q.identity(), s)
          rings.setMatrixAt(ringCount++, m)
        }
      }
      for (const [species, mesh] of meshes) {
        mesh.count = counts.get(species) ?? 0
        mesh.instanceMatrix.needsUpdate = true
      }
      rings.count = ringCount
      rings.instanceMatrix.needsUpdate = true
      ringMaterial.opacity = 0.5 + 0.2 * Math.sin(time * 2.4)
    },
    pick(ray) {
      let best: LiveItem | null = null
      let bestDistance = PICK_RADIUS
      for (const item of visible) {
        point.set(item.spot.x, item.spot.y + 0.2, item.spot.z)
        const d = ray.distanceToPoint(point)
        if (d < bestDistance) {
          bestDistance = d
          best = item
        }
      }
      return best?.id ?? null
    },
    collect(id): ThemeFind | null {
      const item = live.find((i) => i.id === id && i.collectedAt === null)
      if (!item) return null
      item.collectedAt = currentTime
      visible = visible.filter((v) => v !== item)
      const entry = TIDE_BOOK.find((b) => b.id === item.spot.species)!
      return { id, entryId: entry.id, name: entry.name, emoji: entry.emoji }
    },
    visibleItems: () =>
      visible.map((i) => ({
        id: i.id,
        species: i.spot.species,
        x: i.spot.x,
        y: i.spot.y,
        z: i.spot.z,
      })),
    dispose() {
      for (const mesh of meshes.values()) mesh.geometry.dispose()
      material.dispose()
      ringGeometry.dispose()
      ringMaterial.dispose()
    },
  }
}
