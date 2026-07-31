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

  it('导入游客护照时合并所有单调累积字段，lastPlayedThemeId 取时间较新的一侧', () => {
    const account = {
      ...recordThemeVisit(createDefaultPlayerProfile(), 'sydney', '2026-07-30T00:00:00.000Z'),
      badges: ['sydney-builder'],
    }
    const guest = {
      ...recordThemeVisit(createDefaultPlayerProfile(), 'guangzhou', '2026-07-31T00:00:00.000Z'),
      badges: ['guangzhou-builder'],
    }
    expect(mergePlayerProfiles(account, guest)).toMatchObject({
      unlockedThemeIds: ['sydney', 'guangzhou'],
      badges: ['sydney-builder', 'guangzhou-builder'],
      passportStamps: ['sydney', 'guangzhou'],
      lastPlayedThemeId: 'guangzhou',
      lastPlayedThemeIdUpdatedAt: '2026-07-31T00:00:00.000Z',
    })
    // 反过来传参，结果必须一致——不依赖调用顺序
    expect(mergePlayerProfiles(guest, account)).toMatchObject({
      lastPlayedThemeId: 'guangzhou',
      lastPlayedThemeIdUpdatedAt: '2026-07-31T00:00:00.000Z',
    })
  })

  it('lastPlayedThemeId 时间戳相同时按 themeId 字典序确定性取胜，双向合并结果一致', () => {
    const a = recordThemeVisit(
      createDefaultPlayerProfile(),
      'guangzhou',
      '2026-07-31T00:00:00.000Z',
    )
    const b = recordThemeVisit(createDefaultPlayerProfile(), 'paris', '2026-07-31T00:00:00.000Z')
    expect(mergePlayerProfiles(a, b).lastPlayedThemeId).toBe('paris')
    expect(mergePlayerProfiles(b, a).lastPlayedThemeId).toBe('paris')
  })

  it('一侧从未记录访问时间时，另一侧（哪怕是 primary）胜出', () => {
    const noTimestamp = { ...createDefaultPlayerProfile(), lastPlayedThemeId: 'sydney' }
    const withTimestamp = recordThemeVisit(createDefaultPlayerProfile(), 'guangzhou')
    expect(mergePlayerProfiles(noTimestamp, withTimestamp).lastPlayedThemeId).toBe('guangzhou')
    expect(mergePlayerProfiles(withTimestamp, noTimestamp).lastPlayedThemeId).toBe('guangzhou')
  })

  it('旧档案缺少 lastPlayedThemeIdUpdatedAt 字段时按 null 兼容读取', () => {
    const legacy = { ...createDefaultPlayerProfile(), lastPlayedThemeId: 'sydney' } as Record<
      string,
      unknown
    >
    delete legacy.lastPlayedThemeIdUpdatedAt
    const fresh = recordThemeVisit(createDefaultPlayerProfile(), 'guangzhou')
    expect(mergePlayerProfiles(legacy as never, fresh).lastPlayedThemeId).toBe('guangzhou')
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
