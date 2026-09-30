import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { FacilityInstance } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { PlacedFacilityRenderer } from '../../rendering/facilities/PlacedFacilityRenderer'
import { JADE_SUMMIT, cellCentre, jadePeakHeight, jadeTerrainAt } from './jadePeakTerrain'
import { JADE_PEAK_THEME } from './jadePeakTheme'

/**
 * 翡翠孤峰的直升机不能飞进山里（0.6.1，用户截图）。
 *
 * 直升机的巡航高度相对停机坪定，环线扫到山腰就在岩壁里。主题配了 `world.terrainHeightAt`，
 * 渲染器据此保持离地间隙。这里用**真实地形**：挑几个靠近山脚的真实可建格，飞满一整圈。
 */
const grid = new MapGrid(JADE_PEAK_THEME.world.mapGrid)

/** 离峰顶 55～80 的可建格里，按到峰顶的距离均匀挑几个。 */
function padsNearTheMountain(count: number) {
  const candidates: { x: number; y: number; distance: number }[] = []
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++) {
      const [wx, wz] = cellCentre(x, y)
      // 直升机停机坪要一块 2×2，简化为四格都可建。
      if (
        ![
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ].every(([dx, dy]) => {
          const [cx, cz] = cellCentre(x + dx!, y + dy!)
          return jadeTerrainAt(cx, cz) === 'buildable'
        })
      )
        continue
      const distance = Math.hypot(wx - JADE_SUMMIT[0], wz - JADE_SUMMIT[2])
      if (distance >= 55 && distance <= 80) candidates.push({ x, y, distance })
    }
  candidates.sort((a, b) => a.distance - b.distance)
  const step = Math.max(1, Math.floor(candidates.length / count))
  return Array.from(
    { length: count },
    (_, i) => candidates[Math.min(candidates.length - 1, i * step)]!,
  )
}

describe('jade peak helicopter tour (0.6.1)', () => {
  it('configures the terrain sampler for this theme, and only as a real height field', () => {
    expect(JADE_PEAK_THEME.world.terrainHeightAt).toBe(jadePeakHeight)
  })

  const FLYERS = ['glacier-helicopter', 'biplane-runway', 'hot-air-balloon', 'paragliding'] as const

  it.each(FLYERS)(
    '%s: a whole tour from pads at the foot stays above the real mountain',
    (definitionId) => {
      expect(JADE_PEAK_THEME.facilities.definitions[definitionId]).toBeDefined()
      const pads = padsNearTheMountain(5)
      expect(pads.length).toBe(5)
      let overMountainFrames = 0
      for (const pad of pads) {
        const scene = new THREE.Scene()
        const renderer = new PlacedFacilityRenderer(
          scene,
          grid,
          JADE_PEAK_THEME.facilities.definitions,
          JADE_PEAK_THEME.world.environment.groundSurfaceY,
          {},
          JADE_PEAK_THEME.world.environment.waterLevel,
          false,
          JADE_PEAK_THEME.world.waterMarkers,
          JADE_PEAK_THEME.world.terrainHeightAt,
        )
        const instance: FacilityInstance = {
          id: `${definitionId}-${pad.x}-${pad.y}`,
          definitionId,
          gridPosition: { x: pad.x, y: pad.y },
          rotation: 0,
          status: 'running',
          level: 1,
          durability: 1,
          queueVisitorIds: [],
          ridingVisitorIds: [],
          totalRevenue: 0,
        }
        renderer.sync([instance])
        const rendered = [
          ...(renderer as unknown as { rendered: Map<string, unknown> }).rendered.values(),
        ][0] as { parts: { animatedRoot: THREE.Object3D; group: THREE.Group } }
        const world = new THREE.Vector3()
        for (let t = 0; t < 400; t += 0.1) {
          renderer.update(0.1)
          rendered.parts.group.updateMatrixWorld(true)
          rendered.parts.animatedRoot.getWorldPosition(world)
          const ground = jadePeakHeight(world.x, world.z)
          const padGround = jadePeakHeight(
            rendered.parts.group.position.x,
            rendered.parts.group.position.z,
          )
          if (ground - padGround > 3) {
            overMountainFrames++
            // 目标间隙 5，抬升有响应时间与平滑，留 2 的容差。
            expect(world.y - ground, `pad ${pad.x},${pad.y} t=${t.toFixed(1)}`).toBeGreaterThan(3)
          }
        }
        renderer.dispose()
      }
      // 直升机的环线一定扫得到山（用户截图就是它）；其余几类只要飞到山上就必须满足间隙。
      if (definitionId === 'glacier-helicopter') expect(overMountainFrames).toBeGreaterThan(30)
    },
  )
})
