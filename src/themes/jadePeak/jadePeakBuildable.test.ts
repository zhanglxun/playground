import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { getRotatedFootprint } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { JADE_PEAK_THEME } from './jadePeakTheme'
import { JADE_GRID, jadeBuildableStats } from './jadePeakTerrain'

/**
 * 阶段 B1：这个岛装不装得下一个乐园。
 *
 * 崖岛要塞从立项到停摆都没做过这件事——玩法验证一路拖到最后，结果它永远毕不了业。
 * 这里在**动美术之前**用真实设施目录实测三件事：
 *
 * 1. 可建区是不是**一块连通的区域**（不是被山脚和沙滩切碎的几块孤岛）。
 * 2. 那条环**最窄处有几格**——太窄就摆不下大设施，也铺不了双向路。
 * 3. 把整份设施目录贪心摆进去，**摆得下几件**。
 *
 * 断言只卡住"能玩"的下限；具体数字打进报告供调岛形时参考。
 */

interface Cell {
  x: number
  y: number
}

/** 用主题真正交给游戏的网格（含生活节点保护格），而不是裸高度场。 */
function buildableMask(): boolean[][] {
  const grid = new MapGrid(JADE_PEAK_THEME.world.mapGrid)
  const mask: boolean[][] = []
  for (let y = 0; y < JADE_GRID.height; y++) {
    const row: boolean[] = []
    for (let x = 0; x < JADE_GRID.width; x++) row.push(grid.isBuildable({ x, y }))
    mask.push(row)
  }
  return mask
}

/** 从入口四邻接泛洪，返回连通到入口的可建格。 */
function reachableFrom(mask: boolean[][], start: Cell): Set<string> {
  const seen = new Set<string>()
  const queue: Cell[] = [start]
  seen.add(`${start.x}:${start.y}`)
  while (queue.length) {
    const { x, y } = queue.shift()!
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx,
        ny = y + dy
      const key = `${nx}:${ny}`
      if (nx < 0 || ny < 0 || nx >= JADE_GRID.width || ny >= JADE_GRID.height) continue
      if (seen.has(key) || !mask[ny]![nx]) continue
      seen.add(key)
      queue.push({ x: nx, y: ny })
    }
  }
  return seen
}

/**
 * 环的最窄处：对每个可建格，量它在四个正方向上能连续走多远，取「径向厚度」的最小值。
 *
 * 环状可建区的关键尺寸不是面积而是**宽度**——宽度不够，再大的面积也摆不下设施。
 */
function narrowestRun(mask: boolean[][], reachable: Set<string>): number {
  let narrowest = Infinity
  for (let y = 0; y < JADE_GRID.height; y++)
    for (let x = 0; x < JADE_GRID.width; x++) {
      if (!reachable.has(`${x}:${y}`)) continue
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ] as const) {
        let run = 1
        for (let s = 1; mask[y + dy * s]?.[x + dx * s]; s++) run++
        for (let s = 1; mask[y - dy * s]?.[x - dx * s]; s++) run++
        narrowest = Math.min(narrowest, run)
      }
    }
  return narrowest
}

/** 贪心装箱：按占地从大到小扫描摆放，返回每种设施摆下的件数。 */
function greedyPack(reachable: Set<string>) {
  const taken = new Set<string>()
  const fits = (x: number, y: number, w: number, h: number) => {
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) {
        const key = `${x + dx}:${y + dy}`
        if (!reachable.has(key) || taken.has(key)) return false
      }
    return true
  }
  const placed: Record<string, number> = {}
  const catalogue = Object.values(FACILITY_DEFINITIONS)
    .slice()
    .sort((a, b) => b.footprint.width * b.footprint.height - a.footprint.width * a.footprint.height)
  for (const definition of catalogue) {
    for (const rotation of [0, 90] as const) {
      const { width, height } = getRotatedFootprint(definition.footprint, rotation)
      for (let y = 0; y + height <= JADE_GRID.height; y++)
        for (let x = 0; x + width <= JADE_GRID.width; x++) {
          if (!fits(x, y, width, height)) continue
          for (let dy = 0; dy < height; dy++)
            for (let dx = 0; dx < width; dx++) taken.add(`${x + dx}:${y + dy}`)
          placed[definition.id] = (placed[definition.id] ?? 0) + 1
        }
    }
  }
  return { placed, used: taken.size }
}

describe('jade peak buildable ring (stage B1)', () => {
  const mask = buildableMask()
  const entrance = JADE_PEAK_THEME.world.entrance
  const reachable = reachableFrom(mask, entrance)
  const stats = jadeBuildableStats()
  const buildable = mask.flat().filter(Boolean).length

  it('keeps the whole coastal ring reachable from the entrance', () => {
    // 环被切断的话，玩家从入口走不到另一半，乐园就分成了互不相通的两块。
    // 保护格（小舍庭院、石径、树干）也不能把环切断。
    expect(reachable.size).toBe(buildable)
  })

  it('gives up at most 5% of the ring to the living landmarks', () => {
    expect(buildable).toBeGreaterThan(stats.cells * 0.95)
  })

  it('has room for every facility in the catalogue', () => {
    // **不拿"最窄处"当闸门**：任何有机形状的尖端都会出现 1 格宽的格子，那是轮廓的正常
    // 产物，不代表环不可用。真正要问的是"每种设施摆不摆得下"，所以逐个单独试放。
    // 最窄处只作为报告里的诊断数据，供调岛形时参考。
    const missing = Object.values(FACILITY_DEFINITIONS).filter((definition) => {
      for (const rotation of [0, 90] as const) {
        const { width, height } = getRotatedFootprint(definition.footprint, rotation)
        for (let y = 0; y + height <= JADE_GRID.height; y++)
          for (let x = 0; x + width <= JADE_GRID.width; x++) {
            let ok = true
            for (let dy = 0; ok && dy < height; dy++)
              for (let dx = 0; dx < width; dx++)
                if (!reachable.has(`${x + dx}:${y + dy}`)) {
                  ok = false
                  break
                }
            if (ok) return false
          }
      }
      return true
    })
    expect(
      missing.map((d) => `${d.id} ${d.footprint.width}x${d.footprint.height}`),
      '这些设施在海岸带上放不下',
    ).toEqual([])
  })

  it('fits a park worth of facilities', () => {
    const { placed, used } = greedyPack(reachable)
    const total = Object.values(placed).reduce((n, v) => n + v, 0)
    writeFileSync(
      '/tmp/jade-b1.json',
      JSON.stringify(
        {
          可建格: stats.cells,
          可建面积: stats.area,
          入口: entrance,
          从入口可达: reachable.size,
          环最窄处格数: narrowestRun(mask, reachable),
          目录种类: Object.keys(FACILITY_DEFINITIONS).length,
          最大设施: (() => {
            const biggest = Object.values(FACILITY_DEFINITIONS).reduce((a, b) =>
              a.footprint.width * a.footprint.height > b.footprint.width * b.footprint.height
                ? a
                : b,
            )
            return `${biggest.id} ${biggest.footprint.width}x${biggest.footprint.height}`
          })(),
          贪心摆放件数: total,
          占用格: used,
          利用率: `${((used / stats.cells) * 100).toFixed(0)}%`,
          分项: placed,
        },
        null,
        1,
      ),
    )
    // 一个乐园的下限：目录里每种设施至少能各摆一件，还得摆得下几十件才谈得上经营。
    expect(total).toBeGreaterThan(40)
  })
})
