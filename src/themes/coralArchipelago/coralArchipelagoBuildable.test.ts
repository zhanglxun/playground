import { describe, expect, it } from 'vitest'

import {
  createFacilityInstance,
  getRotatedFootprint,
  type FacilityRotation,
} from '../../domain/facilities/Facility'
import type { FacilityDefinition } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { resolveFacilityWaterfront } from '../../rendering/facilities/facilityWaterfront'
import { ARCHIPELAGO_LAYOUT, archipelagoHeight, shorePoint } from './archipelagoGeometry'
import { CORAL_ARCHIPELAGO_THEME as theme } from './coralArchipelagoTheme'

/**
 * 阶段 B：建造岛装不装得下一个乐园（照翡翠孤峰 B1 的做法，在动美术之前做）。
 *
 * 用主题真正交给游戏的网格和设施目录：
 * 1. 可建区从入口出发是否一整块连通；
 * 2. 目录里每一种陆上设施是否都摆得下；
 * 3. 每一种水上设施是否都能找到合法岸边和航道（走游戏同一套 `checkFacilityPlacement`）；
 * 4. 贪心摆满，件数够不够一个乐园；
 * 5. 快艇的远足航线不会压到任何一座岛的陆地（格网外一律当水，见主题文件里的格网说明）。
 */

const grid = new MapGrid(theme.world.mapGrid)
const definitions = Object.values(theme.facilities.definitions) as FacilityDefinition[]
const landDefinitions = definitions.filter((definition) => !definition.waterfront)
const waterDefinitions = definitions.filter((definition) => definition.waterfront)
/** 会「开到外海」远足的快艇类；水上飞机在空中飞，滑行航道已由放置校验管住。 */
const excursionDefinitions = waterDefinitions.filter(
  (definition) => definition.waterfront?.excursion,
)
const ROTATIONS: FacilityRotation[] = [0, 90, 180, 270]

/**
 * 从入口出发走可建格；码头格（不可建、但永远算路）也能走，并且能坐渡轮跳到对岸的码头格。
 * 礁石滩、瞭望岛的可建区只能这样到达。
 */
function reachableFromEntrance(): Set<string> {
  const links = theme.world.ferryLinks ?? []
  const key = (cell: { x: number; y: number }) => `${cell.x}:${cell.y}`
  const piers = new Map<string, { x: number; y: number }[]>()
  for (const link of links) {
    piers.set(key(link.from), [...(piers.get(key(link.from)) ?? []), link.to])
    piers.set(key(link.to), [...(piers.get(key(link.to)) ?? []), link.from])
  }
  const start = theme.world.entrance
  const seen = new Set([key(start)])
  const queue = [start]
  while (queue.length) {
    const cell = queue.shift()!
    const next = [
      { x: cell.x + 1, y: cell.y },
      { x: cell.x - 1, y: cell.y },
      { x: cell.x, y: cell.y + 1 },
      { x: cell.x, y: cell.y - 1 },
      ...(piers.get(key(cell)) ?? []),
    ]
    for (const candidate of next) {
      if (seen.has(key(candidate))) continue
      if (!grid.isBuildable(candidate) && !piers.has(key(candidate))) continue
      seen.add(key(candidate))
      queue.push(candidate)
    }
  }
  return seen
}

function canPlace(definition: FacilityDefinition): boolean {
  const occupancy = new MapOccupancy(grid)
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++)
      for (const rotation of ROTATIONS) {
        const instance = createFacilityInstance('fit-test', definition, { x, y }, rotation)
        if (occupancy.checkFacilityPlacement(instance, definition).valid) return true
      }
  return false
}

describe('珊瑚群岛建造岛（阶段 B）', () => {
  const reachable = reachableFromEntrance()
  let buildable = 0
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++) if (grid.isBuildable({ x, y })) buildable++

  it('reaches every buildable cell from the entrance, the two small islands by ferry', () => {
    const piers = new Set(
      (theme.world.ferryLinks ?? []).flatMap((link) =>
        [link.from, link.to].map((c) => `${c.x}:${c.y}`),
      ),
    )
    expect(piers.size).toBe(3)
    expect(reachable.size).toBe(buildable + piers.size)
  })

  it('has room for every land facility in the catalogue', () => {
    const missing = landDefinitions.filter((definition) => !canPlace(definition))
    expect(
      missing.map((d) => `${d.id} ${d.footprint.width}x${d.footprint.height}`),
      '这些设施在建造岛上放不下',
    ).toEqual([])
  })

  it.each(waterDefinitions.map((definition) => [definition.id, definition] as const))(
    'finds a shore and an open-water route for %s',
    (_id, definition) => {
      expect(canPlace(definition)).toBe(true)
    },
  )

  it('keeps every island inside the grid and centres the grid on the build island', () => {
    // 远足绕行圆心 = 格网中心；格网外被当成水。两条都依赖格网的摆法。
    const centreX = grid.originWorldX + grid.width / 2,
      centreZ = grid.originWorldZ + grid.height / 2
    const build = ARCHIPELAGO_LAYOUT.islands.find((island) => island.id === 'build')!
    expect(Math.abs(centreX - build.center[0])).toBeLessThan(1)
    expect(Math.abs(centreZ - build.center[1])).toBeLessThan(1)
    for (const island of ARCHIPELAGO_LAYOUT.islands)
      for (let i = 0; i < 64; i++) {
        const [x, z] = shorePoint(island, (i / 64) * Math.PI * 2, 1)
        expect(grid.worldToGrid({ x, z }), `${island.id} 的岸线落在格网外`).not.toBeNull()
      }
  })

  it.each(excursionDefinitions.map((definition) => [definition.id, definition] as const))(
    'never routes the %s excursion across another island',
    (_id, definition) => {
      const occupancy = new MapOccupancy(grid)
      let checked = 0
      // 沿建造岛一圈的岸边各摆一次：水上设施要贴着岸，往陆地里收 2～5 格逐档试，
      // 每个方位取第一个合法的位置与朝向。
      for (let i = 0; i < 48; i++) {
        let placed = false
        for (const inset of [-2, -3, -4, -5]) {
          if (placed) break
          const [sx, sz] = shorePoint(ARCHIPELAGO_LAYOUT.islands[0]!, (i / 48) * Math.PI * 2, inset)
          const cell = grid.worldToGrid({ x: sx, z: sz })
          if (!cell) continue
          for (const rotation of ROTATIONS) {
            const instance = createFacilityInstance('excursion-test', definition, cell, rotation)
            if (!occupancy.checkFacilityPlacement(instance, definition).valid) continue
            placed = true
            const excursion = resolveFacilityWaterfront(grid, instance, definition, 0)?.excursion
            if (!excursion) break
            // 弧线在设施局部坐标里；换回世界：圆心 = 格网中心，方位角加回 rotation。
            const centreX = grid.originWorldX + grid.width / 2,
              centreZ = grid.originWorldZ + grid.height / 2
            const start = excursion.startAngle + (instance.rotation * Math.PI) / 180
            for (const [direction, sweep] of [
              [1, excursion.sweepPlus],
              [-1, excursion.sweepMinus],
            ] as const)
              for (let d = 0; d <= sweep; d += 0.01) {
                const phi = start + direction * d
                const x = centreX + Math.cos(phi) * excursion.radius,
                  z = centreZ + Math.sin(phi) * excursion.radius
                expect(
                  archipelagoHeight(ARCHIPELAGO_LAYOUT, x, z),
                  `${x.toFixed(1)},${z.toFixed(1)}`,
                ).toBeLessThan(0)
              }
            checked++
            break
          }
        }
      }
      expect(checked).toBeGreaterThan(8)
    },
  )

  it('fits a park worth of facilities', () => {
    const taken = new Set<string>()
    let total = 0
    const sorted = landDefinitions
      .slice()
      .sort(
        (a, b) => b.footprint.width * b.footprint.height - a.footprint.width * a.footprint.height,
      )
    for (const definition of sorted)
      for (const rotation of [0, 90] as const) {
        const { width, height } = getRotatedFootprint(definition.footprint, rotation)
        for (let y = 0; y + height <= grid.height; y++)
          for (let x = 0; x + width <= grid.width; x++) {
            let fits = true
            for (let dy = 0; fits && dy < height; dy++)
              for (let dx = 0; fits && dx < width; dx++) {
                const key = `${x + dx}:${y + dy}`
                if (!reachable.has(key) || taken.has(key)) fits = false
              }
            if (!fits) continue
            for (let dy = 0; dy < height; dy++)
              for (let dx = 0; dx < width; dx++) taken.add(`${x + dx}:${y + dy}`)
            total++
          }
      }
    // 与翡翠孤峰同一条下限：每种设施至少一件，还得摆得下几十件才谈得上经营。
    expect(total).toBeGreaterThan(40)
    expect(taken.size / buildable).toBeGreaterThan(0.85)
  })
})
