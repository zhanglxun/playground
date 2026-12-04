import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import type {
  ThemeBookEntry,
  ThemeBookGroup,
  ThemeFind,
  ThemeInteractable,
} from '../shared/themeInteractable'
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
  | 'clam'
  | 'razor'
  | 'fiddler'
  | 'mudskipper'
  | 'horseshoe'
  | 'hermit'
  | 'soldier'
  | 'whelk'
  | 'starfish'
  | 'oyster'
  | 'anemone'
  | 'urchin'
  | 'octopus'
  | 'seaglass'
  | 'bottle'
  | 'float'

/**
 * 图鉴按「去哪儿找」分四类（和珊瑚群岛按水域分页同一个思路）：左边目录点进去，顶上一句
 * 那块地长什么样，孩子照着颜色去找。
 */
export const TIDE_BOOK_GROUPS: readonly ThemeBookGroup[] = [
  {
    label: '泥滩上',
    icon: '🟫',
    guide: '靠岸那一大片灰褐色的湿泥，潮水一退就露出来；潮沟两边最热闹。',
  },
  {
    label: '沙脊上',
    icon: '🏖️',
    guide: '泥滩外面几道浅黄色的沙脊，要等潮水再退远一些才露出来。',
  },
  {
    label: '小岛潮池',
    icon: '🪸',
    guide: '灯塔小岛脚下那一圈礁石和小水洼，越到最低潮露得越多。',
  },
  {
    label: '海边拾遗',
    icon: '🧺',
    guide: '海浪冲上岸的小东西：最高潮留下的那条深色漂积线上、沙脊上都有。',
  },
]

export const TIDE_BOOK: readonly (ThemeBookEntry & { id: ForageSpecies })[] = [
  // —— 泥滩上 ——
  {
    id: 'clam',
    group: '泥滩上',
    name: '花蛤',
    emoji: '🐚',
    rarity: 'common',
    whereToFind: '靠岸那半边泥滩，退潮就有',
    fact: '花蛤用一条"脚"钻进泥里，退潮时只露出两个小孔喝水。',
  },
  {
    id: 'razor',
    group: '泥滩上',
    name: '竹蛏',
    emoji: '🥢',
    rarity: 'common',
    whereToFind: '泥滩中间，找泥上成对的小孔',
    fact: '竹蛏又细又长，像一截小竹筒；一受惊就飞快地缩回泥里。',
  },
  {
    id: 'fiddler',
    group: '泥滩上',
    name: '招潮蟹',
    emoji: '🦀',
    rarity: 'common',
    whereToFind: '盐沼边上的软泥里，挨着红色的碱蓬',
    fact: '招潮蟹爸爸有一只特别大的钳子，退潮时一下一下地挥，像在招呼潮水回来。',
  },
  {
    id: 'mudskipper',
    group: '泥滩上',
    name: '弹涂鱼',
    emoji: '🐟',
    rarity: 'uncommon',
    whereToFind: '潮沟边的湿泥上',
    fact: '弹涂鱼能离开水在泥上跳，眼睛长在头顶，像一对小潜望镜。',
  },
  {
    id: 'horseshoe',
    group: '泥滩上',
    name: '鲎',
    emoji: '🛡️',
    rarity: 'rare',
    whereToFind: '潮水退得很低时，泥滩最外面',
    fact: '鲎在地球上生活了四亿多年，比恐龙还早，血是蓝色的。它是保护动物，看一看、记进图鉴就好。',
  },
  // —— 沙脊上 ——
  {
    id: 'hermit',
    group: '沙脊上',
    name: '寄居蟹',
    emoji: '🦀',
    rarity: 'common',
    whereToFind: '外面那几道浅色沙脊上',
    fact: '寄居蟹背着捡来的螺壳当房子，长大了就换一个更大的。',
  },
  {
    id: 'soldier',
    group: '沙脊上',
    name: '和尚蟹',
    emoji: '🫐',
    rarity: 'common',
    whereToFind: '沙脊上，常常好几只凑在一起',
    fact: '和尚蟹圆滚滚、蓝紫色，像一颗颗小蓝莓；别的螃蟹横着爬，它们却是往前走。',
  },
  {
    id: 'whelk',
    group: '沙脊上',
    name: '香螺',
    emoji: '🐌',
    rarity: 'uncommon',
    whereToFind: '沙脊上，壳尖朝天',
    fact: '香螺的壳一圈圈往上旋；捡个空壳贴在耳边，好像能听见大海的声音。',
  },
  {
    id: 'starfish',
    group: '沙脊上',
    name: '海星',
    emoji: '⭐',
    rarity: 'uncommon',
    whereToFind: '沙脊上，或者小岛脚下的礁石边',
    fact: '海星断了一条腕还能再长出来。',
  },
  // —— 小岛潮池 ——
  {
    id: 'oyster',
    group: '小岛潮池',
    name: '牡蛎',
    emoji: '🦪',
    rarity: 'common',
    whereToFind: '小岛脚下的礁石上',
    fact: '牡蛎一辈子粘在石头上不挪窝，一只牡蛎一天能把好几大桶海水过滤干净。',
  },
  {
    id: 'anemone',
    group: '小岛潮池',
    name: '海葵',
    emoji: '🌸',
    rarity: 'uncommon',
    whereToFind: '小岛脚下的潮池里',
    fact: '海葵看起来像花，其实是动物，触手会轻轻抓住路过的小虾。',
  },
  {
    id: 'urchin',
    group: '小岛潮池',
    name: '海胆',
    emoji: '🌰',
    rarity: 'uncommon',
    whereToFind: '小岛潮池里，潮水再退低一点',
    fact: '海胆浑身是刺，刺下面藏着好多小管脚，慢慢地在礁石上走。',
  },
  {
    id: 'octopus',
    group: '小岛潮池',
    name: '小章鱼',
    emoji: '🐙',
    rarity: 'rare',
    whereToFind: '最低潮的时候，去小岛最外面的潮池看看',
    fact: '小章鱼会变颜色，躲在石头缝里几乎看不出来。',
  },
  // —— 海边拾遗 ——
  {
    id: 'seaglass',
    group: '海边拾遗',
    name: '海玻璃',
    emoji: '💎',
    rarity: 'uncommon',
    whereToFind: '沙脊上，被海浪磨得圆圆的',
    fact: '碎玻璃在海里滚上很多年，边角磨圆、表面变成磨砂的，就成了海玻璃。',
  },
  {
    id: 'bottle',
    group: '海边拾遗',
    name: '漂流瓶',
    emoji: '🍾',
    rarity: 'rare',
    whereToFind: '最高潮留下的那条深色漂积线上',
    fact: '漂流瓶可以在海上漂好几年，被冲上很远很远的海滩。',
  },
  {
    id: 'float',
    group: '海边拾遗',
    name: '渔网浮球',
    emoji: '🛟',
    rarity: 'uncommon',
    whereToFind: '最高潮留下的那条漂积线上',
    fact: '渔民用浮球把渔网吊在水里；有的浮球挣脱了，漂很远才被冲上岸。',
  },
]

/** 每一潮各挑几个（一潮一共 30 个，满滩不挤）。 */
const PER_TIDE: Record<ForageSpecies, number> = {
  clam: 3,
  razor: 2,
  fiddler: 3,
  mudskipper: 2,
  horseshoe: 1,
  hermit: 3,
  soldier: 2,
  whelk: 2,
  starfish: 2,
  oyster: 2,
  anemone: 2,
  urchin: 1,
  octopus: 1,
  seaglass: 2,
  bottle: 1,
  float: 1,
}

/** 长在小岛脚下礁石圈里的（候选点在小岛周围撒）。 */
const ISLET_SPECIES = new Set<ForageSpecies>(['anemone', 'octopus', 'urchin', 'oyster'])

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
    razor: 12,
    fiddler: 12,
    mudskipper: 10,
    horseshoe: 6,
    hermit: 12,
    soldier: 10,
    whelk: 10,
    starfish: 10,
    oyster: 10,
    anemone: 8,
    urchin: 8,
    octopus: 6,
    seaglass: 10,
    bottle: 8,
    float: 8,
  }
  const accept = (species: ForageSpecies, x: number, z: number): ForageSpot | null => {
    const y = tidalHeight(x, z)
    const w = zoneWeights(x, z)
    const u = flatU(x, z)
    const carve = creekCarve(x, z)
    const shelf = isletDistance(x, z)
    const at = (maxLevel: number): ForageSpot => ({ species, x, z, y, maxLevel })
    switch (species) {
      case 'clam':
        return w.mud > 0.9 && u > 0.06 && u < 0.45 && carve < 0.02 ? at(y - 0.04) : null
      case 'razor':
        return w.mud > 0.9 && u > 0.2 && u < 0.55 && carve < 0.02 ? at(y - 0.04) : null
      case 'fiddler':
        // 盐沼外缘的软泥：离碱蓬丛只有几步。
        return w.mud > 0.6 && u > 0 && u < 0.1 && carve < 0.02 ? at(y - 0.03) : null
      case 'horseshoe':
        // 泥滩最外面（沙脊之间的泥）：要退到比它再低 0.2 才露出来。
        return w.mud > 0.8 && u > 0.6 && carve < 0.02 ? at(y - 0.2) : null
      case 'hermit':
      case 'soldier':
      case 'whelk':
      case 'seaglass':
        return w.sand > 0.7 && carve < 0.02 ? at(y - 0.04) : null
      case 'starfish':
        return (w.sand > 0.7 && carve < 0.02) ||
          (w.rock > 0.5 && shelf > ISLET.radius + 2 && y < 0.6)
          ? at(y - 0.04)
          : null
      case 'oyster':
        return w.rock > 0.5 && shelf > ISLET.radius + 1.5 && y < 0.9 ? at(y - 0.04) : null
      case 'anemone':
        return w.rock > 0.5 && shelf > ISLET.radius + 3 && y < 0.7 ? at(y - 0.08) : null
      case 'urchin':
        return w.rock > 0.5 && shelf > ISLET.radius + 3 && y < 0.6 ? at(y - 0.15) : null
      case 'octopus':
        // 最外圈、最低的潮池：潮位要比它再低 0.3 才露出来。
        return w.rock > 0.3 && shelf > ISLET.shelf - 4 && y < 0.45 ? at(y - 0.3) : null
      case 'mudskipper': {
        const bank = sampleField(field, field.bank, x, z)
        return w.mud > 0.8 && bank > 0.45 && carve < 0.03 && u > 0.08 && u < 0.6
          ? at(y - 0.03)
          : null
      }
      case 'bottle':
      case 'float':
        // 漂积线：最高潮位那一圈；潮位退下去一点它就露出来了。
        return w.mud + w.sand > 0.8 && Math.abs(y - HIGH_TIDE - 0.02) < 0.05 && carve < 0.02
          ? at(HIGH_TIDE - 0.15)
          : null
    }
  }
  for (const species of Object.keys(want) as ForageSpecies[]) {
    let found = 0
    for (let tries = 0; tries < 20000 && found < want[species]; tries++) {
      let x: number, z: number
      if (ISLET_SPECIES.has(species) || (species === 'starfish' && random() < 0.4)) {
        const a = random() * Math.PI * 2,
          r = ISLET.radius + 1.5 + random() * (ISLET.shelf - ISLET.radius)
        x = ISLET.x + Math.cos(a) * r
        z = ISLET.z + Math.sin(a) * r
      } else {
        x = -165 + random() * 330
        // 在盐沼外缘到外海之间撒。
        z = dikeZ(x) + marshEnd(x) - 2 + random() * 130
      }
      const spot = accept(species, x, z)
      // 同种之间至少隔 6 单位，不挤成一堆；不同种之间也不叠在一起。
      if (
        !spot ||
        spots.some((s) => {
          const d = Math.hypot(s.x - x, s.z - z)
          return d < 1.8 || (s.species === species && d < 6)
        })
      )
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
      const half = new THREE.SphereGeometry(0.42, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2)
      return merge([
        tint(half.clone(), 0xe9dcc4, T(0, 0.02, 0, 0, 0, 0, [1, 0.42, 0.78])),
        tint(half, 0xd8c3a0, T(0, 0.04, -0.06, -0.55, 0, 0, [0.96, 0.4, 0.74])),
        tint(
          new THREE.TorusGeometry(0.36, 0.025, 3, 12),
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
        tint(new THREE.SphereGeometry(0.3, 9, 6), 0xb04a5c, T(0, 0.3, 0, 0, 0, 0, [1, 1.15, 1])),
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
      const body = new THREE.SphereGeometry(0.2, 8, 5)
      return merge([
        tint(body, 0x7d7262, T(0, 0.14, 0, 0, 0, 0, [0.9, 0.7, 2.4])),
        tint(
          new THREE.ConeGeometry(0.16, 0.3, 4),
          0x6a604f,
          T(0, 0.14, -0.58, -Math.PI / 2, 0, 0, [1, 1, 0.3]),
        ),
        tint(new THREE.SphereGeometry(0.07, 5, 3), 0x2c2a28, T(-0.07, 0.28, 0.3)),
        tint(new THREE.SphereGeometry(0.07, 5, 3), 0x2c2a28, T(0.07, 0.28, 0.3)),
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
    case 'razor': {
      // 两根细长的竹筒半截插在泥里，旁边一对深色小孔。
      const tube = new THREE.CylinderGeometry(0.09, 0.09, 0.7, 7)
      return merge([
        tint(tube.clone(), 0xc9b27e, T(-0.1, 0.2, 0, 0.25, 0, 0.18, [1, 1, 0.7])),
        tint(tube, 0xb39c6a, T(0.16, 0.16, 0.08, -0.2, 0, -0.3, [1, 0.85, 0.7])),
        tint(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 8), 0x3b332b, T(-0.36, 0.01, 0.28)),
        tint(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 8), 0x3b332b, T(-0.18, 0.01, 0.34)),
      ])
    }
    case 'fiddler': {
      // 青灰色的小方壳，一只橙色大钳子高高举着，一只小钳子，两根眼柄。
      return merge([
        tint(new THREE.BoxGeometry(0.42, 0.16, 0.3), 0x5d7f86, T(0, 0.12, 0)),
        tint(new THREE.BoxGeometry(0.2, 0.32, 0.14), 0xe8823a, T(0.32, 0.3, 0.14, 0, 0, -0.35)),
        tint(new THREE.BoxGeometry(0.22, 0.1, 0.12), 0xf09a4e, T(0.4, 0.5, 0.14, 0, 0, 0.3)),
        tint(new THREE.BoxGeometry(0.08, 0.07, 0.1), 0xd7c6a0, T(-0.24, 0.12, 0.2)),
        tint(new THREE.CylinderGeometry(0.025, 0.025, 0.18, 4), 0x2c2a28, T(-0.08, 0.28, 0.12)),
        tint(new THREE.CylinderGeometry(0.025, 0.025, 0.18, 4), 0x2c2a28, T(0.08, 0.28, 0.12)),
        ...[-0.14, 0, 0.14].flatMap((dz) => [
          tint(new THREE.BoxGeometry(0.22, 0.04, 0.04), 0x4d6a70, T(-0.28, 0.06, dz, 0, 0, 0.5)),
          tint(
            new THREE.BoxGeometry(0.22, 0.04, 0.04),
            0x4d6a70,
            T(0.28, 0.06, dz - 0.04, 0, 0, -0.5),
          ),
        ]),
      ])
    }
    case 'horseshoe': {
      // 像一顶头盔：橄榄褐的圆顶甲壳、后半截小一圈、一根长长的尾剑。
      const dome = new THREE.SphereGeometry(0.45, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2)
      return merge([
        tint(dome.clone(), 0x6e5d3c, T(0, 0.02, 0.12, 0, 0, 0, [1, 0.45, 0.85])),
        tint(dome, 0x5e5034, T(0, 0.02, -0.3, 0, 0, 0, [0.62, 0.36, 0.45])),
        tint(
          new THREE.ConeGeometry(0.05, 0.75, 4),
          0x4e4430,
          T(0, 0.06, -0.85, -Math.PI / 2 - 0.08, 0, 0),
        ),
        tint(new THREE.SphereGeometry(0.05, 5, 3), 0x2c2a28, T(-0.17, 0.2, 0.3)),
        tint(new THREE.SphereGeometry(0.05, 5, 3), 0x2c2a28, T(0.17, 0.2, 0.3)),
      ])
    }
    case 'soldier': {
      // 圆滚滚的蓝紫色小球，细腿撑着；三只凑在一起。
      const parts: THREE.BufferGeometry[] = []
      for (const [dx, dz, s] of [
        [0, 0, 1],
        [0.42, -0.2, 0.8],
        [-0.3, -0.34, 0.7],
      ] as const) {
        parts.push(tint(new THREE.SphereGeometry(0.17 * s, 7, 4), 0x6f86c8, T(dx, 0.17 * s, dz)))
        for (const side of [-1, 1])
          parts.push(
            tint(
              new THREE.BoxGeometry(0.2 * s, 0.03, 0.03),
              0xc9b7d6,
              T(dx + side * 0.15 * s, 0.07 * s, dz, 0, 0, side * 0.6),
            ),
          )
      }
      return merge(parts)
    }
    case 'whelk': {
      // 侧躺的尖塔形螺壳，几道褐色螺纹，壳口一圈浅粉。
      const parts = [
        tint(
          new THREE.ConeGeometry(0.24, 0.8, 8),
          0xe8d5b0,
          T(0, 0.2, 0, Math.PI / 2 - 0.25, 0.4, 0),
        ),
      ]
      for (let k = 0; k < 3; k++)
        parts.push(
          tint(
            new THREE.TorusGeometry(0.17 - k * 0.05, 0.03, 3, 10),
            0x9a6c44,
            T(-0.06 - k * 0.07, 0.2 + k * 0.03, -0.12 - k * 0.15, -0.25, 0.4, 0, [1, 1, 0.9]),
          ),
        )
      parts.push(
        tint(
          new THREE.TorusGeometry(0.2, 0.05, 3, 10),
          0xf0c4b8,
          T(0.14, 0.16, 0.32, -0.25, 0.4, 0),
        ),
      )
      return merge(parts)
    }
    case 'oyster': {
      // 三片灰褐色、边缘起皱的扁壳叠在石头上，一片张开露出珠光的里子。
      const shell = (r: number) => new THREE.DodecahedronGeometry(r, 0)
      return merge([
        tint(shell(0.32), 0x8a8274, T(0, 0.08, 0, 0.1, 0.3, 0, [1.2, 0.35, 0.9])),
        tint(shell(0.26), 0x7c7466, T(0.34, 0.1, 0.18, -0.2, 1.1, 0.1, [1.2, 0.4, 0.85])),
        tint(shell(0.28), 0x969080, T(-0.3, 0.12, 0.2, 0.15, -0.6, 0, [1.15, 0.38, 0.9])),
        tint(shell(0.2), 0xe8e4dc, T(-0.05, 0.16, -0.12, 0, 0, 0, [1.2, 0.2, 0.9])),
      ])
    }
    case 'urchin': {
      // 深紫色的球，一身短刺。
      const parts = [
        tint(new THREE.SphereGeometry(0.24, 8, 5), 0x4a2f52, T(0, 0.2, 0, 0, 0, 0, [1, 0.8, 1])),
      ]
      const dirs = new THREE.IcosahedronGeometry(1, 1).getAttribute('position')
      const seen = new Set<string>()
      const up = new THREE.Vector3(0, 1, 0)
      for (let i = 0; i < dirs.count; i++) {
        const d = new THREE.Vector3().fromBufferAttribute(dirs, i).normalize()
        const key = d
          .toArray()
          .map((v) => v.toFixed(2))
          .join()
        if (seen.has(key) || d.y < -0.4) continue
        seen.add(key)
        const spine = new THREE.ConeGeometry(0.03, 0.3, 3)
        spine.translate(0, 0.15, 0)
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(d.x * 0.22, 0.2 + d.y * 0.18, d.z * 0.22),
          new THREE.Quaternion().setFromUnitVectors(up, d),
          new THREE.Vector3(1, 1, 1),
        )
        parts.push(tint(spine, 0x5c3a66, m))
      }
      return merge(parts)
    }
    case 'float': {
      // 橙色的圆浮球，一圈白带，系着一小截旧绳子。
      return merge([
        tint(new THREE.SphereGeometry(0.3, 9, 6), 0xe8762e, T(0, 0.28, 0)),
        tint(
          new THREE.TorusGeometry(0.3, 0.04, 3, 12),
          0xf3eedf,
          T(0, 0.28, 0, Math.PI / 2, 0, 0, [1, 1, 1]),
        ),
        tint(
          new THREE.CylinderGeometry(0.035, 0.035, 0.7, 5),
          0xb39b6e,
          T(0.42, 0.04, 0.1, 0, 0.5, Math.PI / 2 - 0.1),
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
  // 十几种小东西放进同一个批次网格：一次绘制画完（每种一个实例网格要多占十几次绘制）。
  // 每种按"一潮最多几个"预留实例，用不到的藏起来。
  const geometries = TIDE_BOOK.map((entry) => speciesGeometry(entry.id))
  const totalMax = Object.values(PER_TIDE).reduce((a, b) => a + b, 0)
  const batch = new THREE.BatchedMesh(
    totalMax,
    geometries.reduce((sum, g) => sum + g.getAttribute('position').count, 0),
    0,
    material,
  )
  batch.name = '赶海小物'
  batch.castShadow = true
  batch.frustumCulled = false
  batch.perObjectFrustumCulled = false
  batch.sortObjects = false
  const slots = new Map<ForageSpecies, number[]>()
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0)
  TIDE_BOOK.forEach((entry, index) => {
    const geometryId = batch.addGeometry(geometries[index]!)
    const ids: number[] = []
    for (let k = 0; k < PER_TIDE[entry.id]; k++) {
      const id = batch.addInstance(geometryId)
      batch.setMatrixAt(id, hidden)
      batch.setVisibleAt(id, false)
      ids.push(id)
    }
    slots.set(entry.id, ids)
  })
  geometries.forEach((g) => g.dispose())
  batch.visible = false
  group.add(batch)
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
    bookEyebrow: 'TIDAL FLATS',
    bookHint: '退潮后点泥滩上发光的小圈',
    bookGroups: TIDE_BOOK_GROUPS,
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
          (spot.species === 'bottle' ||
            spot.species === 'float' ||
            exposedFor(spot.y, state.theta) > 0.04)
        if (!out && item.collectedAt === null) continue
        const ids = slots.get(spot.species)!
        const k = counts.get(spot.species) ?? 0
        if (k >= ids.length) continue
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
            : spot.species === 'hermit' || spot.species === 'soldier'
              ? Math.sin(time * 0.6 + item.phase) * 0.05
              : 0
        // 招潮蟹一下一下地点身子（像在挥钳子）。
        const tilt =
          spot.species === 'fiddler' ? Math.max(0, Math.sin(time * 3 + item.phase)) ** 4 * 0.25 : 0
        e.set(0, item.yaw + (age >= 0 ? age * 9 : Math.sin(time * 0.4 + item.phase) * 0.15), tilt)
        q.setFromEuler(e)
        p.set(spot.x, spot.y + lift + wiggle, spot.z)
        s.setScalar(1.15 * scale)
        m.compose(p, q, s)
        batch.setMatrixAt(ids[k]!, m)
        batch.setVisibleAt(ids[k]!, true)
        if (item.collectedAt === null) {
          visible.push(item)
          const breathe = 1 + 0.18 * Math.sin(time * 2.4 + item.phase)
          s.set(breathe, 1, breathe)
          p.set(spot.x, spot.y + 0.04, spot.z)
          m.compose(p, q.identity(), s)
          rings.setMatrixAt(ringCount++, m)
        }
      }
      let shown = 0
      for (const [species, ids] of slots) {
        shown += counts.get(species) ?? 0
        for (let k = counts.get(species) ?? 0; k < ids.length; k++)
          batch.setVisibleAt(ids[k]!, false)
      }
      // 涨潮时一样都没有：整个批次不画（省一次绘制）。
      batch.visible = shown > 0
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
      batch.dispose()
      material.dispose()
      ringGeometry.dispose()
      ringMaterial.dispose()
    },
  }
}
