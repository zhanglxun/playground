import type { DecorationDefinition, DecorationInstance } from '../decorations/Decoration'
import type { GridCoordinate } from './MapGrid'

export class CharmField {
  constructor(private readonly cap = 30) {}
  getCharmAt(
    cell: GridCoordinate,
    decorations: readonly DecorationInstance[],
    definitions: Readonly<Record<string, DecorationDefinition>>,
  ): number {
    let total = 0
    for (const instance of decorations) {
      const definition = definitions[instance.definitionId]
      if (!definition) continue
      const charm = definition.charm ?? 0
      const radius = definition.charmRadius ?? 0
      const distance = Math.hypot(
        cell.x - instance.gridPosition.x,
        cell.y - instance.gridPosition.y,
      )
      if (distance > radius) continue
      total += radius === 0 ? charm : charm * (1 - distance / (radius + 1))
    }
    return Math.min(this.cap, Math.max(0, total))
  }
  getAverageCharm(
    cells: readonly GridCoordinate[],
    decorations: readonly DecorationInstance[],
    definitions: Readonly<Record<string, DecorationDefinition>>,
  ): number {
    if (!cells.length) return 0
    return (
      cells.reduce((sum, cell) => sum + this.getCharmAt(cell, decorations, definitions), 0) /
      cells.length
    )
  }
}
