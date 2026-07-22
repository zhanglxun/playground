import { describe, expect, it } from 'vitest'

import {
  createDefaultPlayerProfile,
  mergePlayerProfiles,
  recordThemeVisit,
  unlockThemes,
} from './PlayerProfile'
import {
  getScopedPlayerProfileKey,
  LEGACY_PLAYER_PROFILE_KEY,
  MemoryPlayerProfileRepository,
  migrateLegacyPlayerProfile,
} from './PlayerProfileRepository'

describe('PlayerProfile', () => {
  it('只保存跨主题解锁、徽章和护照，不包含乐园金币或道路', () => {
    const profile = recordThemeVisit(createDefaultPlayerProfile(), 'sydney')

    expect(profile.passportStamps).toEqual(['sydney'])
    expect(profile.lastPlayedThemeId).toBe('sydney')
    expect(profile).not.toHaveProperty('coins')
    expect(profile).not.toHaveProperty('roads')
    expect(profile).not.toHaveProperty('facilities')
  })

  it('通过独立仓库持久化玩家档案', async () => {
    const repository = new MemoryPlayerProfileRepository()
    const profile = recordThemeVisit(await repository.load(), 'sydney')
    await repository.save(profile)

    expect((await repository.load()).passportStamps).toEqual(['sydney'])
  })

  it('对既有玩家档案补充新发布的广州主题', () => {
    const profile = unlockThemes(createDefaultPlayerProfile(), ['sydney', 'guangzhou'])

    expect(profile.unlockedThemeIds).toEqual(['sydney', 'guangzhou'])
    expect(profile.passportStamps).toEqual([])
  })

  it('导入游客护照时合并所有单调累积字段', () => {
    const account = {
      ...createDefaultPlayerProfile(),
      badges: ['sydney-builder'],
      lastPlayedThemeId: 'sydney',
    }
    const guest = {
      ...recordThemeVisit(createDefaultPlayerProfile(), 'guangzhou'),
      badges: ['guangzhou-builder'],
    }
    expect(mergePlayerProfiles(account, guest)).toMatchObject({
      unlockedThemeIds: ['sydney', 'guangzhou'],
      badges: ['sydney-builder', 'guangzhou-builder'],
      passportStamps: ['guangzhou'],
      lastPlayedThemeId: 'sydney',
    })
  })

  it('把旧档案复制到游客 scope 且不覆盖已有 scoped 档案', () => {
    const values = new Map<string, string>()
    const storage = createStorage(values)
    values.set(LEGACY_PLAYER_PROFILE_KEY, JSON.stringify({ marker: 'legacy' }))
    migrateLegacyPlayerProfile(storage, 'guest:one')
    const scopedKey = getScopedPlayerProfileKey('guest:one')
    expect(values.get(scopedKey)).toBe(JSON.stringify({ marker: 'legacy' }))
    values.set(scopedKey, JSON.stringify({ marker: 'current' }))
    migrateLegacyPlayerProfile(storage, 'guest:one')
    expect(values.get(scopedKey)).toBe(JSON.stringify({ marker: 'current' }))
  })
})

function createStorage(values: Map<string, string>): Storage {
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => {
      values.delete(key)
    },
    setItem: (key, value) => {
      values.set(key, value)
    },
  }
}
