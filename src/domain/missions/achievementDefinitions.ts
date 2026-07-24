import type { MissionDefinition } from './TutorialMissionSystem'

interface Tier {
  metric: string
  group: string
  name: (target: number) => string
  tiers: readonly { target: number; stars: number }[]
}

const GROUPS: readonly Tier[] = [
  {
    metric: 'achv:rides',
    group: 'rides',
    name: (n) => `累计 ${n} 次游乐乘坐`,
    tiers: [{ target: 50, stars: 1 }, { target: 200, stars: 2 }, { target: 800, stars: 3 }],
  },
  {
    metric: 'achv:coins',
    group: 'coins',
    name: (n) => `累计赚取 ${n} 金币`,
    tiers: [{ target: 2000, stars: 1 }, { target: 10000, stars: 2 }, { target: 40000, stars: 3 }],
  },
  {
    metric: 'achv:facilities',
    group: 'facilities',
    name: (n) => `同时拥有 ${n} 个设施`,
    tiers: [{ target: 5, stars: 1 }, { target: 15, stars: 2 }, { target: 30, stars: 3 }],
  },
  {
    metric: 'achv:decorations',
    group: 'decorations',
    name: (n) => `累计摆放 ${n} 个装饰`,
    tiers: [{ target: 10, stars: 1 }, { target: 40, stars: 2 }, { target: 100, stars: 3 }],
  },
  {
    metric: 'achv:zones',
    group: 'zones',
    name: (n) => `建成 ${n} 个主题区`,
    tiers: [{ target: 1, stars: 2 }, { target: 3, stars: 3 }],
  },
  {
    metric: 'achv:weather-magic',
    group: 'weather',
    name: (n) => (n === 1 ? '首次施展天气魔法' : `施展 ${n} 次天气魔法`),
    tiers: [{ target: 1, stars: 1 }, { target: 10, stars: 2 }],
  },
]

export const ACHIEVEMENT_DEFINITIONS: readonly MissionDefinition[] = GROUPS.flatMap((group) =>
  group.tiers.map((tier) => ({
    id: `achv:${group.group}:${tier.target}`,
    category: 'achievement' as const,
    title: group.name(tier.target),
    rewardLabel: `⭐×${tier.stars}`,
    reward: { coins: 0, happyStars: tier.stars, badgeId: `achv:${group.group}:${tier.target}` },
    objectives: [
      {
        id: `${group.group}-${tier.target}`,
        label: group.name(tier.target),
        metric: group.metric,
        target: tier.target,
        progress: 'fraction' as const,
      },
    ],
  })),
)
