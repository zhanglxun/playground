import type { GridCoordinate } from '../world/MapGrid'

export type FacilityType =
  | 'carousel'
  | 'ferris-wheel'
  | 'roller-coaster'
  | 'ice-cream-shop'
  | 'toilet'
  | 'bench'
  | 'trash-bin'

export type FacilityCategory = 'ride' | 'shop' | 'public-facility'

export type FacilityRotation = 0 | 90 | 180 | 270

export interface FacilityFootprint {
  width: number
  height: number
}

export interface FacilityDefinition {
  id: string
  type: FacilityType
  category: FacilityCategory
  name: string
  description: string
  buildCost: number
  refundRate: number
  footprint: FacilityFootprint
  capacity: number
  cycleDurationSeconds: number
  ticketPrice: number
  excitement: number
  scenery: number
  familyFriendly: number
  unlockLevel: number
  modelKey: string
}

export type FacilityStatus =
  | 'closed'
  | 'idle'
  | 'boarding'
  | 'safety-check'
  | 'running'
  | 'unloading'
  | 'cleaning'
  | 'broken'
  | 'repairing'

export interface FacilityInstance {
  id: string
  definitionId: string
  gridPosition: GridCoordinate
  rotation: FacilityRotation
  status: FacilityStatus
  level: number
  durability: number
  queueVisitorIds: string[]
  ridingVisitorIds: string[]
  totalRevenue: number
  entranceNodeId?: string
  exitNodeId?: string
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} 必须是正整数`)
  }
}

export function validateFacilityDefinition(definition: FacilityDefinition): void {
  if (!definition.id.trim()) throw new Error('设施定义必须包含 id')
  if (!definition.name.trim()) throw new Error('设施定义必须包含名称')
  assertPositiveInteger(definition.footprint.width, 'footprint.width')
  assertPositiveInteger(definition.footprint.height, 'footprint.height')

  if (definition.buildCost < 0 || definition.ticketPrice < 0) {
    throw new RangeError('设施价格不能为负数')
  }

  if (definition.refundRate < 0 || definition.refundRate > 1) {
    throw new RangeError('refundRate 必须在 0 到 1 之间')
  }
}

export function createFacilityInstance(
  id: string,
  definition: FacilityDefinition,
  gridPosition: GridCoordinate,
  rotation: FacilityRotation = 0,
): FacilityInstance {
  if (!id.trim()) throw new Error('设施实例必须包含 id')
  validateFacilityDefinition(definition)

  return {
    id,
    definitionId: definition.id,
    gridPosition: { ...gridPosition },
    rotation,
    status: 'closed',
    level: 1,
    durability: 100,
    queueVisitorIds: [],
    ridingVisitorIds: [],
    totalRevenue: 0,
  }
}

export function getRotatedFootprint(
  footprint: FacilityFootprint,
  rotation: FacilityRotation,
): FacilityFootprint {
  return rotation === 90 || rotation === 270
    ? { width: footprint.height, height: footprint.width }
    : { ...footprint }
}

export function getFacilityOccupiedCells(
  instance: Pick<FacilityInstance, 'gridPosition' | 'rotation'>,
  definition: Pick<FacilityDefinition, 'footprint'>,
): GridCoordinate[] {
  const footprint = getRotatedFootprint(definition.footprint, instance.rotation)
  const cells: GridCoordinate[] = []

  for (let y = 0; y < footprint.height; y += 1) {
    for (let x = 0; x < footprint.width; x += 1) {
      cells.push({
        x: instance.gridPosition.x + x,
        y: instance.gridPosition.y + y,
      })
    }
  }

  return cells
}
