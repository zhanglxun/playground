import {
  scatterCloudShadows,
  scatterMistPuffs,
  type CloudShadow,
  type MistPuff,
} from '../shared/softMist'
import { LAKES, lakeOutline, outlineContains } from './newZealandLakes'
import { AORAKI_SUMMIT, rangeGullyDepth, rangeHeightAt } from './newZealandRange'
import {
  CELL_SIZE,
  MAP_HEIGHT,
  MAP_WIDTH,
  MILFORD_FIORD,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  cellCenter,
  rectCenter,
} from './newZealandTerrain'

/**
 * 新西兰的软边雾与云影：布点全部读地形自己的函数，不写坐标。
 *
 * - **阿尔卑斯沟雾**：聚在山面侵蚀沟的谷底（`rangeGullyDepth` 为负、高度 7～34），
 *   冷湿空气顺沟谷积聚，本来就是真实雾带的位置。
 * - **湖面晨雾**：四座冰川湖各铺一层贴水的薄雾——湖水比空气暖的清晨，蒸出来的岚。
 * - **峡湾雾**：米尔福德峡湾的狭缝里，雾沿水道挤成一线。
 * - **云影**：整座岛上空缓缓漂过的暗斑，让大片平原有明暗起伏。
 *
 * 时段与天气门控在共用件里（清晨浓、正午散、雾/雨天再现），这里只回答"哪里"。
 */

const MIST_MAX_OPACITY = 0.42

export function alpineGullyMist(groundY: number): MistPuff[] {
  return scatterMistPuffs({
    area: { x: AORAKI_SUMMIT.x + 2, z: AORAKI_SUMMIT.z + 6, halfX: 34, halfZ: 92 },
    count: 30,
    lift: 2.2,
    seedBase: 131,
    surfaceAt: (x, z) => {
      const height = rangeHeightAt(x, z)
      if (height < 7 || height > 34) return undefined
      if (rangeGullyDepth(x, z) > -1.6) return undefined
      return groundY + height
    },
  })
}

export function lakeMist(groundY: number): MistPuff[] {
  const puffs: MistPuff[] = []
  LAKES.forEach((lake, index) => {
    const outline = lakeOutline(lake)
    puffs.push(
      ...scatterMistPuffs({
        area: {
          x: (outline.minX + outline.maxX) / 2,
          z: (outline.minZ + outline.maxZ) / 2,
          halfX: (outline.maxX - outline.minX) / 2,
          halfZ: (outline.maxZ - outline.minZ) / 2,
        },
        count: 5,
        lift: 0.9,
        width: [12, 20],
        height: [3, 4.6],
        spacing: 9,
        seedBase: 211 + index * 37,
        wisp: true,
        // 只在水面内侧起雾，不盖到岸上的可建格。
        surfaceAt: (x, z) => (outlineContains(outline, x, z) ? groundY + 0.4 : undefined),
      }),
    )
  })
  return puffs
}

export function fiordMist(groundY: number): MistPuff[] {
  const centre = rectCenter(MILFORD_FIORD)
  const min = cellCenter(MILFORD_FIORD.minX, MILFORD_FIORD.minY)
  const max = cellCenter(MILFORD_FIORD.maxX, MILFORD_FIORD.maxY)
  return scatterMistPuffs({
    area: {
      x: centre.x,
      z: centre.z,
      halfX: (max.x - min.x) / 2,
      halfZ: (max.z - min.z) / 2,
    },
    count: 5,
    lift: 1.4,
    width: [9, 14],
    height: [3.2, 4.4],
    spacing: 7,
    seedBase: 331,
    wisp: true,
    surfaceAt: () => groundY + 0.4,
  })
}

export function newZealandMistPuffs(groundY: number): MistPuff[] {
  return [...alpineGullyMist(groundY), ...lakeMist(groundY), ...fiordMist(groundY)]
}

export const NEW_ZEALAND_MIST_MAX_OPACITY = MIST_MAX_OPACITY

/** 云影漂过的范围：整张地图，略向四周外扩，云影漂入漂出画面而不是凭空出现。 */
export const CLOUD_SHADOW_AREA = {
  minX: ORIGIN_WORLD_X - 20,
  maxX: ORIGIN_WORLD_X + MAP_WIDTH * CELL_SIZE + 20,
  minZ: ORIGIN_WORLD_Z - 20,
  maxZ: ORIGIN_WORLD_Z + MAP_HEIGHT * CELL_SIZE + 20,
}

/** 西风带：云影自西向东漂，略偏南。 */
export const CLOUD_SHADOW_WIND: readonly [number, number] = [0.94, 0.34]

export function newZealandCloudShadows(): CloudShadow[] {
  return scatterCloudShadows(CLOUD_SHADOW_AREA, 26, 43)
}
