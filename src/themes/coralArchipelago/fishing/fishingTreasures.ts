import { findIsland, shorePoint, type ArchipelagoLayout } from '../archipelagoGeometry'
import { archipelagoBerths, isArchipelagoNavigable } from '../archipelagoNavigation'
import { DISCOVERIES, type Treasure } from './fishingRules'

/** 宝物点和海图碎片点的位置（规划 1.13.0 T6a、1.14.0），从地形推导，不手写坐标。 */
export interface TreasureSpot {
  treasure: Treasure
  x: number
  z: number
}

/** 宝物点四周这么远都得是能开船的水面：船要停得过去。 */
const CLEARANCE = 3
const BERTH_CLEARANCE = 9

/**
 * 从岛的 `bearing` 方向贴着岸往外找：第一个四周都能开船、离泊位够远的浅水点。
 * 这个方向不行就左右各偏一点再找（岸线有湾有岬）。
 */
export function treasureSpots(layout: ArchipelagoLayout): TreasureSpot[] {
  const berths = archipelagoBerths(layout)
  const open = (x: number, z: number) => {
    if (!isArchipelagoNavigable(layout, x, z)) return false
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4
      if (!isArchipelagoNavigable(layout, x + Math.cos(a) * CLEARANCE, z + Math.sin(a) * CLEARANCE))
        return false
    }
    return berths.every((berth) => Math.hypot(berth.x - x, berth.z - z) >= BERTH_CLEARANCE)
  }
  return DISCOVERIES.map((treasure) => {
    const island = findIsland(layout, treasure.island)
    for (const delta of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2])
      for (const offset of [5, 6.5, 8, 10, 12, 15]) {
        const [x, z] = shorePoint(island, treasure.bearing + delta, offset)
        if (open(x, z)) return { treasure, x, z }
      }
    throw new Error(`找不到 ${treasure.id} 的宝物点`)
  })
}
