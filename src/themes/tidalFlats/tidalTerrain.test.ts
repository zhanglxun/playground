import { describe, expect, it } from 'vitest'

import { growCreekNetwork } from './tidalCreeks'
import {
  GROUND_Y,
  HIGH_TIDE,
  ISLET,
  LIGHTHOUSE,
  isletBuildable,
  LOW_TIDE,
  TIDAL_GRID,
  cellCentre,
  creekCarve,
  dikeZ,
  flatU,
  marshEnd,
  shoreAt,
  tidalCreeks,
  tidalHeight,
  tidalTerrainAt,
  tideLevel,
  tideRate,
} from './tidalTerrain'

describe('潮位', () => {
  it('9 点、21 点高潮，3 点、15 点低潮（招牌低潮落在日照足的午后）', () => {
    expect(tideLevel(9 / 24)).toBeCloseTo(HIGH_TIDE, 6)
    expect(tideLevel(21 / 24)).toBeCloseTo(HIGH_TIDE, 6)
    expect(tideLevel(3 / 24)).toBeCloseTo(LOW_TIDE, 6)
    expect(tideLevel(15 / 24)).toBeCloseTo(LOW_TIDE, 6)
    expect(HIGH_TIDE).toBeCloseTo(1.2, 6)
    expect(LOW_TIDE).toBeCloseTo(-0.7, 6)
  })

  it('9→15 点、21→3 点退潮，其余时间涨潮', () => {
    expect(tideRate(12 / 24)).toBeLessThan(0)
    expect(tideRate(0)).toBeLessThan(0)
    expect(tideRate(18 / 24)).toBeGreaterThan(0)
    expect(tideRate(6 / 24)).toBeGreaterThan(0)
  })
})

describe('可建造区', () => {
  it('可建格正好在 GROUND_Y，且全部高于最高潮位', () => {
    let buildable = 0
    for (let y = 0; y < TIDAL_GRID.height; y += 3)
      for (let x = 0; x < TIDAL_GRID.width; x += 3) {
        const [wx, wz] = cellCentre(x, y)
        if (tidalTerrainAt(wx, wz) !== 'buildable') continue
        buildable++
        expect(tidalHeight(wx, wz)).toBeCloseTo(GROUND_Y, 6)
        // 高地，或者小火车上岛以后的岛顶平台。
        if (!isletBuildable(wx, wz)) expect(shoreAt(wx, wz)).toBeLessThan(0)
      }
    expect(GROUND_Y).toBeGreaterThan(HIGH_TIDE + 1.5)
    expect(buildable).toBeGreaterThan(600)
  })

  it('盐沼、泥滩、小岛脚下和灯塔都不可建', () => {
    for (const x of [-120, -40, 0, 60, 140]) {
      const marshZ = dikeZ(x) + (marshEnd(x) + 4) / 2
      expect(tidalTerrainAt(x, marshZ)).not.toBe('buildable')
      expect(tidalTerrainAt(x, dikeZ(x) + marshEnd(x) + 30)).not.toBe('buildable')
    }
    expect(tidalTerrainAt(LIGHTHOUSE.x, LIGHTHOUSE.z)).not.toBe('buildable')
    expect(tidalTerrainAt(ISLET.x, ISLET.z + ISLET.radius + 2)).not.toBe('buildable')
  })
})

describe('滩涂与潮水', () => {
  /** 主泥滩上 u ∈ [0.05, 0.95] 的采样点。 */
  function flatSamples(): number[] {
    const heights: number[] = []
    for (let x = -168; x <= 168; x += 3)
      for (let z = -60; z <= 110; z += 3) {
        const u = flatU(x, z)
        if (u < 0.05 || u > 0.95) continue
        if (Math.hypot(x - ISLET.x, z - ISLET.z) < ISLET.shelf + 3) continue
        heights.push(tidalHeight(x, z))
      }
    return heights
  }

  it('低潮时主泥滩至少 85% 露出，高潮时至少 85% 被淹', () => {
    const heights = flatSamples()
    expect(heights.length).toBeGreaterThan(1000)
    const exposedAtLow = heights.filter((h) => h > LOW_TIDE).length / heights.length
    const floodedAtHigh = heights.filter((h) => h < HIGH_TIDE).length / heights.length
    expect(exposedAtLow).toBeGreaterThan(0.85)
    expect(floodedAtHigh).toBeGreaterThan(0.85)
  })

  it('小岛岛顶永远高于高潮位', () => {
    expect(tidalHeight(ISLET.x, ISLET.z)).toBeGreaterThan(HIGH_TIDE + 1.5)
  })

  it('盐沼高于常规高潮，只在边上被淹到', () => {
    for (const x of [-100, 0, 100]) {
      const inner = dikeZ(x) + 6
      expect(tidalHeight(x, inner) - creekCarve(x, inner)).toBeGreaterThan(HIGH_TIDE)
    }
  })

  it('泥滩是缓坡：水线随潮位平移，不会一下子盖满', () => {
    // 潮位每升 0.1，被淹的面积增加不超过总量的 12%。
    const heights = flatSamples()
    let previous = 0
    for (let level = LOW_TIDE; level <= HIGH_TIDE + 1e-6; level += 0.1) {
      const flooded = heights.filter((h) => h < level).length / heights.length
      expect(flooded - previous).toBeLessThan(0.12)
      previous = flooded
    }
  })
})

describe('潮沟网', () => {
  it('同一个种子长出同一张网', () => {
    const options = {
      seed: 7,
      mouths: [{ x: 0, z: 60, width: 6 }],
      stopShore: 6,
      shoreAt: (_x: number, z: number) => z + 70,
      marshShore: () => 28,
      obstacles: [],
      bounds: { minX: -170, maxX: 170 },
    }
    expect(growCreekNetwork(options)).toEqual(growCreekNetwork(options))
  })

  it('是一棵分叉的树：每个入海口长出多级支沟，并伸到盐沼', () => {
    const { segments } = tidalCreeks()
    const trees = new Set(segments.map((s) => s.tree))
    expect(trees.size).toBe(7)
    expect(Math.max(...segments.map((s) => s.order))).toBeGreaterThanOrEqual(3)
    // 大多数潮沟树能伸到盐沼前缘（个别短沟被邻居挤停是正常的，真实滩涂也有）。
    let reaching = 0
    for (const tree of trees) {
      const own = segments.filter((s) => s.tree === tree)
      const reach = Math.min(...own.map((s) => shoreAt(s.bx, s.bz) - marshEnd(s.bx)))
      if (reach < 25) reaching++
    }
    expect(reaching).toBeGreaterThanOrEqual(5)
  })

  it('每条线段都接在前一条上（没有孤立的沟）', () => {
    const { segments } = tidalCreeks()
    const ends = new Set(segments.map((s) => `${s.bx.toFixed(4)}:${s.bz.toFixed(4)}`))
    const mouths = new Set<string>()
    for (const s of segments) {
      const start = `${s.ax.toFixed(4)}:${s.az.toFixed(4)}`
      if (!ends.has(start)) mouths.add(start)
    }
    expect(mouths.size).toBe(7)
  })

  it('沟心低于两岸', () => {
    const { segments } = tidalCreeks()
    const wide = segments.filter(
      (s) => s.wa > 3 && flatU(s.ax, s.az) > 0.1 && flatU(s.ax, s.az) < 0.9,
    )
    expect(wide.length).toBeGreaterThan(20)
    for (const s of wide.slice(0, 40)) {
      const dx = s.bx - s.ax,
        dz = s.bz - s.az
      const length = Math.hypot(dx, dz)
      const nx = -dz / length,
        nz = dx / length
      const off = s.wa / 2 + 3
      const centre = tidalHeight(s.ax, s.az)
      const banks = Math.min(
        tidalHeight(s.ax + nx * off, s.az + nz * off),
        tidalHeight(s.ax - nx * off, s.az - nz * off),
      )
      expect(centre).toBeLessThan(banks - 0.3)
    }
  })
})
