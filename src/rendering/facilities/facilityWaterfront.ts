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
  const dx = grid.originWorldX + (grid.width * grid.cellSize) / 2 - route.center.x
  const dz = grid.originWorldZ + (grid.height * grid.cellSize) / 2 - route.center.z
  return {
    heading: route.heading + angle,
    pierStart: route.pierStart,
    dock: route.dock,
    waterY,
    tourCenter: {
      x: dx * Math.cos(angle) + dz * Math.sin(angle),
      z: -dx * Math.sin(angle) + dz * Math.cos(angle),
    },
  }
}
