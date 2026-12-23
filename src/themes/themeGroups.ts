import type { ThemeCatalogEntry } from './themeCatalog'

/**
 * 选场景页的「世界书架」分组。纯展示层的归类，不影响解锁与存档。
 *
 * 分组按**玩家的心情**而不是按技术：治愈的海岛、探索的城市、震撼的自然、以及情绪相反的挑战。
 * 「挑战」单独成组，是为了不让崖岛要塞的海战把治愈基调压住。
 */
export interface ThemeGroup {
  id: string
  title: string
  subtitle: string
  themeIds: readonly string[]
}

export const THEME_GROUPS: readonly ThemeGroup[] = [
  {
    id: 'isles',
    title: '海岛 · 治愈',
    subtitle: '慢慢来，先从一座小岛开始',
    themeIds: [
      'coral-cove',
      'coral-archipelago',
      'jade-peak',
      'atoll-lagoon',
      'tidal-flats',
      'whale-isle',
    ],
  },
  {
    id: 'cities',
    title: '城市 · 探索',
    subtitle: '把名城搬进你的乐园',
    themeIds: ['sydney', 'guangzhou', 'paris', 'egypt'],
  },
  {
    id: 'wonders',
    title: '自然奇观',
    subtitle: '冰川、峡谷、火山与雪峰',
    themeIds: [
      'new-zealand',
      'glacier-aurora',
      'red-rock-canyon',
      'black-sand-coast',
      'golden-peak-lake',
    ],
  },
  {
    id: 'challenge',
    title: '挑战 · 高能',
    subtitle: '海盗来袭，守住你的要塞',
    themeIds: ['cliff-fortress'],
  },
]

export interface ResolvedThemeGroup extends Omit<ThemeGroup, 'themeIds'> {
  entries: ThemeCatalogEntry[]
}

/** 把目录条目按分组摆好；没有归属的新主题落进末尾的「更多世界」，不会凭空消失。 */
export function groupThemeEntries(entries: readonly ThemeCatalogEntry[]): ResolvedThemeGroup[] {
  const byId = new Map(entries.map((entry) => [entry.id as string, entry]))
  const used = new Set<string>()
  const groups: ResolvedThemeGroup[] = THEME_GROUPS.map((group) => ({
    id: group.id,
    title: group.title,
    subtitle: group.subtitle,
    entries: group.themeIds.flatMap((id) => {
      const entry = byId.get(id)
      if (!entry) return []
      used.add(id)
      return [entry]
    }),
  })).filter((group) => group.entries.length > 0)
  const rest = entries.filter((entry) => !used.has(entry.id))
  if (rest.length > 0) {
    groups.push({ id: 'more', title: '更多世界', subtitle: '新到的岛屿', entries: rest })
  }
  return groups
}

/**
 * 「下一座」：还没解锁、金币门槛最低的那个世界——选择页给它一个醒目的标记，
 * 让玩家知道「再攒一点就能开下一座」。
 */
export function pickNextUnlock(
  locked: readonly ThemeCatalogEntry[],
): ThemeCatalogEntry | undefined {
  let best: ThemeCatalogEntry | undefined
  let bestAmount = Number.POSITIVE_INFINITY
  for (const entry of locked) {
    if (entry.unlock.kind !== 'coins-in-one-park') continue
    if (entry.unlock.amount < bestAmount) {
      best = entry
      bestAmount = entry.unlock.amount
    }
  }
  return best
}
