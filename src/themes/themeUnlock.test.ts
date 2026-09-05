import { describe, expect, it } from 'vitest'

import { THEME_CATALOG } from './themeCatalog'
import {
  describeThemeUnlock,
  evaluateThemeUnlock,
  formatThemeUnlockProgress,
  type ThemeUnlockStats,
} from './themeUnlock'

const nothing: ThemeUnlockStats = { bestParkCoins: 0, themesVisited: 0 }

describe('主题解锁条件', () => {
  it('always 无条件通过', () => {
    expect(evaluateThemeUnlock({ kind: 'always' }, nothing).unlocked).toBe(true)
  })

  it('金币门槛按单座乐园算，不是所有档案求和', () => {
    const condition = { kind: 'coins-in-one-park', amount: 30_000 } as const
    // 判据只看 `bestParkCoins`——调用方（App）用 Math.max 归并，不用求和。
    // 新档开局就送 500 金币，求和可以靠反复建新档刷出来。
    expect(evaluateThemeUnlock(condition, { ...nothing, bestParkCoins: 29_999 }).unlocked).toBe(
      false,
    )
    expect(evaluateThemeUnlock(condition, { ...nothing, bestParkCoins: 30_000 }).unlocked).toBe(
      true,
    )
  })

  it('主题数门槛读护照印章', () => {
    const condition = { kind: 'themes-visited', count: 3 } as const
    expect(evaluateThemeUnlock(condition, { ...nothing, themesVisited: 2 }).unlocked).toBe(false)
    expect(evaluateThemeUnlock(condition, { ...nothing, themesVisited: 3 }).unlocked).toBe(true)
  })

  it('进度不会超过目标——已达成时显示满格而不是溢出的数字', () => {
    expect(
      formatThemeUnlockProgress(
        { kind: 'coins-in-one-park', amount: 30_000 },
        { ...nothing, bestParkCoins: 48_000 },
      ),
    ).toBe('30,000 / 30,000')
  })

  it('always 没有进度可言', () => {
    expect(formatThemeUnlockProgress({ kind: 'always' }, nothing)).toBeNull()
  })
})

/**
 * 这一组守的是**"文案撒谎"不会再回来**。
 *
 * 历史问题：主题选择页曾把「收集 30,000 金币后开放」硬编码在 UI 里，而 `App` 无条件解锁
 * 所有可玩主题，两边毫无关系。现在卡片副标题一律由 `describeThemeUnlock(entry.unlock)`
 * 推导，所以只要下面两条成立，就不可能再出现"写着一套、判定另一套"。
 */
describe('主题目录与解锁条件的一致性', () => {
  it('每个目录条目都带解锁条件', () => {
    for (const entry of THEME_CATALOG) {
      expect(entry.unlock, `${entry.title} 缺 unlock 字段`).toBeDefined()
    }
  })

  it('六个已上线主题一律 always——解锁系统只管新主题，不锁老玩家', () => {
    for (const entry of THEME_CATALOG.filter((e) => e.availability === 'playable')) {
      expect(entry.unlock.kind, `${entry.title} 不该带条件`).toBe('always')
    }
  })

  it('未开发的主题带真实条件，且都能生成一句人话', () => {
    const planned = THEME_CATALOG.filter((entry) => entry.availability === 'planned')
    expect(planned.length).toBeGreaterThan(0)
    for (const entry of planned) {
      expect(entry.unlock.kind, `${entry.title} 是占位主题，条件不该是 always`).not.toBe('always')
      expect(describeThemeUnlock(entry.unlock)).toMatch(/后开放$/)
      expect(evaluateThemeUnlock(entry.unlock, nothing).unlocked).toBe(false)
    }
  })
})
