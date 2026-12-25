import { describe, expect, it, vi } from 'vitest'

import { themeRegistry } from '.'
import { createRetryableLoader } from './shared/retryableLoader'
import { THEME_CATALOG } from './themeCatalog'
import { loadThemePack, PLAYABLE_THEME_IDS } from './themeLoader'

describe('按需加载主题', () => {
  it('名单与同步注册表一致：新主题毕业时两边都要加', () => {
    expect(PLAYABLE_THEME_IDS).toEqual(themeRegistry.list().map((theme) => theme.id))
  })

  it('目录里每个可玩的主题都能加载', () => {
    const playable = THEME_CATALOG.filter((entry) => entry.availability === 'playable')
    expect([...PLAYABLE_THEME_IDS].sort()).toEqual(playable.map((entry) => entry.id).sort())
  })

  it('加载到的就是注册表里的那一份', async () => {
    for (const id of PLAYABLE_THEME_IDS) {
      expect(await loadThemePack(id)).toBe(themeRegistry.get(id))
    }
  })

  it('未知主题给出明确错误', async () => {
    await expect(loadThemePack('nowhere')).rejects.toThrow('找不到主题')
  })
})

describe('createRetryableLoader', () => {
  it('同时来的请求共用一次加载，成功后复用', async () => {
    const load = vi.fn(async () => ({}))
    const get = createRetryableLoader(load)
    const [a, b] = await Promise.all([get(), get()])
    expect(a).toBe(b)
    expect(await get()).toBe(a)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('失败不缓存：断网后重试会重新取', async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue('ok')
    const get = createRetryableLoader(load)
    await expect(get()).rejects.toThrow('offline')
    await expect(get()).resolves.toBe('ok')
  })
})
