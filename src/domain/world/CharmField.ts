import type { DecorationDefinition, DecorationInstance } from '../decorations/Decoration'
import type { GridCoordinate } from './MapGrid'

/** 与装饰 charm/charmRadius 同构的额外魅力源，例如动物群栖息地。 */
export interface CharmSource {
  gridPosition: GridCoordinate
  charm: number
  charmRadius: number
}

export class CharmField {
  constructor(private readonly cap = 30) {}
  getCharmAt(
    cell: GridCoordinate,
    decorations: readonly DecorationInstance[],
    definitions: Readonly<Record<string, DecorationDefinition>>,
    extraSources: readonly CharmSource[] = [],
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
    for (const source of extraSources) {
      const distance = Math.hypot(cell.x - source.gridPosition.x, cell.y - source.gridPosition.y)
      if (distance > source.charmRadius) continue
      total +=
        source.charmRadius === 0
          ? source.charm
          : source.charm * (1 - distance / (source.charmRadius + 1))
    }
    return Math.min(this.cap, Math.max(0, total))
  }
  getAverageCharm(
    cells: readonly GridCoordinate[],
    decorations: readonly DecorationInstance[],
    definitions: Readonly<Record<string, DecorationDefinition>>,
    extraSources: readonly CharmSource[] = [],
  ): number {
    if (!cells.length) return 0
    return (
      cells.reduce(
        (sum, cell) => sum + this.getCharmAt(cell, decorations, definitions, extraSources),
        0,
      ) / cells.length
    )
  }
}
