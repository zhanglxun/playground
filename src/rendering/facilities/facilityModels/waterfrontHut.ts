import * as THREE from 'three'

import { addMesh, createFeatureGroup, createMaterial } from './facilityModelCtx'
import type { FacilityModelParts } from './facilityModelTypes'

export interface ThatchHutOptions {
  width: number
  depth: number
  /** 小屋中心沿设施局部 Z 的偏移；入口旗在 +Z 一侧，小屋往 -Z 让出排队区。 */
  z: number
  wall: number
  roof: number
  roofShade: number
  /** 招牌、门框的主题色：三种水上设施各一种，建造菜单图标之外的第二个识别点。 */
  trim: number
}

/**
 * 水上设施岸上的茅草顶小屋：抬高的木平台、木墙、双层茅草四坡顶、招牌与一盏门灯。
 *
 * 取材翡翠孤峰水屋的做法（厚檐、双层草、深浅两色），尺寸按占地收着——小屋是售票处，
 * 主角是码头外的船和飞机，不能抢镜。
 */
export function addThatchHut(parts: FacilityModelParts, options: ThatchHutOptions): void {
  const hut = createFeatureGroup(parts, 'Waterfront Hut')
  hut.position.z = options.z
  const { width, depth } = options
  const deck = createMaterial(parts, 0x9c7650)
  const post = createMaterial(parts, 0x6b4d31)
  const wall = createMaterial(parts, options.wall)
  const roof = createMaterial(parts, options.roof)
  const roofShade = createMaterial(parts, options.roofShade)
  const trim = createMaterial(parts, options.trim)
  const dark = createMaterial(parts, 0x3b2c20)

  const deckY = 0.28
  addMesh(
    parts,
    new THREE.BoxGeometry(width + 1.2, 0.16, depth + 1.1),
    deck,
    0,
    deckY - 0.08,
    0.25,
    hut,
  )
  // 平台四角短桩，读得出平台是架起来的。
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      addMesh(
        parts,
        new THREE.BoxGeometry(0.18, deckY, 0.18),
        post,
        (x * (width + 1.0)) / 2,
        deckY / 2 - 0.08,
        0.25 + (z * (depth + 0.9)) / 2,
        hut,
      )
  const wallHeight = 1.5
  addMesh(
    parts,
    new THREE.BoxGeometry(width, wallHeight, depth),
    wall,
    0,
    deckY + wallHeight / 2,
    0,
    hut,
  )
  // 门与两扇窗，朝 +Z（入口一侧）。
  addMesh(
    parts,
    new THREE.BoxGeometry(0.62, 1.05, 0.06),
    dark,
    0,
    deckY + 0.53,
    depth / 2 + 0.02,
    hut,
  )
  addMesh(
    parts,
    new THREE.BoxGeometry(0.78, 0.08, 0.08),
    trim,
    0,
    deckY + 1.1,
    depth / 2 + 0.04,
    hut,
  )
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.5, 0.42, 0.05),
      dark,
      side * width * 0.3,
      deckY + 0.95,
      depth / 2 + 0.02,
      hut,
    )
  }
  // 双层四坡茅草：下层宽而薄压出厚檐，上层收窄抬高——一层光滑锥面读不出扎草。
  addMesh(
    parts,
    new THREE.ConeGeometry(Math.hypot(width, depth) * 0.72, 0.9, 4),
    roofShade,
    0,
    deckY + wallHeight + 0.4,
    0,
    hut,
    new THREE.Euler(0, Math.PI / 4, 0),
  )
  addMesh(
    parts,
    new THREE.ConeGeometry(Math.hypot(width, depth) * 0.56, 1.25, 4),
    roof,
    0,
    deckY + wallHeight + 0.95,
    0,
    hut,
    new THREE.Euler(0, Math.PI / 4, 0),
  )
  // 屋脊顶上的扎草结。
  addMesh(
    parts,
    new THREE.SphereGeometry(0.16, 6, 4),
    roofShade,
    0,
    deckY + wallHeight + 1.62,
    0,
    hut,
  )

  // 招牌：屋前两根立柱夹一块主题色牌子。
  const signZ = depth / 2 + 0.75
  for (const side of [-1, 1] as const) {
    addMesh(parts, new THREE.BoxGeometry(0.1, 1.5, 0.1), post, side * 0.7, deckY + 0.75, signZ, hut)
  }
  addMesh(parts, new THREE.BoxGeometry(1.6, 0.42, 0.08), trim, 0, deckY + 1.35, signZ, hut)

  // 门灯：昼夜亮度交给 `emissiveAccents`，夜里售票处有一点暖光。
  const lamp = createMaterial(parts, 0xffd89a)
  parts.emissiveAccents ??= []
  parts.emissiveAccents.push({ material: lamp, color: 0xffd89a, day: 0.05, night: 1.8 })
  addMesh(
    parts,
    new THREE.BoxGeometry(0.2, 0.26, 0.2),
    lamp,
    width * 0.36,
    deckY + 1.25,
    depth / 2 + 0.12,
    hut,
  )
}
