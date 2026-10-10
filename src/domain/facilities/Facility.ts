import type { GridCoordinate } from '../world/MapGrid'
import type { WaterfrontRequirement } from './Waterfront'

export type FacilityType =
  | 'carousel'
  | 'ferris-wheel'
  | 'roller-coaster'
  | 'drop-tower'
  | 'water-ride'
  | 'observation-tower'
  | 'harbour-cafe'
  | 'ice-cream-shop'
  | 'toilet'
  | 'bench'
  | 'trash-bin'
  | 'hot-air-balloon'
  | 'paragliding'
  | 'glacier-helicopter'
  | 'biplane-runway'
  | 'oasis-rest-stop'
  | 'clock-tower'
  | 'cottage-cluster'
  | 'popcorn-cart'
  | 'balloon-cart'
  | 'candy-kiosk'
  | 'ticket-kiosk'
  | 'circus-tent'
  | 'game-street'
  | 'entrance-gate'
  | 'celebration-plaza'
  | 'parade-base'
  | 'jet-ski'
  | 'parasail-tow'
  | 'seaplane'
  | 'alpine-railway'
  | 'alpine-ropeway'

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
  /** 0° 朝向下，入口是相对锚点且位于设施占地外的道路格。 */
  entranceOffset: GridCoordinate
  capacity: number
  cycleDurationSeconds: number
  ticketPrice: number
  excitement: number
  scenery: number
  familyFriendly: number
  unlockLevel: number
  modelKey: string
  /**
   * 观光类设施的空中航程：装饰性飞行可以离开自己占地多远（世界单位）。
   *
   * 只有会飞出去的设施才写这一项。它是**期望值**而不是保证值——渲染层会按
   * 设施在图上的位置把它夹到不飞出世界边界，模型画廊则会夹到格距以内
   * （见 M13 §11）。不写等于"不会离开自己的占地"。
   */
  flightRange?: number
  /**
   * 水上设施：必须建在海岸带外缘，码头伸向开阔水面（翡翠孤峰阶段 D）。
   * 不写等于普通陆上设施。见 `Waterfront.ts`。
   */
  waterfront?: WaterfrontRequirement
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
  /** Optional parade direction; missing in old saves means forward. */
  paradeReverse?: boolean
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
  if (
    !Number.isInteger(definition.entranceOffset.x) ||
    !Number.isInteger(definition.entranceOffset.y)
  ) {
    throw new TypeError('entranceOffset 必须使用整数网格坐标')
  }

  if (definition.buildCost < 0 || definition.ticketPrice < 0) {
    throw new RangeError('设施价格不能为负数')
  }

  if (definition.refundRate < 0 || definition.refundRate > 1) {
    throw new RangeError('refundRate 必须在 0 到 1 之间')
  }

  const waterfront = definition.waterfront
  if (
    waterfront &&
    !(
      waterfront.maxPierLength > 0 &&
      waterfront.dockReach >= 0 &&
      waterfront.lane.length > 0 &&
      waterfront.lane.minX <= 0 &&
      waterfront.lane.maxX >= 0
    )
  ) {
    throw new RangeError('waterfront 约束必须给出正的码头长度与航道长度，航道横向范围要跨过码头端')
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

export function getFacilityEntranceCoordinate(
  instance: Pick<FacilityInstance, 'gridPosition' | 'rotation'>,
  definition: Pick<FacilityDefinition, 'footprint' | 'entranceOffset'>,
): GridCoordinate {
  const { width, height } = definition.footprint
  const { x, y } = definition.entranceOffset
  const rotated = (() => {
    switch (instance.rotation) {
      case 0:
        return { x, y }
      case 90:
        return { x: height - 1 - y, y: x }
      case 180:
        return { x: width - 1 - x, y: height - 1 - y }
      case 270:
        return { x: y, y: width - 1 - x }
    }
  })()
  return {
    x: instance.gridPosition.x + rotated.x,
    y: instance.gridPosition.y + rotated.y,
  }
}
