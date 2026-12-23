import { describe, expect, it } from 'vitest'
import { isLocalOnlyTheme } from '../save/localOnlyThemes'

import { THEME_CATALOG } from './themeCatalog'
import { themeRegistry } from './index'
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
    const condition = { kind: 'coins-in-one-park', amount: 20_000 } as const
    // 判据只看 `bestParkCoins`——调用方（App）用 Math.max 归并，不用求和。
    // 新档开局就送 500 金币，求和可以靠反复建新档刷出来。
    expect(evaluateThemeUnlock(condition, { ...nothing, bestParkCoins: 19_999 }).unlocked).toBe(
      false,
    )
    expect(evaluateThemeUnlock(condition, { ...nothing, bestParkCoins: 20_000 }).unlocked).toBe(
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
        { kind: 'coins-in-one-park', amount: 20_000 },
        { ...nothing, bestParkCoins: 48_000 },
      ),
    ).toBe('20,000 / 20,000')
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

  /**
   * 解锁系统落地（2026-09-06）时**已经上线**的六个主题。
   *
   * 它们必须永远是 `always`：当初的决定是「做真解锁，但只管新主题」——给已经在玩的
   * 玩家上锁，等于把他们自己的乐园关在门外。
   *
   * 这条规则**不能写成「所有 playable 都是 always」**。红岩峡谷 2026-09-06 上线时正是
   * 第一个带真实条件的可玩主题，那样写会把它误判成违规。名单是显式的，新主题加进
   * 目录时不需要动它。
   */
  const GRANDFATHERED_THEME_IDS = [
    'sydney',
    'guangzhou',
    'paris',
    'egypt',
    'new-zealand',
    'atoll-lagoon',
  ] as const

  it('解锁系统上线前就在的六个主题一律 always——不锁老玩家', () => {
    for (const id of GRANDFATHERED_THEME_IDS) {
      const entry = THEME_CATALOG.find((candidate) => candidate.id === id)
      expect(entry, `目录里少了 ${id}`).toBeDefined()
      expect(entry!.availability).toBe('playable')
      expect(entry!.unlock.kind, `${entry!.title} 不该带条件`).toBe('always')
    }
  })

  it('珊瑚秘湾从观赏入口迁入，保留直接开放', () => {
    expect(THEME_CATALOG.find((entry) => entry.id === 'coral-cove')!.unlock.kind).toBe('always')
  })
  it('翡翠孤峰作为第十个主题直接开放，目录与正式注册表一致', () => {
    // 开发环境额外注册的在建主题（只存本机、线上构建里不存在）不算在正式数量里。
    // 珊瑚群岛 2026-10-27 正式接入，第 13 个；崖岛要塞 2026-11-10，第 14 个；
    // 潮汐滩涂 2026-12-02，第 15 个；鲸屿 2026-12-23，第 16 个。
    expect(themeRegistry.list().filter(({ id }) => !isLocalOnlyTheme(id))).toHaveLength(16)
    expect(themeRegistry.get('jade-peak').id).toBe('jade-peak')
    expect(THEME_CATALOG.find((entry) => entry.id === 'jade-peak')).toMatchObject({
      availability: 'playable',
      unlock: { kind: 'always' },
    })
    expect(new Set(THEME_CATALOG.map(({ id }) => id))).toEqual(
      new Set(themeRegistry.list().map(({ id }) => id)),
    )
  })
  it('黑沙火山岸带条件开放，不会成为新玩家的默认主题', () => {
    expect(themeRegistry.get('black-sand-coast').id).toBe('black-sand-coast')
    expect(THEME_CATALOG.find((entry) => entry.id === 'black-sand-coast')).toMatchObject({
      id: 'black-sand-coast',
      availability: 'playable',
      unlock: { kind: 'coins-in-one-park', amount: 5_000 },
    })
  })
  it('珊瑚群岛正式接入：排在珊瑚秘湾后面、带条件开放、存档照常上云', () => {
    expect(themeRegistry.get('coral-archipelago').id).toBe('coral-archipelago')
    expect(isLocalOnlyTheme('coral-archipelago')).toBe(false)
    const ids = THEME_CATALOG.map(({ id }) => id)
    expect(ids.indexOf('coral-archipelago')).toBe(ids.indexOf('coral-cove') + 1)
    expect(THEME_CATALOG.find((entry) => entry.id === 'coral-archipelago')).toMatchObject({
      title: '珊瑚群岛',
      availability: 'playable',
      unlock: { kind: 'coins-in-one-park', amount: 1_000 },
    })
  })
  it('崖岛要塞正式接入：带条件开放、存档照常上云', () => {
    expect(themeRegistry.get('cliff-fortress').id).toBe('cliff-fortress')
    expect(isLocalOnlyTheme('cliff-fortress')).toBe(false)
    expect(THEME_CATALOG.find((entry) => entry.id === 'cliff-fortress')).toMatchObject({
      availability: 'playable',
      unlock: { kind: 'coins-in-one-park', amount: 18_000 },
    })
  })
  it('潮汐滩涂正式接入：排在黑沙岸后面、带条件开放、存档照常上云', () => {
    expect(themeRegistry.get('tidal-flats').id).toBe('tidal-flats')
    expect(isLocalOnlyTheme('tidal-flats')).toBe(false)
    const ids = THEME_CATALOG.map(({ id }) => id)
    expect(ids.indexOf('tidal-flats')).toBe(ids.indexOf('black-sand-coast') + 1)
    expect(THEME_CATALOG.find((entry) => entry.id === 'tidal-flats')).toMatchObject({
      title: '潮汐滩涂',
      availability: 'playable',
      unlock: { kind: 'coins-in-one-park', amount: 3_500 },
    })
  })
  it('鲸屿正式接入：带条件开放、存档照常上云', () => {
    expect(themeRegistry.get('whale-isle').id).toBe('whale-isle')
    expect(isLocalOnlyTheme('whale-isle')).toBe(false)
    expect(THEME_CATALOG.find((entry) => entry.id === 'whale-isle')).toMatchObject({
      title: '鲸屿',
      availability: 'playable',
      unlock: { kind: 'coins-in-one-park', amount: 6_000 },
    })
  })
  it('金峰镜湖排在选择页最末，带条件开放', () => {
    expect(themeRegistry.get('golden-peak-lake').id).toBe('golden-peak-lake')
    expect(THEME_CATALOG.at(-1)).toMatchObject({
      id: 'golden-peak-lake',
      availability: 'playable',
      unlock: { kind: 'coins-in-one-park', amount: 8_000 },
    })
  })
  it('其余新增的主题都带真实条件，且都能生成一句人话', () => {
    const newer = THEME_CATALOG.filter(
      (entry) =>
        entry.id !== 'coral-cove' &&
        entry.id !== 'jade-peak' &&
        !isLocalOnlyTheme(entry.id) &&
        !(GRANDFATHERED_THEME_IDS as readonly string[]).includes(entry.id),
    )
    expect(newer.length).toBeGreaterThan(0)
    for (const entry of newer) {
      expect(entry.unlock.kind, `${entry.title} 是新主题，条件不该是 always`).not.toBe('always')
      expect(describeThemeUnlock(entry.unlock)).toMatch(/后开放$/)
      expect(evaluateThemeUnlock(entry.unlock, nothing).unlocked).toBe(false)
    }
  })

  it('新主题的金币门槛是一条严格递增的梯子，玩家能「逐个」解锁', () => {
    const ladder = THEME_CATALOG.filter((entry) => entry.unlock.kind === 'coins-in-one-park')
      .map((entry) => (entry.unlock as { amount: number }).amount)
      .sort((a, b) => a - b)
    expect(ladder.length).toBeGreaterThanOrEqual(5)
    expect(new Set(ladder).size, '两座主题不该共用同一个金币门槛').toBe(ladder.length)
  })
})
