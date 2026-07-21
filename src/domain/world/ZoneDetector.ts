import {
  getDecorationOccupiedCells,
  type DecorationDefinition,
  type DecorationInstance,
} from '../decorations/Decoration'
import type { GridCoordinate } from './MapGrid'

export interface ZoneDetectionDefinition {
  id: string
  zoneDetection: { minCount: number; adjacency: 4 | 8 }
}

export interface FormedZone {
  id: string
  zonePackId: string
  memberIds: string[]
  cells: GridCoordinate[]
}

export function detectZones(
  zone: ZoneDetectionDefinition,
  decorations: readonly DecorationInstance[],
  definitions: Readonly<Record<string, DecorationDefinition>>,
): FormedZone[] {
  const nodes = decorations.filter((item) => definitions[item.definitionId]?.zonePackId === zone.id)
  const occupied = new Map<string, { instance: DecorationInstance; cells: GridCoordinate[] }>()
  for (const instance of nodes)
    occupied.set(instance.id, {
      instance,
      cells: getDecorationOccupiedCells(instance, definitions[instance.definitionId]!),
    })
  const visited = new Set<string>()
  const result: FormedZone[] = []
  for (const id of occupied.keys()) {
    if (visited.has(id)) continue
    const pending = [id]
    const component: string[] = []
    visited.add(id)
    while (pending.length) {
      const current = pending.shift()!
      component.push(current)
      for (const candidate of occupied.keys()) {
        if (
          visited.has(candidate) ||
          !areAdjacent(
            occupied.get(current)!.cells,
            occupied.get(candidate)!.cells,
            zone.zoneDetection.adjacency,
          )
        )
          continue
        visited.add(candidate)
        pending.push(candidate)
      }
    }
    if (component.length >= zone.zoneDetection.minCount) {
      const cells = component.flatMap((memberId) => occupied.get(memberId)!.cells)
      result.push({
        id: `${zone.id}:${[...component].sort().join('+')}`,
        zonePackId: zone.id,
        memberIds: component,
        cells,
      })
    }
  }
  return result
}

function areAdjacent(
  a: readonly GridCoordinate[],
  b: readonly GridCoordinate[],
  adjacency: 4 | 8,
): boolean {
  return a.some((left) =>
    b.some((right) => {
      const dx = Math.abs(left.x - right.x)
      const dy = Math.abs(left.y - right.y)
      return adjacency === 4 ? dx + dy === 1 : Math.max(dx, dy) === 1
    }),
  )
}
