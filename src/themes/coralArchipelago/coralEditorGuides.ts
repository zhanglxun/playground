import type { EditorGuide } from '../types'
import type { ArchipelagoLayout } from './archipelagoGeometry'
import { archipelagoFerries } from './archipelagoFerry'
import {
  ARCHIPELAGO_CRUISE,
  HARD_BOUNDARY_RADIUS,
  SEA_CENTRE,
  SOFT_BOUNDARY_RADIUS,
} from './archipelagoNavigation'
import { freighterRoute } from './blindBox/freighterRoute'
import { groundSites } from './fishing/fishingGrounds'

/**
 * 珊瑚群岛在场景编辑器里的参考线（2026-11-08）：航行边界的两个圈（俯视是圆，斜着看就是椭圆）、
 * 货轮的航线、小艇自动巡游的航线、渡轮航线。摆钓场 / 发射台的位置时对着它们看，
 * 就知道会不会挡住货轮的路、会不会摆到航行范围外面。
 */
const circle = (radius: number, segments = 160): [number, number][] =>
  Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2
    return [SEA_CENTRE.x + Math.cos(a) * radius, SEA_CENTRE.z + Math.sin(a) * radius]
  })

export function coralEditorGuides(layout: ArchipelagoLayout): EditorGuide[] {
  const sites = groundSites(layout)
  const route = freighterRoute(layout, sites)
  const freighter: [number, number][] = []
  for (let d = 0; d < route.length; d += 6) {
    const p = route.poseAt(d)
    freighter.push([p.x, p.z])
  }
  const guides: EditorGuide[] = [
    {
      id: 'soft-boundary',
      label: `柔性边界（半径 ${SOFT_BOUNDARY_RADIUS}，船到这里开始减速、被带回）`,
      color: 0xffb347,
      closed: true,
      points: circle(SOFT_BOUNDARY_RADIUS),
    },
    {
      id: 'hard-boundary',
      label: `硬边界（半径 ${HARD_BOUNDARY_RADIUS}，再往外开不过去）`,
      color: 0xff5a4a,
      closed: true,
      points: circle(HARD_BOUNDARY_RADIUS),
    },
    { id: 'freighter-route', label: '货轮航线', color: 0x4be28a, closed: true, points: freighter },
    {
      id: 'cruise-route',
      label: '小艇自动巡游航线',
      color: 0x59c8ff,
      closed: true,
      points: ARCHIPELAGO_CRUISE.points.map((p) => [p.x, p.z] as [number, number]),
    },
  ]
  archipelagoFerries(layout).forEach((ferry, i) =>
    guides.push({
      id: `ferry-${i}`,
      label: `渡轮航线 ${i + 1}`,
      color: 0xd9a6ff,
      closed: false,
      points: ferry.route.map(([x, z]) => [x, z] as [number, number]),
    }),
  )
  return guides
}
