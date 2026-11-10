import type { CellTerrain, CellTerrainOverride } from '../../domain/world/MapGrid'
import layout from './cliffFortressLayout.json'
import { containsPoint, distanceToPolygon, distanceToSegment } from '../shared/polygonField'
import { baySlopeHeight } from './cliffFortressLand'
import { wobble } from '../shared/proceduralMath'

export { containsPoint, distanceToSegment }

export type Point = readonly number[]
export const CLIFF_LAYOUT = layout
export const CLIFF_GRID = {
  width: 64,
  height: 96,
  cellSize: 2,
  originWorldX: -48,
  originWorldZ: -112,
  buildableRadius: 200,
}
/** 要塞礁岛的范围（`layout.fort`）：地面上与主岛连成一块，但整座是总部，保留给要塞。`margin` 是向外多算的一圈。 */
export function inFort(x: number, z: number, margin = 0): boolean {
  return (
    containsPoint(x, z, layout.fort) ||
    (margin > 0 && distanceToPolygon(x, z, layout.fort) < margin)
  )
}
/** 外岬（机场）的范围（`layout.outer`）：地面上与主岛经陆地颈连成一块，但整块是机场，不可建。 */
export function inOuter(x: number, z: number): boolean {
  return containsPoint(x, z, layout.outer)
}
export function shoreDistance(x: number, z: number): number {
  let distance = Infinity
  for (const polygon of [layout.waterMain])
    distance = Math.min(distance, distanceToPolygon(x, z, polygon))
  return distance
}
/** 崖沿装饰带宽度：离崖沿不到这么远不可建（只剩崖沿一线灌木），再往里就是防守用的可建带。 */
export const RIM_BAND = 1.6
/** 灯塔周围不可建的半径（灯塔、小屋、围栏）。 */
export const LIGHTHOUSE_ZONE = 11
/** 湾头保护区：缓坡、缓坡两端的崖沿渐变与村落都在这里，地面不是平的（地面契约），不可建。 */
const BAY_HEAD_ZONE = { x0: -9, x1: 19, z0: -2, z1: 25 }
/** 林地：离崖沿够远（≥ GROVE_MIN_SHORE）的内陆里按团块噪声划出的不可建地块，树木只长在这里与崖沿线上。 */
const GROVE_MIN_SHORE = 7
const GROVE_THRESHOLD = 0.6

/** 团块噪声（0～1）：林地与灌木共用，同一位置永远得到同一个值。 */
export function clumpNoise(x: number, z: number): number {
  return 0.5 + 0.5 * (wobble(x, z, 0.21) * 0.65 + wobble(x + 40, z - 17, 0.53) * 0.35)
}

/** 这一点是不是林地（内陆团块）；不检查是否在岛上。 */
export function isGrove(x: number, z: number): boolean {
  return shoreDistance(x, z) >= GROVE_MIN_SHORE && clumpNoise(x * 0.5, z * 0.5) > GROVE_THRESHOLD
}

/**
 * 格子分类。整个主岛平顶都是防守的建造区（与乐园一样全地图可建），只让开：
 * 崖沿装饰带（`RIM_BAND`）、湾头缓坡与村落（`BAY_HEAD_ZONE`）、跑道、灯塔、内陆林地。树木因此不会挡在崖边的炮位前面。
 * 要塞礁岛不可建——它整座是总部，只有角楼顶的 6 个固定位。
 */
export function terrainAt(x: number, z: number): CellTerrain {
  const inland = containsPoint(x, z, layout.main)
  if (!inland) return 'water'
  // 机场：外岬整块是机场（跑道、机坪、机库），防空火力走固定炮位，不开放自由建造。
  if (inOuter(x, z)) return 'background'
  // 要塞礁岛：整座是总部，不可建（只有角楼顶的 6 个固定位）；陆地颈接到它的那一头也让开一圈。
  if (inFort(x, z, 2.5)) return 'background'
  if (shoreDistance(x, z) < RIM_BAND) return 'background'
  // 湾头缓坡不在地面高度上，不能建（地面契约）；村落本来就坐在这里。
  // 按格（2×2）判断：格心在平顶上、一角伸进缓坡的格子也不行。
  for (const [dx, dz] of [
    [0, 0],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    if (baySlopeHeight(x + dx, z + dz) !== undefined) return 'protected'
  // Reservations follow the current exported landmark positions.
  if (
    (x > BAY_HEAD_ZONE.x0 &&
      x < BAY_HEAD_ZONE.x1 &&
      z > BAY_HEAD_ZONE.z0 &&
      z < BAY_HEAD_ZONE.z1) ||
    Math.hypot(x - layout.lighthouse[0]!, z - layout.lighthouse[1]!) < LIGHTHOUSE_ZONE ||
    isGrove(x, z)
  )
    return 'protected'
  return 'buildable'
}
export function cliffTerrainOverrides(): CellTerrainOverride[] {
  const result: CellTerrainOverride[] = []
  for (let y = 0; y < CLIFF_GRID.height; y++)
    for (let x = 0; x < CLIFF_GRID.width; x++) {
      const wx = CLIFF_GRID.originWorldX + (x + 0.5) * 2,
        wz = CLIFF_GRID.originWorldZ + (y + 0.5) * 2
      const terrain = terrainAt(wx, wz)
      if (terrain !== 'buildable') result.push({ coordinate: { x, y }, terrain })
    }
  return result
}
