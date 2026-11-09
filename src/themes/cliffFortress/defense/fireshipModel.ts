import * as THREE from 'three'

import type { EnemyKind } from './defenseData'
import { BOAT_MODELS, getBoatModel } from './models'
import type { BoatModel } from './models/contract'
import { paint } from './models/legacy'

/**
 * 火船的灰盒船模（Claude 侧；`models/` 是 Codex 的地盘，这里只读它的注册表）。
 *
 * 火船是第二幕起新增的敌船，Codex 的船模注册表里暂时没有它——`getBoatModel` 会回落成一个 3×1×1 的灰方块。
 * 这里给它一个像样的灰盒：低矮的黑色船身、甲板上堆着的柴垛、一团橙红的火。
 * Codex 在 `BOAT_MODELS` 里注册了 `fireship` 之后，本函数自动改用他的模型，不用动这里。
 * 船头朝 +x，水线在 y = 0；几何的所有权交给调用方。
 */
const LENGTH = 4

function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number) {
  return paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex)
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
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
    p.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  return g
}

export function fireshipBoatModel(): BoatModel {
  const geometry = merge([
    // 船身：窄长的黑木，船头一个小尖。
    box(LENGTH * 0.8, 0.5, 1.2, -0.1, 0.1, 0, 0x2b2420),
    box(LENGTH * 0.2, 0.36, 0.7, LENGTH * 0.42, 0.14, 0, 0x2b2420),
    // 甲板上的柴垛与火焰。
    box(LENGTH * 0.55, 0.55, 0.9, -0.2, 0.62, 0, 0x6b4a2a),
    box(LENGTH * 0.4, 0.55, 0.6, -0.2, 1.15, 0, 0xe0561a),
    box(LENGTH * 0.2, 0.55, 0.35, -0.2, 1.65, 0, 0xffb02e),
    // 一根矮桅。
    box(0.1, 1.6, 0.1, 0.9, 1.1, 0, 0x3a2f27),
  ])
  return {
    geometry,
    length: LENGTH,
    width: 1.2,
    mast: [0.9, 1.9, 0],
    wakeAnchor: [-LENGTH / 2, 0, 0],
  }
}

/** 战斗渲染取敌船船模的入口：火船用灰盒（直到 Codex 注册），其余走 Codex 的船模注册表。 */
export function getEnemyBoatModel(kind: EnemyKind): BoatModel {
  if (kind === 'fireship' && !Object.hasOwn(BOAT_MODELS, 'fireship')) return fireshipBoatModel()
  return getBoatModel(kind)
}
