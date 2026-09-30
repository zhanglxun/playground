import * as THREE from 'three'

import { createCoastField, createCoastSea, type CoastSea } from '../shared/coastSea'
import { containsPoint } from '../shared/polygonField'
import { smoothstep } from '../shared/proceduralMath'
import { GROUND_Y, islandAt } from './cliffFortressLand'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

/**
 * 崖岛要塞的海：共用的离岸距离海（`shared/coastSea.ts`），按概念图配三层水色——
 * 外海钴蓝、沿岸一圈青绿浅台、湾里玉绿。
 *
 * 和新西兰的两处不同：
 *
 * - **没有沙滩斜坡。** 新西兰的海床从陆地板面边缘起、先爬一段干沙滩再入水；崖岛的岸是
 *   崖，那段斜坡会从崖沿斜着铺出去、把崖面整个盖住。这里海床从一开始就在水下，
 *   崖面扫到 -3 深，穿过海床。
 * - **颜色按位置分区。** 水深只是离岸距离的函数，湾里和外岸同样的距离水深一样；
 *   湾的玉绿按到湾心的距离另外叠上去。
 *
 * 沙滩（R7）、礁石（R5）进来之后，只要改 `isLand` 就行：礁石算陆地，泡沫自己会绕它一圈。
 */

export const CLIFF_WATER_Y = CLIFF_LAYOUT.waterY

/** 陆架尽头：离岸超过这么远就是深海。 */
const SHELF_END = 44
/** 浅台的外缘：概念图里岸边那圈青绿色大约这么宽。 */
const SHELF_BREAK = 12

/** 离岸距离 → 水深。崖脚下就已经在水下 1.1，浅台缓降，过了台缘陡降到深海。 */
export function cliffSeaDepth(distance: number): number {
  return (
    1.1 +
    1.9 * smoothstep(distance, 0, SHELF_BREAK) +
    7.4 * smoothstep(distance, SHELF_BREAK - 2, SHELF_END)
  )
}

const BAY_CENTRE: readonly number[] = CLIFF_LAYOUT.bay.boatWaterCenter

/** 湾的"湾度"：湾心为 1，出了湾口为 0。椭圆按湾的实际形状拉长（沿 z）。 */
export function bayWeight(x: number, z: number): number {
  const dx = (x - BAY_CENTRE[0]!) / 14
  const dz = (z - (BAY_CENTRE[1]! + 2)) / 19
  return 1 - smoothstep(Math.hypot(dx, dz), 0.55, 1.15)
}

const COLOURS = {
  shoreRock: new THREE.Color(0x6f8a7c),
  turquoise: new THREE.Color(0x3fbfb4),
  shelf: new THREE.Color(0x2a9ab0),
  cobalt: new THREE.Color(0x1d5f9c),
  deep: new THREE.Color(0x174c86),
  jade: new THREE.Color(0x5fd3b8),
  reef: new THREE.Color(0x245f63),
}

/** 深海面的颜色必须等于海床在陆架尽头的颜色，否则两者交界处有一圈色阶。 */
export const CLIFF_ABYSS_COLOUR = COLOURS.deep

export function cliffSeaBedColour(
  depth: number,
  x: number,
  z: number,
  out: THREE.Color,
): THREE.Color {
  out.copy(COLOURS.shoreRock)
  out.lerp(COLOURS.turquoise, smoothstep(depth, 1.1, 1.6))
  out.lerp(COLOURS.shelf, smoothstep(depth, 2.2, 3.4))
  out.lerp(COLOURS.cobalt, smoothstep(depth, 3.6, 6.5))
  out.lerp(COLOURS.deep, smoothstep(depth, 7.5, 10.2))
  // 浅台上的暗礁斑：概念图的青绿浅台里满是深色礁斑（湾口一带最多）。两个频率叠加，
  // 大块成片、小块成点；只在浅台上，深水里不画。
  const broad =
    0.5 + 0.5 * Math.sin(x * 0.19 + Math.sin(z * 0.13) * 1.7) * Math.sin(z * 0.21 - x * 0.08)
  const fine =
    0.5 + 0.5 * Math.sin(x * 0.61 + Math.sin(z * 0.47) * 1.3) * Math.sin(z * 0.57 - x * 0.21)
  const patch = Math.max(broad - 0.5, fine - 0.62) * 2.2
  const shelfBand = smoothstep(depth, 1.2, 1.7) * (1 - smoothstep(depth, 3.4, 5))
  out.lerp(COLOURS.reef, Math.min(0.8, Math.max(0, patch)) * shelfBand)
  // 湾里的玉绿压过上面所有层：湾是全岛最浅最亮的水。
  out.lerp(COLOURS.jade, bayWeight(x, z) * 0.85 * (1 - smoothstep(depth, 6, 9)))
  return out
}

/** 距离场范围：陆地四周各留陆架宽度再加 8 的海，不然海床在场边被截断。 */
const MARGIN = SHELF_END + 12
export const CLIFF_SEA_FIELD = {
  x0: -27 - MARGIN,
  z0: -117 - MARGIN,
  width: 92 + MARGIN * 2,
  height: 215 + MARGIN * 2,
}

/**
 * @param rocks 露出水面的礁石 `[x, z, 半径]`：在距离场里算陆地，泡沫与浅色会绕它们一圈。
 * @param beach 湾头沙滩的平面轮廓：也算陆地，冲刷带从水线起。
 */
export function createCliffSea(
  rocks: ReadonlyArray<readonly [number, number, number]> = [],
  beach: ReadonlyArray<readonly [number, number]> = [],
): CoastSea {
  // 礁石按 4 单位格子分桶，采样时只查所在格与邻格。
  const buckets = new Map<string, Array<readonly [number, number, number]>>()
  const key = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`
  for (const rock of rocks) {
    const k = key(rock[0], rock[1])
    if (!buckets.has(k)) buckets.set(k, [])
    buckets.get(k)!.push(rock)
  }
  const onRock = (x: number, z: number) => {
    const cx = Math.floor(x / 4),
      cz = Math.floor(z / 4)
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (const [rx, rz, r] of buckets.get(`${cx + dx},${cz + dz}`) ?? [])
          if (Math.hypot(x - rx, z - rz) < r) return true
    return false
  }
  const field = createCoastField({
    // 沙滩也算陆地：冲刷带从水线起，而不是从坡脚起。
    isLand: (x, z) =>
      islandAt(x, z) !== undefined ||
      onRock(x, z) ||
      (beach.length > 2 && containsPoint(x, z, beach)),
    ...CLIFF_SEA_FIELD,
  })
  const sea = createCoastSea({
    id: 'cliff',
    groundY: GROUND_Y,
    waterY: CLIFF_WATER_Y,
    field,
    centre: { x: 10, z: -10 },
    waveFade: [160, 360],
    surfaceEdge: [900, 1400],
    shelfEnd: SHELF_END,
    depthAt: cliffSeaDepth,
    bedColour: cliffSeaBedColour,
    abyssDepth: cliffSeaDepth(SHELF_END) + 0.2,
    abyssColour: CLIFF_ABYSS_COLOUR,
    surfaceColour: 0x3f9ab4,
    planeSize: 3400,
    // 岛只有两百多单位长：新西兰那套涟漪波长 13～33，在这里是一道道横跨浅台的高光笔触。
    rippleFrequency: 3.2,
    rippleStrength: 0.55,
    surfaceRoughness: 0.5,
    // 概念图的白沫只紧贴岸线与礁石：一条贴着崖脚的冲刷带，不要外圈破浪
    // （在这个尺度下它读成满浅台的白色笔触）。
    surf: [{ near: 0.3, far: 7.5, strength: 1.7, patchy: false }],
  })
  sea.root.userData.sceneElementId = 'cliff-water'
  sea.root.name = '深海、浅台与湾'
  return sea
}
