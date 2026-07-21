import { describe, expect, it } from 'vitest'
import { validateThemePack } from '../validateThemePack'
import { PARIS_THEME } from './parisTheme'

describe('Paris theme', () => {
  it('注册完整场景元素、内容包与超过 60% 的建设留白', () => {
    expect(() => validateThemePack(PARIS_THEME)).not.toThrow()
    expect(PARIS_THEME.initialState.minimumBuildableRatio).toBeGreaterThanOrEqual(0.6)
    expect(PARIS_THEME.content?.zonePacks.map(({ id }) => id)).toEqual([
      'art-garden',
      'seine-riverside',
    ])
    expect(Object.keys(PARIS_THEME.content?.decorations ?? {})).toHaveLength(8)
    expect(PARIS_THEME.missions.definitions).toHaveLength(4)
  })

  it('正式世界工厂创建全部稳定场景 id，且船只随时间移动', () => {
    const runtime = PARIS_THEME.createWorld(PARIS_THEME.world)
    const runtimeIds = new Set<string>()
    runtime.root.traverse((object) => {
      if (typeof object.userData.sceneElementId === 'string')
        runtimeIds.add(object.userData.sceneElementId)
    })
    for (const item of [...PARIS_THEME.scene.landmarks, ...PARIS_THEME.scene.ambientElements])
      expect(runtimeIds.has(item.id), item.id).toBe(true)
    let boatGroup: typeof runtime.root | undefined
    runtime.root.traverse((object) => {
      if (object.userData.sceneElementId === 'seine-boats')
        boatGroup = object as typeof runtime.root
    })
    const firstBoat = boatGroup?.children[0]
    const initialX = firstBoat?.position.x
    runtime.update(12)
    expect(firstBoat?.position.x).not.toBe(initialX)
    runtime.dispose()
  })
})
