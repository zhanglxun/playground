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
}
