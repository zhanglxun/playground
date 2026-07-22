export const CURRENT_PLAYER_PROFILE_VERSION = 1 as const

export interface PlayerProfile {
  version: typeof CURRENT_PLAYER_PROFILE_VERSION
  unlockedThemeIds: string[]
  badges: string[]
  passportStamps: string[]
  lastPlayedThemeId: string | null
}

export function createDefaultPlayerProfile(): PlayerProfile {
  return {
    version: CURRENT_PLAYER_PROFILE_VERSION,
    unlockedThemeIds: ['sydney'],
    badges: [],
    passportStamps: [],
    lastPlayedThemeId: null,
  }
}

export function recordThemeVisit(profile: PlayerProfile, themeId: string): PlayerProfile {
  if (!themeId.trim()) throw new Error('主题 id 不能为空')
  return {
    ...structuredClone(profile),
    unlockedThemeIds: unique([...profile.unlockedThemeIds, themeId]),
    passportStamps: unique([...profile.passportStamps, themeId]),
    lastPlayedThemeId: themeId,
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
    lastPlayedThemeId: primary.lastPlayedThemeId ?? secondary.lastPlayedThemeId,
  }
}

export function validatePlayerProfile(value: unknown): asserts value is PlayerProfile {
  if (
    typeof value !== 'object' ||
    value === null ||
    (value as PlayerProfile).version !== CURRENT_PLAYER_PROFILE_VERSION ||
    !Array.isArray((value as PlayerProfile).unlockedThemeIds) ||
    !Array.isArray((value as PlayerProfile).badges) ||
    !Array.isArray((value as PlayerProfile).passportStamps) ||
    ((value as PlayerProfile).lastPlayedThemeId !== null &&
      typeof (value as PlayerProfile).lastPlayedThemeId !== 'string')
  ) {
    throw new TypeError('玩家档案无效')
  }
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)]
}
