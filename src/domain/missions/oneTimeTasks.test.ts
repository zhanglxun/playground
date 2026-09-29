import { describe, expect, it } from 'vitest'

import { themeRegistry } from '../../themes'
import type { ExplorationSiteExtension } from '../extensions/ThemeExtensionTypes'
import { buildOneTimeTaskDefinitions } from './oneTimeTasks'
import { TutorialMissionSystem, validateMissionDefinitions } from './TutorialMissionSystem'

function explorationSitesOf(extensions: readonly { kind: string }[] | undefined) {
  return (extensions ?? []).filter(
    (extension): extension is ExplorationSiteExtension => extension.kind === 'exploration-site',
  )
}

describe('一次性任务合并后的 id 与目标校验', () => {
  it.each(themeRegistry.list().map((theme) => [theme.id, theme] as const))(
    '%s：教程 + 成就 + 主题区收集 + 探索点收集，id 全局唯一、目标合法',
    (_id, theme) => {
      const oneTime = buildOneTimeTaskDefinitions(
        theme.content?.zonePacks ?? [],
        explorationSitesOf(theme.extensions),
      )
      expect(() =>
        validateMissionDefinitions([...theme.missions.definitions, ...oneTime]),
      ).not.toThrow()
    },
  )

  it('能抓出教程与成就撞 id', () => {
    const [first] = buildOneTimeTaskDefinitions([], [])
    expect(first).toBeDefined()
    expect(() => validateMissionDefinitions([{ ...first!, category: 'tutorial' }, first!])).toThrow(
      '任务 id 无效或重复',
    )
  })

  it('构造任务系统时同样拒绝与一次性任务撞 id 的教程', () => {
    const [first] = buildOneTimeTaskDefinitions([], [])
    expect(
      () =>
        new TutorialMissionSystem(
          [{ ...first!, category: 'tutorial' }],
          [],
          () => {},
          () => {},
          () => {},
          undefined,
          [first!],
        ),
    ).toThrow('任务 id 无效或重复')
  })
})
