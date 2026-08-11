import {
  getDecorationOccupiedCells,
  type DecorationDefinition,
  type DecorationInstance,
} from '../decorations/Decoration'
import type { GridCoordinate } from '../world/MapGrid'
import { MapGrid } from '../world/MapGrid'

export interface EnclosedHabitat {
  cells: GridCoordinate[]
  anchor: GridCoordinate
  /** 可保证圆形游走仍留在围栏内的保守半径，单位为网格格。 */
  movementRadius: number
}

const DIRECTIONS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
] as const

const keyOf = ({ x, y }: GridCoordinate) => `${x}:${y}`

/**
 * 把指定装饰占用的格子视为围栏，使用从地图海岸/边缘向内的洪泛填充寻找封闭空间。
 * 这让牧场由玩家实际围出来，而不是只凭“附近摆了几个牧场装饰”来猜测。
 */
export function detectEnclosedHabitats(
  mapGrid: MapGrid,
  decorations: readonly DecorationInstance[],
  definitions: Readonly<Record<string, DecorationDefinition>>,
  boundaryDecorationId: string,
  minimumCells = 1,
): EnclosedHabitat[] {
  const fenceKeys = new Set<string>()
  for (const instance of decorations) {
    if (instance.definitionId !== boundaryDecorationId) continue
    const definition = definitions[instance.definitionId]
    if (!definition) continue
    for (const cell of getDecorationOccupiedCells(instance, definition)) fenceKeys.add(keyOf(cell))
  }
  if (fenceKeys.size < 4) return []

  const buildableKeys = new Set<string>()
  mapGrid.forEachBuildableCell((cell) => buildableKeys.add(keyOf(cell)))
  const exterior = new Set<string>()
  const pending: GridCoordinate[] = []

  mapGrid.forEachBuildableCell((cell) => {
    if (fenceKeys.has(keyOf(cell))) return
    const touchesMapExterior = DIRECTIONS.some(({ x, y }) => {
      const neighbor = { x: cell.x + x, y: cell.y + y }
      return !mapGrid.isInBounds(neighbor) || !mapGrid.isBuildable(neighbor)
    })
    if (touchesMapExterior) {
      exterior.add(keyOf(cell))
      pending.push(cell)
    }
  })

  while (pending.length > 0) {
    const cell = pending.shift()!
    for (const direction of DIRECTIONS) {
      const neighbor = { x: cell.x + direction.x, y: cell.y + direction.y }
      const key = keyOf(neighbor)
      if (!buildableKeys.has(key) || fenceKeys.has(key) || exterior.has(key)) continue
      exterior.add(key)
      pending.push(neighbor)
    }
  }

  const interior = new Set(
    [...buildableKeys].filter((key) => !fenceKeys.has(key) && !exterior.has(key)),
  )
  const habitats: EnclosedHabitat[] = []
  while (interior.size > 0) {
    const first = interior.values().next().value as string
    const [firstX = 0, firstY = 0] = first.split(':').map(Number)
    const component: GridCoordinate[] = []
    const componentPending = [{ x: firstX, y: firstY }]
    interior.delete(first)
    while (componentPending.length > 0) {
      const cell = componentPending.shift()!
      component.push(cell)
      for (const direction of DIRECTIONS) {
        const neighbor = { x: cell.x + direction.x, y: cell.y + direction.y }
        const key = keyOf(neighbor)
        if (!interior.delete(key)) continue
        componentPending.push(neighbor)
      }
    }
    if (component.length < minimumCells) continue
    habitats.push(createHabitat(component, fenceKeys, buildableKeys))
  }

  return habitats.sort((left, right) => right.cells.length - left.cells.length)
}

function createHabitat(
  cells: GridCoordinate[],
  fenceKeys: ReadonlySet<string>,
  buildableKeys: ReadonlySet<string>,
): EnclosedHabitat {
  const cellKeys = new Set(cells.map(keyOf))
  let bestCell = cells[0]!
  let bestClearance = 0
  for (const candidate of cells) {
    let clearance = Number.POSITIVE_INFINITY
    for (const cell of cells) {
      if (
        DIRECTIONS.some(({ x, y }) => {
          const neighborKey = keyOf({ x: cell.x + x, y: cell.y + y })
          return (
            fenceKeys.has(neighborKey) ||
            (buildableKeys.has(neighborKey) && !cellKeys.has(neighborKey))
          )
        })
      ) {
        clearance = Math.min(clearance, Math.hypot(candidate.x - cell.x, candidate.y - cell.y))
      }
    }
    if (clearance > bestClearance) {
      bestClearance = clearance
      bestCell = candidate
    }
  }
  return {
    cells,
    anchor: { x: bestCell.x, y: bestCell.y },
    movementRadius: Math.max(0.35, bestClearance - 0.35),
  }
}
