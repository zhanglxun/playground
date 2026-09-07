import { describe, expect, it } from 'vitest'

import { MapGrid } from '../../domain/world/MapGrid'
import { validateThemePack } from '../validateThemePack'
import { GLACIER_AURORA_THEME } from './glacierAuroraTheme'
import {
  GLACIER_EDGE_PROTECTION_WIDTH,
  GLACIER_RADIUS_X,
  GLACIER_RADIUS_Z,
  classifyWorldPoint,
  glacierRadiusAt,
} from './glacierAuroraTerrain'

describe('冰川极光草稿 ThemePack', () => {
  it('通过完整 ThemePack 校验', () => {
    expect(() => validateThemePack(GLACIER_AURORA_THEME)).not.toThrow()
  })

  it('中央冰面连续可建，没有内部水道', () => {
    const grid = new MapGrid(GLACIER_AURORA_THEME.world.mapGrid)
    for (let x = -24; x <= 24; x += 2) {
      expect(classifyWorldPoint(x, 0)).toBe('buildable')
      const cell = grid.worldToGrid({ x, z: 0 })
      expect(cell && grid.isBuildable(cell)).toBe(true)
    }
  })

  it('椭圆边界分别锚定 60 与 46 世界单位，并有低幅不规则轮廓', () => {
    const east = glacierRadiusAt(0)
    const north = glacierRadiusAt(-Math.PI / 2)
    expect(east).toBeCloseTo(GLACIER_RADIUS_X, -1)
    expect(north).toBeCloseTo(GLACIER_RADIUS_Z, -1)
    expect(Math.abs(east - GLACIER_RADIUS_X)).toBeLessThan(3)
    expect(Math.abs(north - GLACIER_RADIUS_Z)).toBeLessThan(3)

    const angle = 0.7
    const radius = glacierRadiusAt(angle)
    expect(
      classifyWorldPoint(Math.cos(angle) * (radius + 0.2), Math.sin(angle) * (radius + 0.2)),
    ).toBe('water')
    expect(
      classifyWorldPoint(
        Math.cos(angle) * (radius - GLACIER_EDGE_PROTECTION_WIDTH / 2),
        Math.sin(angle) * (radius - GLACIER_EDGE_PROTECTION_WIDTH / 2),
      ),
    ).toBe('protected')
  })

  it('北侧与南侧冰体被保护，营地一带仍可建设', () => {
    expect(classifyWorldPoint(0, -30)).toBe('protected')
    expect(classifyWorldPoint(-10, 32)).toBe('protected')
    expect(classifyWorldPoint(32, 8)).toBe('buildable')
  })

  it('西南偏西的原冰拱位置已扩为连续、可建设的厚冰台', () => {
    // This point was outside the original shelf radius. It is intentionally
    // inside the modest western extension and remains clear of the north-wall
    // protection band, so the visual extension also contributes real capacity.
    expect(classifyWorldPoint(-60, -8)).toBe('buildable')
  })
})
