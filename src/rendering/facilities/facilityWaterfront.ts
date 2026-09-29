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
  markers: readonly (readonly [number, number])[] = [],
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
    // 水面标记物换到设施局部；只留附近的，免得每台设施都背着全图的浮标。
    markers: markers
      .filter(([x, z]) => Math.hypot(x - route.center.x, z - route.center.z) < 260)
      .map(([x, z]) => {
        const mx = x - route.center.x
        const mz = z - route.center.z
        return {
          x: mx * Math.cos(angle) + mz * Math.sin(angle),
          z: -mx * Math.sin(angle) + mz * Math.cos(angle),
        }
      }),
  }
}

const EXCURSION_STEP = 0.015
const EXCURSION_MARGIN = 0.05
const OFFSET_STEP = 3
/** 能横向开出去多少弧度才算"值得远足"：再短就只是出港兜一下。 */
const GOOD_SWEEP = 0.3

type Excursion = { radius: number; startAngle: number; sweepPlus: number; sweepMinus: number }

/**
 * 远足弧线：以地图中心为圆心、过码头端再往外 `offset` 的圆。
 *
 * `offset` 从 `offsetMax` 往里逐档试：每档先查出港通道（码头端沿径向到弧线外沿，左右各
 * 3）是否整片是开阔水面——越过礁环时沙洲会挡住——再从码头端所在方位向两侧逐段检查
 * `[radius - bandInner, radius + bandOuter]` 这条水带，碰到浮桥、水屋（保护格）或沙洲就停。
 * 取第一档能横向开出 `GOOD_SWEEP` 的（越远越好）；都不够就取横向路程最长的一档；两侧都
 * 不足 0.12 弧度就不远足。
 */
function resolveExcursion(
  grid: MapGrid,
  definition: Pick<FacilityDefinition, 'waterfront'>,
  route: NonNullable<ReturnType<typeof resolveWaterfrontRoute>>,
  mapX: number,
  mapZ: number,
): Excursion | null {
  const config = definition.waterfront?.excursion
  if (!config) return null
  const dockX = route.center.x + Math.sin(route.heading) * route.dock
  const dockZ = route.center.z + Math.cos(route.heading) * route.dock
  const dockRadius = Math.hypot(dockX - mapX, dockZ - mapZ)
  const startAngle = Math.atan2(dockZ - mapZ, dockX - mapX)
  const isWater = (phi: number, r: number) => {
    const cell = grid.worldToGrid({ x: mapX + Math.cos(phi) * r, z: mapZ + Math.sin(phi) * r })
    return !cell || grid.getTerrain(cell) === 'water'
  }
  let fallback: Excursion | null = null
  const reachOf = (e: Excursion) => Math.max(e.sweepPlus, e.sweepMinus) * e.radius
  for (let offset = config.offsetMax; offset >= config.offsetMin; offset -= OFFSET_STEP) {
    const radius = dockRadius + offset
    let corridor = true
    for (let r = dockRadius + 4; r <= radius + config.bandOuter && corridor; r += 1.5)
      for (const side of [-3, 0, 3])
        if (!isWater(startAngle + side / r, r)) {
          corridor = false
          break
        }
    if (!corridor) continue
    const open = (phi: number) => {
      for (let r = radius - config.bandInner; r <= radius + config.bandOuter; r += 1.5)
        if (!isWater(phi, r)) return false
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
    const candidate = { radius, startAngle, sweepPlus: sweep(1), sweepMinus: sweep(-1) }
    const best = Math.max(candidate.sweepPlus, candidate.sweepMinus)
    if (best >= GOOD_SWEEP) return candidate
    if (best >= 0.12 && (!fallback || reachOf(candidate) > reachOf(fallback))) fallback = candidate
  }
  return fallback
}
