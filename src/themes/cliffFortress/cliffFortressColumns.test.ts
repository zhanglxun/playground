import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { nearestOnPolyline } from '../shared/polygonField'
import {
  COLUMN_FOOT_Y,
  COLUMN_HEAD_LIMIT,
  ROCK_VARIANTS,
  buildRockWall,
  rockChunkGeometry,
} from './cliffFortressColumns'
import { ISLANDS, islandColumns } from './cliffFortressLand'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

const main = ISLANDS.find((island) => island.id === 'main')!
const columns = islandColumns(main)
const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length
const std = (values: readonly number[]) => {
  const m = mean(values)
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)))
}
const brightness = (c: THREE.Color) => (c.r + c.g + c.b) / 3
/** 一堆石块的顶：最上一块的中心 + 半高（竖直方向多压的 12% 扣掉）。 */
const stackTop = (column: (typeof columns)[number]) =>
  Math.max(
    ...column.chunks
      .filter((chunk) => !chunk.debris)
      .map((chunk) => chunk.position[1] + chunk.size[1] / 2 / 1.12),
  )

describe('崖壁石块堆（0.9.0 R3，按概念图重做）', () => {
  it('1.18.3：块更大、数量更少——全岛石块不超过 750 块，槽位平均宽 ≥ 4', () => {
    const total = ISLANDS.flatMap((island) => islandColumns(island)).flatMap((c) => c.chunks)
    expect(total.length).toBeLessThanOrEqual(750)
    expect(mean(columns.map((column) => column.width))).toBeGreaterThanOrEqual(4)
  })

  it('布局确定，全岛都有石块', () => {
    expect(islandColumns(main)).toEqual(columns)
    expect(columns.length).toBeGreaterThan(80)
    for (const island of ISLANDS)
      expect(islandColumns(island).length, island.id).toBeGreaterThan(15)
  })

  it('槽位不等宽；每层拆成宽窄不一的石块，合起来比槽位宽（与相邻咬合，不留漏光的缝）', () => {
    expect(std(columns.map((column) => column.width))).toBeGreaterThan(0.3)
    let split = 0,
      levels = 0
    for (const column of columns) {
      const byLevel = new Map<number, number[]>()
      for (const chunk of column.chunks)
        if (!chunk.debris)
          byLevel.set(chunk.level!, [...(byLevel.get(chunk.level!) ?? []), chunk.size[0]])
      for (const widths of byLevel.values()) {
        levels++
        if (widths.length > 1) split++
        expect(widths.reduce((a, b) => a + b, 0)).toBeGreaterThan(column.width * 1.15)
      }
    }
    // 参差不齐：一部分层由两块石头拼成（1.18.3 起块更大、拆得更少，约三成）。
    expect(split / levels).toBeGreaterThan(0.2)
    expect(split / levels).toBeLessThan(0.45)
  })

  it('上下咬合：最底一层都从柱脚开始；还夹着零碎小石', () => {
    for (const column of columns)
      for (const chunk of column.chunks.filter((c) => c.level === 0))
        expect(chunk.position[1] - chunk.size[1] / 2).toBeLessThan(COLUMN_FOOT_Y + 0.2)
    expect(
      columns.flatMap((column) => column.chunks).filter((chunk) => chunk.debris).length,
    ).toBeGreaterThan(columns.length * 0.25)
  })

  it('崖沿：大多数石块堆藏在崖沿下（草长到崖边），约一两成探出崖沿成岩板', () => {
    const above = columns.filter((column) => stackTop(column) > column.site.rim + 0.1).length
    const share = above / columns.length
    expect(share).toBeGreaterThan(0.08)
    expect(share).toBeLessThan(0.35)
  })

  it('迎浪外岸的石块堆更厚', () => {
    const thickness = (list: typeof columns) =>
      mean(list.map((column) => column.chunks[0]!.size[2]))
    const exposed = columns.filter((column) => column.exposure > 0.7)
    const sheltered = columns.filter((column) => column.exposure < 0.1)
    expect(exposed.length).toBeGreaterThan(8)
    expect(sheltered.length).toBeGreaterThan(8)
    expect(thickness(exposed)).toBeGreaterThan(thickness(sheltered) + 0.3)
  })

  it('湾头缓坡那段不堆石块（留给沙滩）', () => {
    for (const column of columns) {
      expect(column.site.head).toBeLessThanOrEqual(COLUMN_HEAD_LIMIT)
      const mx = (column.site.a[0] + column.site.b[0]) / 2
      const mz = (column.site.a[1] + column.site.b[1]) / 2
      const { distance, t } = nearestOnPolyline(mx, mz, CLIFF_LAYOUT.bay.beachInnerEdge)
      if (distance < 1) expect(t < 0.4 || t > 0.95).toBe(true)
    }
  })

  it('颜色：水线那一块比上面的暗；块与块之间有色差', () => {
    const bottoms = columns.map((column) =>
      brightness(column.chunks.find((c) => c.level === 0)!.tint),
    )
    const tops = columns
      .filter((column) => column.chunks.length > 1)
      .map((column) => brightness(column.chunks.filter((c) => !c.debris).at(-1)!.tint))
    expect(mean(bottoms)).toBeLessThan(mean(tops) * 0.85)
    expect(std(tops)).toBeGreaterThan(0.02)
  })

  it('石块模板：倒角凸块，顶面亮、底面暗；每种形变一个实例化批次', () => {
    const geometry = rockChunkGeometry(0)
    const normal = geometry.getAttribute('normal')
    const color = geometry.getAttribute('color')
    let up = 0,
      down = 0
    for (let i = 0; i < normal.count; i++) {
      if (normal.getY(i) > 0.9) up = Math.max(up, color.getX(i))
      if (normal.getY(i) < -0.9) down = Math.max(down, color.getX(i))
    }
    expect(up).toBeGreaterThan(down)
    // 八个角各削成三个点：面数比单位方块多得多。
    expect(normal.count / 3).toBeGreaterThan(20)
    geometry.dispose()
    const chunks = columns.flatMap((column) => column.chunks)
    const material = new THREE.MeshStandardMaterial()
    const meshes = buildRockWall(chunks, material)
    expect(meshes.length).toBeLessThanOrEqual(ROCK_VARIANTS)
    expect(meshes.reduce((sum, mesh) => sum + mesh.count, 0)).toBe(chunks.length)
    meshes.forEach((mesh) => mesh.geometry.dispose())
  })
})
