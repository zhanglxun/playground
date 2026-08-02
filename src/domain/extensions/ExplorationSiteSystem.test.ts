import { describe, expect, it } from 'vitest'

import type { ExplorationSiteExtension } from './ThemeExtensionTypes'
import { ExplorationSiteSystem } from './ExplorationSiteSystem'

const alpineDiscovery: ExplorationSiteExtension = {
  id: 'alpine-nature-discovery',
  name: '高山自然探索',
  kind: 'exploration-site',
  siteElementId: 'alpine-discovery-trail',
  discoveries: [
    { id: 'silver-fern', label: '发现银蕨' },
    { id: 'kea-trace', label: '找到啄羊鹦鹉活动痕迹' },
  ],
}

describe('ExplorationSiteSystem', () => {
  it('停用状态：extensions 为空数组时完全不激活', () => {
    const system = new ExplorationSiteSystem([])
    expect(system.isActive).toBe(false)
    expect(system.getExtensionIds()).toEqual([])
    expect(system.isUnlocked('anything')).toBe(false)
    expect(system.discoverNext('anything')).toEqual({ success: false, reason: 'unknown-site' })
  })

  it('未连通道路前不可交互', () => {
    const system = new ExplorationSiteSystem([alpineDiscovery])
    expect(system.isUnlocked(alpineDiscovery.id)).toBe(false)
    expect(system.discoverNext(alpineDiscovery.id)).toEqual({
      success: false,
      reason: 'not-connected',
    })
  })

  it('道路连通后解锁，可依次发现每一项，无失败无计时', () => {
    const system = new ExplorationSiteSystem([alpineDiscovery])
    system.setConnected(alpineDiscovery.id, true)
    expect(system.isUnlocked(alpineDiscovery.id)).toBe(true)

    const first = system.discoverNext(alpineDiscovery.id)
    expect(first).toEqual({ success: true, discoveryId: 'silver-fern', siteComplete: false })

    const second = system.discoverNext(alpineDiscovery.id)
    expect(second).toEqual({ success: true, discoveryId: 'kea-trace', siteComplete: true })

    expect(system.isSiteComplete(alpineDiscovery.id)).toBe(true)
    expect(system.getDiscoveredIds(alpineDiscovery.id).sort()).toEqual(
      ['kea-trace', 'silver-fern'].sort(),
    )

    // 集齐后继续交互不报错，也不重复计数
    const third = system.discoverNext(alpineDiscovery.id)
    expect(third).toEqual({ success: false, reason: 'all-discovered' })
  })

  it('断开道路连通后重新变为不可交互（连通状态不进存档，读档后由调用方重算）', () => {
    const system = new ExplorationSiteSystem([alpineDiscovery])
    system.setConnected(alpineDiscovery.id, true)
    system.setConnected(alpineDiscovery.id, false)
    expect(system.discoverNext(alpineDiscovery.id)).toEqual({
      success: false,
      reason: 'not-connected',
    })
  })

  it('存档只保存已发现 id 集合；读档后连通状态默认关闭，已发现集合保留', () => {
    const system = new ExplorationSiteSystem([alpineDiscovery])
    system.setConnected(alpineDiscovery.id, true)
    system.discoverNext(alpineDiscovery.id)

    const snapshot = system.getSnapshot()
    expect(snapshot).toEqual([{ id: alpineDiscovery.id, discoveredIds: ['silver-fern'] }])

    const restored = new ExplorationSiteSystem([alpineDiscovery])
    restored.restore(snapshot)
    expect(restored.getDiscoveredIds(alpineDiscovery.id)).toEqual(['silver-fern'])
    // 连通状态需要调用方按当前道路网络重新计算，读档后默认视为未连通
    expect(restored.isUnlocked(alpineDiscovery.id)).toBe(false)
  })

  it('恢复存档时忽略不属于该扩展的发现 id', () => {
    const system = new ExplorationSiteSystem([alpineDiscovery])
    system.restore([{ id: alpineDiscovery.id, discoveredIds: ['silver-fern', 'not-a-real-id'] }])
    expect(system.getDiscoveredIds(alpineDiscovery.id)).toEqual(['silver-fern'])
  })
})
