import { describe, expect, it } from 'vitest'
import { generateCollectionTasks, generateExplorationCollectionTasks } from './collectionTasks'
import type { ExplorationSiteExtension } from '../extensions/ThemeExtensionTypes'

const zones = [
  { id: 'art-garden', name: '艺术花园', icon: '🎨' },
  { id: 'seine-riverside', name: '塞纳河畔', icon: '☕' },
]

const explorationSites: ExplorationSiteExtension[] = [
  {
    id: 'alpine-nature-discovery',
    name: '高山自然探索',
    kind: 'exploration-site',
    siteElementId: 'alpine-discovery-trail',
    discoveries: [
      { id: 'silver-fern', label: '发现银蕨' },
      { id: 'kea-trace', label: '找到啄羊鹦鹉活动痕迹' },
    ],
  },
]

describe('generateCollectionTasks', () => {
  it('每个主题区一条 collection 任务，绑定 zone:formed 指标，带徽章', () => {
    const tasks = generateCollectionTasks(zones)
    const perZone = tasks.filter((t) => t.id.startsWith('collection:zone:'))
    expect(perZone).toHaveLength(2)
    expect(perZone.every((t) => t.category === 'collection')).toBe(true)
    expect(perZone[0]!.objectives[0]!.metric).toBe('zone:formed:art-garden')
    expect(perZone.every((t) => Boolean(t.reward.badgeId))).toBe(true)
  })

  it('附带一条"集齐全部"大奖任务，目标覆盖所有区', () => {
    const tasks = generateCollectionTasks(zones)
    const grand = tasks.find((t) => t.id === 'collection:all')
    expect(grand).toBeTruthy()
    expect(grand!.objectives.map((o) => o.metric).sort()).toEqual([
      'zone:formed:art-garden',
      'zone:formed:seine-riverside',
    ])
  })

  it('无主题区返回空数组', () => {
    expect(generateCollectionTasks([])).toEqual([])
  })
})

describe('generateExplorationCollectionTasks', () => {
  it('每个探索点一条 collection 任务，objectives 覆盖其全部 discoveries，带徽章', () => {
    const tasks = generateExplorationCollectionTasks(explorationSites)
    expect(tasks).toHaveLength(1)
    const [task] = tasks
    expect(task!.category).toBe('collection')
    expect(task!.reward.badgeId).toBe('exploration:alpine-nature-discovery')
    expect(task!.objectives.map((o) => o.metric).sort()).toEqual(
      [
        'exploration:discovered:alpine-nature-discovery:silver-fern',
        'exploration:discovered:alpine-nature-discovery:kea-trace',
      ].sort(),
    )
  })

  it('无探索点扩展返回空数组', () => {
    expect(generateExplorationCollectionTasks([])).toEqual([])
  })
})
