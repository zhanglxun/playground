import type { FacilityFootprint, FacilityRotation } from '../facilities/Facility'
import type { GridCoordinate } from '../world/MapGrid'

export interface DecorationDefinition {
  id: string
  category: 'decoration'
  name: string
  /** Compact visual identifier shown in the build menu. */
  menuIcon: string
  description: string
  buildCost: number
  refundRate: number
  footprint: FacilityFootprint
  zonePackId?: string
  charm?: number
  charmRadius?: number
  animated?: boolean
  nightGlow?: boolean
  interaction?: 'photo' | 'wish' | 'none'
  modelKey: string
}

export interface DecorationInstance {
  id: string
  definitionId: string
  gridPosition: GridCoordinate
  rotation: FacilityRotation
}

export function validateDecorationDefinition(definition: DecorationDefinition): void {
  if (
    !definition.id.trim() ||
    !definition.name.trim() ||
    !definition.menuIcon.trim() ||
    !definition.description.trim()
  )
    throw new Error('装饰定义缺少必要文案')
  if (definition.category !== 'decoration') throw new Error(`装饰 ${definition.id} 分类无效`)
  if (!Number.isFinite(definition.buildCost) || definition.buildCost < 0)
    throw new Error(`装饰 ${definition.id} 建造价格无效`)
  if (
    !Number.isFinite(definition.refundRate) ||
    definition.refundRate < 0 ||
    definition.refundRate > 1
  )
    throw new Error(`装饰 ${definition.id} 退款比例无效`)
  if (
    !Number.isInteger(definition.footprint.width) ||
    !Number.isInteger(definition.footprint.height) ||
    definition.footprint.width < 1 ||
    definition.footprint.height < 1
  )
    throw new Error(`装饰 ${definition.id} 占地无效`)
  if (!definition.modelKey.trim()) throw new Error(`装饰 ${definition.id} 缺少模型键`)
  if ((definition.charm ?? 0) < 0 || (definition.charmRadius ?? 0) < 0)
    throw new Error(`装饰 ${definition.id} 魅力配置无效`)
}

export function getDecorationOccupiedCells(
  instance: Pick<DecorationInstance, 'gridPosition' | 'rotation'>,
  definition: Pick<DecorationDefinition, 'footprint'>,
): GridCoordinate[] {
  const rotated = instance.rotation === 90 || instance.rotation === 270
  const width = rotated ? definition.footprint.height : definition.footprint.width
  const height = rotated ? definition.footprint.width : definition.footprint.height
  const cells: GridCoordinate[] = []
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      cells.push({ x: instance.gridPosition.x + x, y: instance.gridPosition.y + y })
  return cells
}
