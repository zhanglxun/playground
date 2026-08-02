import type { ExplorationSiteExtension } from '../extensions/ThemeExtensionTypes'
import { MISSION_METRICS, type MissionDefinition } from './TutorialMissionSystem'

interface ZoneLike {
  id: string
  name: string
  icon?: string
}

export function generateCollectionTasks(zonePacks: readonly ZoneLike[]): MissionDefinition[] {
  if (zonePacks.length === 0) return []

  const perZone: MissionDefinition[] = zonePacks.map((zone) => ({
    id: `collection:zone:${zone.id}`,
    category: 'collection' as const,
    title: `建成${zone.icon ?? ''}${zone.name}`,
    rewardLabel: '⭐×2 · 🎖️',
    reward: { coins: 0, happyStars: 2, badgeId: `zone:${zone.id}` },
    objectives: [
      {
        id: `zone-${zone.id}`,
        label: `建成${zone.name}`,
        metric: MISSION_METRICS.zoneFormed(zone.id),
        target: 1,
        progress: 'fraction' as const,
      },
    ],
  }))

  const grand: MissionDefinition = {
    id: 'collection:all',
    category: 'collection',
    title: '集齐本城全部主题区',
    rewardLabel: '⭐×3 · 🎖️',
    reward: { coins: 0, happyStars: 3, badgeId: 'zone:all' },
    objectives: zonePacks.map((zone) => ({
      id: `all-${zone.id}`,
      label: zone.name,
      metric: MISSION_METRICS.zoneFormed(zone.id),
      target: 1,
      progress: 'fraction' as const,
    })),
  }

  return [...perZone, grand]
}

/**
 * 探索点收集任务：接入既有的收集/徽章任务与快乐星奖励经济，不新建收集 UI。
 * 每个探索点一个任务，objectives 是该点声明的全部 discoveries；集齐即完成。
 */
export function generateExplorationCollectionTasks(
  sites: readonly ExplorationSiteExtension[],
): MissionDefinition[] {
  return sites.map((site) => ({
    id: `collection:exploration:${site.id}`,
    category: 'collection' as const,
    title: `集齐${site.name}的全部发现`,
    rewardLabel: '⭐×2 · 🎖️',
    reward: { coins: 0, happyStars: 2, badgeId: `exploration:${site.id}` },
    objectives: site.discoveries.map((discovery) => ({
      id: `exploration-${site.id}-${discovery.id}`,
      label: discovery.label,
      metric: MISSION_METRICS.explorationDiscovered(site.id, discovery.id),
      target: 1,
      progress: 'fraction' as const,
    })),
  }))
}
