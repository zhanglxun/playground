import type { BufferGeometry } from 'three'

export type Point = readonly [number, number, number]
/** Geometry ownership passes to the caller. No materials, UVs or global scene state. */
export interface TowerLevel {
  base: BufferGeometry
  head: BufferGeometry
  headY: number
  muzzle: Point
  /** Base radius; rotating head may overhang it. */
  footprint: number
}
export interface TowerModel {
  levels: readonly [TowerLevel, TowerLevel, TowerLevel]
}
export interface BoatModel {
  geometry: BufferGeometry
  /** Full envelope including oars, flag and bowsprit, centered on the waterline origin. */
  length: number
  width: number
  mast: Point
  wakeAnchor: Point
  guns?: readonly Point[]
  emitter?: Point
}

/** One waterline-centered ship; flag geometry is local to flagPivot. */
export interface MothershipModel {
  hull: BufferGeometry
  rig: BufferGeometry
  sails?: BufferGeometry
  missiles?: readonly Point[]
  flag: BufferGeometry
  flagPivot: Point
  addons: readonly [null, BufferGeometry | null, BufferGeometry | null]
  deckSlots: readonly Point[]
  davits: readonly { pivot: Point; drop: Point }[]
  bossDeck: Point
  broadside: readonly Point[]
  crewSlots?: readonly CrewSlot[]
  length: number
  width: number
  deckY: number
}

/** One model per upgrade tier; geometry belongs to the caller. */
export interface TierModel {
  base: BufferGeometry
  head: BufferGeometry | null
  headY: number
  muzzle: Point | null
  footprint: number
  spin?: { pivot: Point; axis: 'y'; speed: number }
}

/** Crew position in ship-local coordinates; pose is an index into CrewModel.figures. */
export interface CrewSlot {
  at: Point
  facing: number
  pose: number
}
export interface CrewModel {
  figures: readonly BufferGeometry[]
  height: number
}

/** Caller-owned logistics unit/prop geometry; +x forward, ground/waterline centered. */
export interface UnitModel {
  geometry: BufferGeometry
  length: number
  width: number
  height: number
}

export interface AirUnitModel {
  body: BufferGeometry
  rotor: BufferGeometry | null
  rotorPivot: Point | null
  rotorAxis: 'x' | 'y'
  hardpoint: Point
  length: number
  width: number
  height: number
}
export interface SeaObstacleModel {
  geometry: BufferGeometry
  broken: BufferGeometry | null
  length: number
  width: number
  height: number
}
