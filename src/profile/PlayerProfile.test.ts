import { describe, expect, it } from 'vitest'

import { createDefaultPlayerProfile, recordThemeVisit, unlockThemes } from './PlayerProfile'
import { MemoryPlayerProfileRepository } from './PlayerProfileRepository'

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
})
