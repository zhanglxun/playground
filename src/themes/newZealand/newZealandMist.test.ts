import { describe, expect, it } from 'vitest'

import { LAKES, lakeOutline, outlineContains } from './newZealandLakes'
import {
  CLOUD_SHADOW_AREA,
  alpineGullyMist,
  fiordMist,
  lakeMist,
  newZealandCloudShadows,
  newZealandMistPuffs,
} from './newZealandMist'
import { rangeGullyDepth, rangeHeightAt } from './newZealandRange'
import { NEW_ZEALAND_THEME } from './newZealandTheme'

const GROUND_Y = NEW_ZEALAND_THEME.world.environment.groundSurfaceY

describe('新西兰软边雾与云影（0.7.0 R5）', () => {
  it('布点是确定性的', () => {
    expect(newZealandMistPuffs(GROUND_Y)).toEqual(newZealandMistPuffs(GROUND_Y))
    expect(newZealandCloudShadows()).toEqual(newZealandCloudShadows())
  })

  it('阿尔卑斯沟雾聚在山面沟谷的谷底，浮在山面之上', () => {
    const puffs = alpineGullyMist(GROUND_Y)
    expect(puffs.length).toBeGreaterThanOrEqual(20)
    for (const puff of puffs) {
      const height = rangeHeightAt(puff.x, puff.z)
      expect(height).toBeGreaterThanOrEqual(7)
      expect(height).toBeLessThanOrEqual(34)
      expect(rangeGullyDepth(puff.x, puff.z)).toBeLessThanOrEqual(-1.6)
      expect(puff.y).toBeGreaterThan(GROUND_Y + height + 2)
    }
  })

  it('湖面晨雾只在水面之内，四座湖都有', () => {
    const puffs = lakeMist(GROUND_Y)
    for (const lake of LAKES) {
      const outline = lakeOutline(lake)
      const own = puffs.filter((p) => outlineContains(outline, p.x, p.z))
      expect(own.length, lake.name).toBeGreaterThanOrEqual(2)
    }
    for (const puff of puffs) {
      expect(LAKES.some((lake) => outlineContains(lakeOutline(lake), puff.x, puff.z))).toBe(true)
      expect(puff.wisp).toBe(true)
    }
  })

  it('峡湾雾有几缕，且贴着水面', () => {
    const puffs = fiordMist(GROUND_Y)
    expect(puffs.length).toBeGreaterThanOrEqual(3)
    for (const puff of puffs) expect(puff.y - GROUND_Y).toBeLessThan(3)
  })

  it('雾团数量克制：整岛不超过 60 片，一个实例化批次', () => {
    expect(newZealandMistPuffs(GROUND_Y).length).toBeLessThanOrEqual(60)
  })

  it('云影都在漂移范围之内', () => {
    const shadows = newZealandCloudShadows()
    expect(shadows.length).toBeGreaterThanOrEqual(20)
    for (const s of shadows) {
      expect(s.x).toBeGreaterThanOrEqual(CLOUD_SHADOW_AREA.minX)
      expect(s.x).toBeLessThanOrEqual(CLOUD_SHADOW_AREA.maxX)
      expect(s.z).toBeGreaterThanOrEqual(CLOUD_SHADOW_AREA.minZ)
      expect(s.z).toBeLessThanOrEqual(CLOUD_SHADOW_AREA.maxZ)
    }
  })
})
