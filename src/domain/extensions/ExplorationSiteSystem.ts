import type { ExplorationSiteExtension } from './ThemeExtensionTypes'

/** 已发现的 discovery.id 集合是进度数据，需要进存档。 */
export interface ExplorationSiteSaveState {
  id: string
  discoveredIds: string[]
}

interface SiteState {
  extension: ExplorationSiteExtension
  connected: boolean
  discovered: Set<string>
}

export type ExplorationDiscoverResult =
  | { success: true; discoveryId: string; siteComplete: boolean }
  | {
      success: false
      reason: 'unknown-site' | 'not-connected' | 'all-discovered'
    }

/**
 * 通用探索点运行时：消费 ThemePack.extensions 中的 exploration-site 条目。
 *
 * 解锁状态机：探索点默认未连通、不可交互；外部（道路网络邻接判定）驱动
 * `setConnected`。发现交互无失败、无计时——儿童向，每次调用按声明顺序发现
 * 下一项未发现内容。已发现集合与徽章/收集册的接线由调用方（Game）负责，
 * 本系统只维护通用状态机，不含任何主题名称判断。
 */
export class ExplorationSiteSystem {
  private readonly sites = new Map<string, SiteState>()

  constructor(extensions: readonly ExplorationSiteExtension[]) {
    for (const extension of extensions) {
      this.sites.set(extension.id, { extension, connected: false, discovered: new Set() })
    }
  }

  get isActive(): boolean {
    return this.sites.size > 0
  }

  getExtensionIds(): string[] {
    return [...this.sites.keys()]
  }

  /** 道路是否已连通到该探索点所在场景元素，由外部（RoadNetwork 邻接判定）驱动。 */
  setConnected(extensionId: string, connected: boolean): void {
    const site = this.sites.get(extensionId)
    if (site) site.connected = connected
  }

  isUnlocked(extensionId: string): boolean {
    return this.sites.get(extensionId)?.connected ?? false
  }

  /** 发现声明顺序中的下一项未发现内容；无失败、无计时，只区分未连通/已发现完。 */
  discoverNext(extensionId: string): ExplorationDiscoverResult {
    const site = this.sites.get(extensionId)
    if (!site) return { success: false, reason: 'unknown-site' }
    if (!site.connected) return { success: false, reason: 'not-connected' }
    const next = site.extension.discoveries.find((discovery) => !site.discovered.has(discovery.id))
    if (!next) return { success: false, reason: 'all-discovered' }
    site.discovered.add(next.id)
    return {
      success: true,
      discoveryId: next.id,
      siteComplete: site.discovered.size === site.extension.discoveries.length,
    }
  }

  getDiscoveredIds(extensionId: string): string[] {
    return [...(this.sites.get(extensionId)?.discovered ?? [])]
  }

  isSiteComplete(extensionId: string): boolean {
    const site = this.sites.get(extensionId)
    if (!site) return false
    return site.discovered.size === site.extension.discoveries.length
  }

  getSnapshot(): ExplorationSiteSaveState[] {
    return [...this.sites.values()].map((site) => ({
      id: site.extension.id,
      discoveredIds: [...site.discovered],
    }))
  }

  restore(snapshot: readonly ExplorationSiteSaveState[]): void {
    for (const entry of snapshot) {
      const site = this.sites.get(entry.id)
      if (!site) continue
      const validIds = new Set(site.extension.discoveries.map((discovery) => discovery.id))
      site.discovered.clear()
      for (const id of entry.discoveredIds) {
        if (validIds.has(id)) site.discovered.add(id)
      }
    }
    // 连通状态不持久化：读档后由调用方按当前道路网络重新计算，避免存档携带派生数据
  }
}
