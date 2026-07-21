import { describe, expect, it } from 'vitest'

import { themeRegistry } from '../../index'
import { validateThemePack } from '../../validateThemePack'
import { PARIS_THEME_SAMPLE } from './parisThemeSample'

describe('PARIS_THEME_SAMPLE', () => {
  it('uses only the existing ThemePack contract and remains outside the playable registry', () => {
    expect(() => validateThemePack(PARIS_THEME_SAMPLE)).not.toThrow()
    expect(themeRegistry.list().map(({ id }) => id)).not.toContain(PARIS_THEME_SAMPLE.id)
  })

  it('configures Louvre, Seine, themed facilities, missions and events without a new domain system', () => {
    expect(PARIS_THEME_SAMPLE.scene.landmarks.map(({ id }) => id)).toEqual(
      expect.arrayContaining(['louvre-palace', 'louvre-glass-pyramid', 'eiffel-tower-silhouette']),
    )
    expect(PARIS_THEME_SAMPLE.scene.ambientElements).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'seine-river', kind: 'water' })]),
    )
    expect(PARIS_THEME_SAMPLE.facilities.definitions.carousel?.name).toBe('巴黎艺术旋转木马')
    expect(PARIS_THEME_SAMPLE.missions.definitions[0]?.title).toBe('第一眼卢浮宫')
    expect(PARIS_THEME_SAMPLE.events['visitor-surge'].name).toBe('艺术节游客潮')
  })

  it('creates a concept runtime with every configured landmark and ambient element', () => {
    const runtime = PARIS_THEME_SAMPLE.createWorld(PARIS_THEME_SAMPLE.world)
    const runtimeIds = new Set<string>()
    runtime.root.traverse((object) => {
      if (typeof object.userData.sceneElementId === 'string') {
        runtimeIds.add(object.userData.sceneElementId)
      }
    })
    const configuredIds = [
      ...PARIS_THEME_SAMPLE.scene.landmarks.map(({ id }) => id),
      ...PARIS_THEME_SAMPLE.scene.ambientElements.map(({ id }) => id),
    ]
    expect(configuredIds.every((id) => runtimeIds.has(id))).toBe(true)
    expect(() => runtime.update(10)).not.toThrow()
    runtime.dispose()
  })
})
