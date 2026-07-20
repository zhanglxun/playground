import type { GridCoordinate } from '../world/MapGrid'

export type VisitorType = 'child' | 'family' | 'adventure' | 'sightseeing'
export type VisitorState =
  | 'entering'
  | 'choosing-target'
  | 'walking'
  | 'queueing'
  | 'riding'
  | 'shopping'
  | 'resting'
  | 'using-facility'
  | 'wandering'
  | 'leaving'
  | 'exited'

export interface VisitorTarget {
  kind: 'facility' | 'exit' | 'wander'
  entityId?: string
  coordinate: GridCoordinate
}

export interface VisitorInstance {
  id: string
  name: string
  type: VisitorType
  happiness: number
  hunger: number
  energy: number
  budget: number
  target: VisitorTarget | null
  state: VisitorState
  currentPath: GridCoordinate[]
  pathIndex: number
  pathProgress: number
  currentGridPosition: GridCoordinate
  visitedFacilityIds: string[]
  enteredAtGameSeconds: number
  pathRoadVersion: number
}

export interface CreateVisitorOptions {
  id: string
  name: string
  type?: VisitorType
  entrance: GridCoordinate
  enteredAtGameSeconds: number
  budget?: number
}

const clampNeed = (value: number): number => Math.min(Math.max(value, 0), 100)

export function createVisitorInstance(options: CreateVisitorOptions): VisitorInstance {
  if (!options.id.trim()) throw new Error('游客必须包含 id')
  if (!options.name.trim()) throw new Error('游客必须包含名称')
  if (!Number.isFinite(options.enteredAtGameSeconds) || options.enteredAtGameSeconds < 0) {
    throw new RangeError('入园时间必须是非负有限数')
  }
  const budget = options.budget ?? 80
  if (!Number.isFinite(budget) || budget < 0) throw new RangeError('游客预算不能为负数')

  return {
    id: options.id,
    name: options.name,
    type: options.type ?? 'child',
    happiness: clampNeed(75),
    hunger: clampNeed(15),
    energy: clampNeed(90),
    budget,
    target: null,
    state: 'entering',
    currentPath: [],
    pathIndex: 0,
    pathProgress: 0,
    currentGridPosition: { ...options.entrance },
    visitedFacilityIds: [],
    enteredAtGameSeconds: options.enteredAtGameSeconds,
    pathRoadVersion: -1,
  }
}

export function resetVisitorInstance(
  visitor: VisitorInstance,
  options: CreateVisitorOptions,
): void {
  Object.assign(visitor, createVisitorInstance(options))
}

export function cloneVisitor(visitor: VisitorInstance): VisitorInstance {
  return {
    ...visitor,
    target: visitor.target
      ? { ...visitor.target, coordinate: { ...visitor.target.coordinate } }
      : null,
    currentPath: visitor.currentPath.map((coordinate) => ({ ...coordinate })),
    currentGridPosition: { ...visitor.currentGridPosition },
    visitedFacilityIds: [...visitor.visitedFacilityIds],
  }
}
