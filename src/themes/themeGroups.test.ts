import { describe, expect, it } from 'vitest'

import { THEME_CATALOG } from './themeCatalog'
import { groupThemeEntries, pickNextUnlock, THEME_GROUPS } from './themeGroups'

describe('世界书架分组', () => {
  it('目录里的每个主题恰好出现在一个分组里', () => {
    const grouped = groupThemeEntries(THEME_CATALOG).flatMap((group) =>
      group.entries.map((e) => e.id),
    )
    expect(grouped.sort()).toEqual(THEME_CATALOG.map((entry) => entry.id).sort())
  })

  it('分组表里没有重复或不存在的主题 id', () => {
    const ids = THEME_GROUPS.flatMap((group) => [...group.themeIds])
    expect(new Set(ids).size).toBe(ids.length)
    const known = new Set(THEME_CATALOG.map((entry) => entry.id as string))
    for (const id of ids) expect(known.has(id), `${id} 不在目录里`).toBe(true)
  })

  it('没有归属的新主题落进「更多世界」，不会消失', () => {
    const extra = { ...THEME_CATALOG[0]!, id: 'brand-new' as never }
    const groups = groupThemeEntries([...THEME_CATALOG, extra])
    expect(groups.at(-1)).toMatchObject({ id: 'more' })
    expect(groups.at(-1)!.entries.map((e) => e.id)).toEqual(['brand-new'])
  })

  it('「下一座」是金币门槛最低的未解锁世界', () => {
    const locked = THEME_CATALOG.filter((entry) => entry.unlock.kind === 'coins-in-one-park')
    expect(pickNextUnlock(locked)?.id).toBe('coral-archipelago')
    expect(pickNextUnlock([])).toBeUndefined()
  })
})
