import * as THREE from 'three'

import { TIERS, type ChainId, type TierId } from './defenseData'
import { TIER_MODELS, getTowerModel } from './models'
import type { Point, TierModel } from './models/contract'
import { paint } from './models/legacy'

/**
 * 链级模型的取用口（Claude 侧；`models/` 是 Codex 的地盘，这里只读它的注册表）。
 *
 * - 注册表里有的级（`TIER_MODELS`）直接用；
 * - 重弩塔沿用 1.17.1 的老模型（链上一级）；
 * - 还没交付的级用按链配色的灰盒占位：级越高越大，攻击型带炮管，支援/拦截型是桅杆/矮墙。
 *   Codex 在 `TIER_MODELS` 里注册新模型后，这里自动改用，不用动本文件。
 *
 * 几何的所有权交给调用方（用完要 dispose）。
 */

const CHAIN_COLOR: Record<ChainId, number> = {
  shot: 0x9c7b4e,
  artillery: 0x6f6a62,
  heavy: 0x5b6670,
  air: 0x6d7f6a,
  recon: 0xb88d4a,
  works: 0x8a8378,
  flame: 0xb5642c,
  obstacle: 0x6b7d8c,
  garrison: 0x5f8a6a,
  repair: 0x9a7b4f,
  supply: 0x7d8f5a,
  harbor: 0x4f7186,
  aviation: 0x5d7a86,
  command: 0x8e6f52,
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number) {
  return paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex)
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeParts(parts)
  parts.forEach((p) => p.dispose())
  return merged
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let count = 0
  for (const p of parts) count += p.getAttribute('position').count
  const position = new Float32Array(count * 3)
  const normal = new Float32Array(count * 3)
  const color = new Float32Array(count * 3)
  let at = 0
  for (const p of parts) {
    position.set(p.getAttribute('position').array as Float32Array, at * 3)
    normal.set(p.getAttribute('normal').array as Float32Array, at * 3)
    color.set(p.getAttribute('color').array as Float32Array, at * 3)
    at += p.getAttribute('position').count
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  return g
}

/** 灰盒占位。 */
function placeholder(id: TierId): TierModel {
  const def = TIERS[id]
  const hex = CHAIN_COLOR[def.chain]
  const k = def.tier
  const r = 1.6 + 0.18 * k
  if (def.chain === 'works') {
    // 矮墙：越高级越厚、越高。
    const h = 0.9 + 0.35 * k
    const base = merge([
      box(r * 2.4, h, 0.9 + 0.2 * k, 0, h / 2, 0, hex),
      box(0.5, h + 0.5, 0.5, -r * 1.1, (h + 0.5) / 2, 0, 0x6b655b),
      box(0.5, h + 0.5, 0.5, r * 1.1, (h + 0.5) / 2, 0, 0x6b655b),
    ])
    const hasGun = def.weapon !== null
    return {
      base,
      head: hasGun ? box(1.1, 0.5, 0.5, 0.2, 0.25, 0, 0x3d3d3a) : null,
      headY: h + 0.2,
      muzzle: hasGun ? [0.9, 0.25, 0] : null,
      footprint: r * 1.2,
    }
  }
  if (def.chain === 'supply') {
    // 补给站：矮仓房 + 屋顶，越高级越宽（灰盒，Codex 的正式模型交付后自动替换）。
    const w = r * (1.5 + 0.2 * k)
    const base = merge([
      box(w * 1.6, 0.4, w * 1.3, 0, 0.2, 0, 0x76716a),
      box(w * 1.3, 0.9 + 0.2 * k, w * 1.0, 0, 0.85 + 0.1 * k, 0, hex),
      box(w * 1.5, 0.25, w * 1.2, 0, 1.45 + 0.2 * k, 0, 0x5a4a3a),
    ])
    return { base, head: null, headY: 1.6 + 0.2 * k, muzzle: null, footprint: r * 1.2 }
  }
  if (def.chain === 'harbor') {
    // 码头：木栈板 + 系缆桩，越高级越长。
    const l = r * (1.6 + 0.3 * k)
    const base = merge([
      box(l * 1.5, 0.35, r * 0.9, 0, 0.18, 0, hex),
      box(0.35, 0.9, 0.35, -l * 0.65, 0.5, 0.3, 0x6b4f33),
      box(0.35, 0.9, 0.35, l * 0.65, 0.5, 0.3, 0x6b4f33),
      box(1.0 + 0.3 * k, 0.8 + 0.3 * k, 0.9, -l * 0.3, 0.75 + 0.15 * k, -0.2, 0x9c8a6a),
    ])
    return { base, head: null, headY: 1.2, muzzle: null, footprint: l * 0.8 }
  }
  if (def.chain === 'recon') {
    // 桅杆 + 顶上的光源/天线：越高级越高。
    const h = 3 + 1.4 * k
    const base = merge([
      box(r * 1.5, 0.5, r * 1.5, 0, 0.25, 0, 0x7a7466),
      box(0.5, h, 0.5, 0, h / 2 + 0.5, 0, hex),
      box(1.3 + 0.2 * k, 0.4, 1.3 + 0.2 * k, 0, h + 0.7, 0, 0xe9d58a),
    ])
    return { base, head: null, headY: h + 1, muzzle: null, footprint: r }
  }
  // 攻击型：方墩底座 + 炮头（有炮管；防空链炮管仰起）。
  const base = merge([
    box(r * 1.8, 0.5, r * 1.8, 0, 0.25, 0, 0x76716a),
    box(r * 1.3, 0.6 + 0.35 * k, r * 1.3, 0, 0.8 + 0.18 * k, 0, hex),
  ])
  const headY = 1.1 + 0.4 * k
  const air = def.chain === 'air'
  const head =
    def.weapon === null
      ? box(1.2, 0.9, 1.2, 0, 0.45, 0, 0x9aa088) // 瞭望台：只有顶棚，不开火
      : merge([
          box(1.3, 0.7, 1.3, 0, 0.35, 0, 0x4a4742),
          paint(
            new THREE.BoxGeometry(1.7 + 0.15 * k, 0.28, 0.28)
              .rotateZ(air ? 0.7 : 0)
              .translate(0.95, air ? 0.9 : 0.5, 0),
            0x2f2d2b,
          ),
        ])
  const muzzle: Point | null = def.weapon === null ? null : [1.9 + 0.1 * k, air ? 1.5 : 0.5, 0]
  return { base, head, headY, muzzle, footprint: r }
}

/** 取一级的模型（几何归调用方）。 */
export function getTierModel(id: TierId): TierModel {
  if (Object.hasOwn(TIER_MODELS, id)) return TIER_MODELS[id as keyof typeof TIER_MODELS]()
  if (id === 'ballista') {
    const [level, ...rest] = getTowerModel('ballista').levels
    for (const other of rest) {
      other.base.dispose()
      other.head.dispose()
    }
    return level
  }
  return placeholder(id)
}

/** 炮头转轴高度与炮口位置（head 局部坐标）。只在第一次取用时建一次模型，读完即释放几何。 */
export interface TierAnchor {
  headY: number
  muzzle: Point | null
}
const anchors = new Map<TierId, TierAnchor>()
export function tierAnchor(id: TierId): TierAnchor {
  let a = anchors.get(id)
  if (!a) {
    const m = getTierModel(id)
    a = { headY: m.headY, muzzle: m.muzzle }
    m.base.dispose()
    m.head?.dispose()
    anchors.set(id, a)
  }
  return a
}
