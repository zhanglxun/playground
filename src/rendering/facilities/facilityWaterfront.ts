import * as THREE from 'three'

import type { FacilityDefinition, FacilityInstance } from '../../domain/facilities/Facility'
import { resolveWaterfrontRoute } from '../../domain/facilities/Waterfront'
import type { MapGrid } from '../../domain/world/MapGrid'
import type { FacilityWaterfront } from './facilityModels/facilityModelTypes'

/**
 * 水上设施的码头、航道与绕行圆心，换算到设施局部坐标（builder 的 `waterfront` 输入）。
 *
 * - 领域层给的是世界偏航角；设施组绕 Y 转了 `-rotation`，局部偏航 = 世界偏航 + rotation；
 * - 绕行圆心取**地图中心**（翡翠孤峰即岛心），同样逆转到设施局部。
 *
 * 渲染器与几何测试共用这一份：测试自己拼参数就会漏掉某一项（第一版漏了圆心，绕岛航线
 * 根本没被测到）。解析不到返回 null，模型退回画廊的示意布局，而不是把码头伸进山里。
 */
export function resolveFacilityWaterfront(
  grid: MapGrid,
  instance: Pick<FacilityInstance, 'gridPosition' | 'rotation'>,
  definition: Pick<FacilityDefinition, 'footprint' | 'waterfront'>,
  waterY: number,
): FacilityWaterfront | null {
  if (!definition.waterfront) return null
  const route = resolveWaterfrontRoute(grid, instance, definition)
  if (!route) return null
  const angle = THREE.MathUtils.degToRad(instance.rotation)
  const mapX = grid.originWorldX + (grid.width * grid.cellSize) / 2
  const mapZ = grid.originWorldZ + (grid.height * grid.cellSize) / 2
  const dx = mapX - route.center.x
  const dz = mapZ - route.center.z
  const excursion = resolveExcursion(grid, definition, route, mapX, mapZ)
  return {
    heading: route.heading + angle,
    pierStart: route.pierStart,
    dock: route.dock,
    waterY,
    tourCenter: {
      x: dx * Math.cos(angle) + dz * Math.sin(angle),
      z: -dx * Math.sin(angle) + dz * Math.cos(angle),
    },
    // 设施局部坐标 = 世界坐标转 +rotation，按 atan2(z, x) 量的方位角就是减去 rotation；
    // 旋转不改变转向，两侧的可开弧度原样保留。
    excursion: excursion && { ...excursion, startAngle: excursion.startAngle - angle },
  }
}

const EXCURSION_STEP = 0.015
const EXCURSION_MARGIN = 0.05

/**
 * 沿岸远足弧线：以地图中心为圆心、过码头端再往外 `offset` 的圆，从码头端所在方位向两侧
 * 逐段检查 `[radius - bandInner, radius + bandOuter]` 这条带是否整片是开阔水面，一碰到
 * 浮桥、水屋（保护格）或沙洲就停，再留一点余量。两侧都不足 0.12 弧度就不远足。
 */
function resolveExcursion(
  grid: MapGrid,
  definition: Pick<FacilityDefinition, 'waterfront'>,
  route: NonNullable<ReturnType<typeof resolveWaterfrontRoute>>,
  mapX: number,
  mapZ: number,
): { radius: number; startAngle: number; sweepPlus: number; sweepMinus: number } | null {
  const config = definition.waterfront?.excursion
  if (!config) return null
  const dockX = route.center.x + Math.sin(route.heading) * route.dock
  const dockZ = route.center.z + Math.cos(route.heading) * route.dock
  const radius = Math.hypot(dockX - mapX, dockZ - mapZ) + config.offset
  const startAngle = Math.atan2(dockZ - mapZ, dockX - mapX)
  const open = (phi: number) => {
    for (let r = radius - config.bandInner; r <= radius + config.bandOuter; r += 1.5) {
      const cell = grid.worldToGrid({ x: mapX + Math.cos(phi) * r, z: mapZ + Math.sin(phi) * r })
      if (cell && grid.getTerrain(cell) !== 'water') return false
    }
    return true
  }
  const sweep = (direction: number) => {
    let reached = 0
    for (let d = EXCURSION_STEP; d <= config.maxSweep; d += EXCURSION_STEP) {
      if (!open(startAngle + direction * d)) break
      reached = d
    }
    return Math.max(0, reached - EXCURSION_MARGIN)
  }
  const sweepPlus = sweep(1)
  const sweepMinus = sweep(-1)
  if (Math.max(sweepPlus, sweepMinus) < 0.12) return null
  return { radius, startAngle, sweepPlus, sweepMinus }
}
