import type { MissionDefinition } from './TutorialMissionSystem'

interface DailyTemplate {
  key: string
  metric: string
  target: number
  title: (target: number) => string
  reward: { coins: number; happyStars: number }
}

// 不变量：每日任务的目标指标必须是 daily:* 前缀（startNewDay 会在日初清零它们）。否则该任务会在新一天开始时被 completeReadyDailyTasks 立即判定完成并发奖。
const TEMPLATES: readonly DailyTemplate[] = [
  { key: 'rides', metric: 'daily:rides', target: 12, title: (n) => `今日完成 ${n} 次游乐乘坐`, reward: { coins: 40, happyStars: 1 } },
  { key: 'coins', metric: 'daily:coins', target: 400, title: (n) => `今日赚取 ${n} 金币`, reward: { coins: 0, happyStars: 1 } },
  { key: 'facilities', metric: 'daily:facilities-built', target: 2, title: (n) => `今日建造 ${n} 个设施`, reward: { coins: 30, happyStars: 1 } },
  { key: 'decorations', metric: 'daily:decorations-built', target: 4, title: (n) => `今日摆放 ${n} 个装饰`, reward: { coins: 30, happyStars: 1 } },
  { key: 'cleanliness', metric: 'daily:cleanliness-peak', target: 85, title: (n) => `让清洁度达到 ${n}%`, reward: { coins: 40, happyStars: 1 } },
]

// 确定性 32-bit 哈希（FNV-1a 变体），用于按 dayIndex+seed 打乱模板。
function hashToInt(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function generateDailyTasks(dayIndex: number, seed: string, count = 3): MissionDefinition[] {
  const ordered = [...TEMPLATES]
    .map((template, index) => ({
      template,
      rank: hashToInt(`${seed}:${dayIndex}:${template.key}:${index}`),
    }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, Math.min(count, TEMPLATES.length))
    .map(({ template }) => template)

  return ordered.map((template) => ({
    id: `daily:${dayIndex}:${template.key}`,
    category: 'daily' as const,
    title: template.title(template.target),
    rewardLabel: `⭐×${template.reward.happyStars}${template.reward.coins ? ` · 🪙×${template.reward.coins}` : ''}`,
    reward: { coins: template.reward.coins, happyStars: template.reward.happyStars },
    objectives: [
      {
        id: `${template.key}-obj`,
        label: template.title(template.target),
        metric: template.metric,
        target: template.target,
        progress: 'fraction' as const,
      },
    ],
  }))
}
