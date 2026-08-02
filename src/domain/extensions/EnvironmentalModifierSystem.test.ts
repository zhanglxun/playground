import { describe, expect, it } from 'vitest'

import type { EnvironmentalModifierExtension } from './ThemeExtensionTypes'
import { EnvironmentalModifierSystem } from './EnvironmentalModifierSystem'

const ecoSeason: EnvironmentalModifierExtension = {
  id: 'pasture-season-cycle',
  name: '牧场生态季节',
  kind: 'environmental-modifier',
  modifier: 'eco-season',
  targetElementIds: ['south-island-pasture', 'alpine-discovery-trail'],
  intensity: 0.65,
}

describe('EnvironmentalModifierSystem', () => {
  it('停用状态：extensions 为空数组时完全不激活', () => {
    const system = new EnvironmentalModifierSystem([])
    expect(system.isActive).toBe(false)
    expect(system.getElementResponses('spring')).toEqual([])
    expect(system.getResponsesForElement('south-island-pasture', 'spring')).toEqual([])
  })

  it('不拥有自己的时钟：响应完全由外部传入的季节参数决定，是纯函数', () => {
    const system = new EnvironmentalModifierSystem([ecoSeason])
    const spring = system.getResponsesForElement('south-island-pasture', 'spring')
    const winter = system.getResponsesForElement('south-island-pasture', 'winter')
    expect(spring).toEqual([
      {
        elementId: 'south-island-pasture',
        extensionId: ecoSeason.id,
        modifier: 'eco-season',
        season: 'spring',
        intensity: 0.65,
      },
    ])
    expect(winter[0]?.season).toBe('winter')
    // 反复以同一季节查询必须得到完全相同的结果（无内部可变状态）
    expect(system.getResponsesForElement('south-island-pasture', 'spring')).toEqual(spring)
  })

  it('按 targetElementIds 展开为逐元素响应表', () => {
    const system = new EnvironmentalModifierSystem([ecoSeason])
    const responses = system.getElementResponses('autumn')
    expect(responses.map((response) => response.elementId).sort()).toEqual(
      ['alpine-discovery-trail', 'south-island-pasture'].sort(),
    )
    expect(responses.every((response) => response.intensity === 0.65)).toBe(true)
  })

  it('未被任何扩展引用的元素返回空响应', () => {
    const system = new EnvironmentalModifierSystem([ecoSeason])
    expect(system.getResponsesForElement('unrelated-element', 'summer')).toEqual([])
  })
})
