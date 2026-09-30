import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { nearestOnPolyline } from '../shared/polygonField'
import { COLUMN_FOOT_Y, COLUMN_HEAD_LIMIT, buildColumns, columnShade } from './cliffFortressColumns'
import { GROUND_Y, ISLANDS, buildIsland, islandColumns } from './cliffFortressLand'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

const main = ISLANDS.find((island) => island.id === 'main')!
const columns = islandColumns(main)
const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length
const std = (values: readonly number[]) => {
  const m = mean(values)
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)))
}
const topOf = (column: (typeof columns)[number]) => column.blocks.at(-1)!.top

describe('崖壁石柱（0.9.0 R3）', () => {
  it('布局是确定的，全岛都立了柱', () => {
    expect(islandColumns(main)).toEqual(columns)
    expect(columns.length).toBeGreaterThan(100)
    for (const island of ISLANDS)
      expect(islandColumns(island).length, island.id).toBeGreaterThan(20)
  })

  it('柱宽不等宽：1.2～4.3 之间且有明显离散', () => {
    const widths = columns.map((column) => column.width)
    expect(Math.min(...widths)).toBeGreaterThan(1.2)
    expect(Math.max(...widths)).toBeLessThan(4.3)
    expect(std(widths)).toBeGreaterThan(0.35)
  })

  it('相邻柱前后错位：外凸量平均差 0.2 以上', () => {
    const differences: number[] = []
    for (let i = 1; i < columns.length; i++)
      differences.push(Math.abs(columns[i]!.blocks[0]!.depth - columns[i - 1]!.blocks[0]!.depth))
    expect(mean(differences)).toBeGreaterThan(0.2)
  })

  it('崖沿参差：柱顶高低跨度超过 1.5，一部分高出崖沿成顶板、多数略低', () => {
    const tops = columns.map(topOf)
    expect(Math.max(...tops) - Math.min(...tops)).toBeGreaterThan(1.5)
    const above =
      columns.filter((column) => topOf(column) > column.site.rim).length / columns.length
    expect(above).toBeGreaterThan(0.15)
    expect(above).toBeLessThan(0.5)
  })

  it('节理是真台阶：每根 2～4 块，多数相邻块的外凸量差 0.1 以上', () => {
    let joints = 0,
      stepped = 0
    for (const column of columns) {
      expect(column.blocks.length).toBeGreaterThanOrEqual(2)
      expect(column.blocks.length).toBeLessThanOrEqual(4)
      expect(column.blocks[0]!.bottom).toBe(COLUMN_FOOT_Y)
      for (let k = 1; k < column.blocks.length; k++) {
        joints += 1
        expect(column.blocks[k]!.bottom).toBe(column.blocks[k - 1]!.top)
        if (Math.abs(column.blocks[k]!.depth - column.blocks[k - 1]!.depth) >= 0.1) stepped += 1
      }
    }
    expect(stepped / joints).toBeGreaterThan(0.6)
  })

  it('迎浪外岸的石柱比背风侧更突出', () => {
    const exposed = columns.filter((column) => column.exposure > 0.7)
    const sheltered = columns.filter((column) => column.exposure < 0.1)
    expect(exposed.length).toBeGreaterThan(10)
    expect(sheltered.length).toBeGreaterThan(10)
    const depth = (list: typeof columns) => mean(list.map((column) => column.blocks[0]!.depth))
    expect(depth(exposed)).toBeGreaterThan(depth(sheltered) + 0.3)
  })

  it('湾头缓坡那段不立石柱（留给沙滩）', () => {
    for (const column of columns) {
      expect(column.site.head).toBeLessThanOrEqual(COLUMN_HEAD_LIMIT)
      const mx = (column.site.a[0] + column.site.b[0]) / 2
      const mz = (column.site.a[1] + column.site.b[1]) / 2
      const { distance, t } = nearestOnPolyline(mx, mz, CLIFF_LAYOUT.bay.beachInnerEdge)
      if (distance < 1) expect(t < 0.4 || t > 0.95, `column at ${mx},${mz}`).toBe(true)
    }
  })

  it('色彩：水线近黑、上部亮；块与块之间有色差', () => {
    const base = new THREE.Color(0xc9bca3)
    const brightness = (c: THREE.Color) => (c.r + c.g + c.b) / 3
    expect(brightness(columnShade(0.3, base))).toBeLessThan(brightness(columnShade(6, base)) * 0.5)
    const reds = columns.flatMap((column) => column.blocks.map((block) => block.tint.r))
    expect(std(reds)).toBeGreaterThan(0.03)
  })

  it('几何：没有朝下的面，顶面朝上，面数克制', () => {
    const geometry = buildColumns(columns)
    const normal = geometry.getAttribute('normal')
    let down = 0,
      up = 0
    for (let i = 0; i < normal.count; i += 3) {
      if (normal.getY(i) < -0.5) down += 1
      if (normal.getY(i) > 0.9) up += 1
    }
    expect(down).toBe(0)
    expect(up).toBeGreaterThan(columns.length * 2)
    const triangles = geometry.getAttribute('position').count / 3
    expect(triangles).toBeLessThan(40_000)
    geometry.computeBoundingBox()
    expect(geometry.boundingBox!.max.y).toBeGreaterThan(GROUND_Y)
    expect(geometry.boundingBox!.min.y).toBeCloseTo(COLUMN_FOOT_Y, 5)
    geometry.dispose()
  })

  it('背板仍在：石柱之外，平滑崖面照样封住平顶与水面之间', () => {
    const { top, slope, cliff, columns: geometry } = buildIsland(main)
    expect(cliff.getIndex()!.count).toBeGreaterThan(1000)
    for (const g of [top, slope, cliff, geometry]) g.dispose()
  })
})
