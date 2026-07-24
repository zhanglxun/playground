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
