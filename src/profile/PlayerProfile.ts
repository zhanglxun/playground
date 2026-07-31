export const CURRENT_PLAYER_PROFILE_VERSION = 1 as const

export interface PlayerProfile {
  version: typeof CURRENT_PLAYER_PROFILE_VERSION
  unlockedThemeIds: string[]
  badges: string[]
  passportStamps: string[]
  lastPlayedThemeId: string | null
  /**
   * lastPlayedThemeId 最近一次更新时间（ISO）。合并两份档案时用它判断谁更新，
   * 而不是像其他字段那样做集合并集——两侧各自离线访问过不同主题时，
   * 并集没有意义，只有“更晚发生的那次访问”应该赢。
   * 旧档案没有这个字段，读取时按 null 处理（视为从未记录过更新时间）。
   */
  lastPlayedThemeIdUpdatedAt: string | null
}

export function createDefaultPlayerProfile(): PlayerProfile {
  return {
    version: CURRENT_PLAYER_PROFILE_VERSION,
    unlockedThemeIds: ['sydney'],
    badges: [],
    passportStamps: [],
    lastPlayedThemeId: null,
    lastPlayedThemeIdUpdatedAt: null,
  }
}

export function recordThemeVisit(
  profile: PlayerProfile,
  themeId: string,
  now = new Date().toISOString(),
): PlayerProfile {
  if (!themeId.trim()) throw new Error('主题 id 不能为空')
  return {
    ...structuredClone(profile),
    unlockedThemeIds: unique([...profile.unlockedThemeIds, themeId]),
    passportStamps: unique([...profile.passportStamps, themeId]),
    lastPlayedThemeId: themeId,
    lastPlayedThemeIdUpdatedAt: now,
  }
}

export function unlockThemes(profile: PlayerProfile, themeIds: readonly string[]): PlayerProfile {
  if (themeIds.some((themeId) => !themeId.trim())) throw new Error('主题 id 不能为空')
  return {
    ...structuredClone(profile),
    unlockedThemeIds: unique([...profile.unlockedThemeIds, ...themeIds]),
  }
}

export function mergePlayerProfiles(
  primary: PlayerProfile,
  secondary: PlayerProfile,
): PlayerProfile {
  validatePlayerProfile(primary)
  validatePlayerProfile(secondary)
  return {
    version: CURRENT_PLAYER_PROFILE_VERSION,
    unlockedThemeIds: unique([...primary.unlockedThemeIds, ...secondary.unlockedThemeIds]),
    badges: unique([...primary.badges, ...secondary.badges]),
    passportStamps: unique([...primary.passportStamps, ...secondary.passportStamps]),
    ...pickLastPlayed(primary, secondary),
  }
}

/**
 * lastPlayedThemeId 不能像其他字段那样做并集，必须选出"更新的那一侧"：
 * 按 lastPlayedThemeIdUpdatedAt 比较，较新胜出；完全相同（含都为 null）时
 * 取 themeId 字典序较大的一个，保证两端合并出的结果一致，不依赖调用顺序。
 */
function pickLastPlayed(
  primary: PlayerProfile,
  secondary: PlayerProfile,
): Pick<PlayerProfile, 'lastPlayedThemeId' | 'lastPlayedThemeIdUpdatedAt'> {
  const a = primary.lastPlayedThemeIdUpdatedAt ?? null
  const b = secondary.lastPlayedThemeIdUpdatedAt ?? null
  if (a !== b && a !== null && b !== null) {
    return a > b
      ? { lastPlayedThemeId: primary.lastPlayedThemeId, lastPlayedThemeIdUpdatedAt: a }
      : { lastPlayedThemeId: secondary.lastPlayedThemeId, lastPlayedThemeIdUpdatedAt: b }
  }
  if (a !== null && b === null) {
    return { lastPlayedThemeId: primary.lastPlayedThemeId, lastPlayedThemeIdUpdatedAt: a }
  }
  if (b !== null && a === null) {
    return { lastPlayedThemeId: secondary.lastPlayedThemeId, lastPlayedThemeIdUpdatedAt: b }
  }
  // a === b：包含都为 null，或时间戳恰好相同
  const candidates = [
    { id: primary.lastPlayedThemeId, at: a },
    { id: secondary.lastPlayedThemeId, at: b },
  ].filter((candidate): candidate is { id: string; at: string | null } => candidate.id !== null)
  if (candidates.length === 0) return { lastPlayedThemeId: null, lastPlayedThemeIdUpdatedAt: null }
  const winner = candidates.reduce((best, current) => (current.id > best.id ? current : best))
  return { lastPlayedThemeId: winner.id, lastPlayedThemeIdUpdatedAt: winner.at }
}

export function validatePlayerProfile(value: unknown): asserts value is PlayerProfile {
  const updatedAt = (value as PlayerProfile | undefined)?.lastPlayedThemeIdUpdatedAt
  if (
    typeof value !== 'object' ||
    value === null ||
    (value as PlayerProfile).version !== CURRENT_PLAYER_PROFILE_VERSION ||
    !Array.isArray((value as PlayerProfile).unlockedThemeIds) ||
    !Array.isArray((value as PlayerProfile).badges) ||
    !Array.isArray((value as PlayerProfile).passportStamps) ||
    ((value as PlayerProfile).lastPlayedThemeId !== null &&
      typeof (value as PlayerProfile).lastPlayedThemeId !== 'string') ||
    (updatedAt !== null && updatedAt !== undefined && typeof updatedAt !== 'string')
  ) {
    throw new TypeError('玩家档案无效')
  }
  // 旧档案没有 lastPlayedThemeIdUpdatedAt 字段，读取后原地补齐为 null，避免调用方到处做兜底。
  if (updatedAt === undefined) (value as PlayerProfile).lastPlayedThemeIdUpdatedAt = null
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)]
}
