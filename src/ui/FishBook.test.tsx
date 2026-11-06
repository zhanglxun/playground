import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CollectionEntry } from '../save'
import { FISH_CATALOG, FISH_SPECIES } from '../themes/coralArchipelago/fishing/fishingRules'
import { FishBookView } from './FishBook'

const entry = (entryId: string, catchCount: number, bestSizeCm: number): CollectionEntry => ({
  ownerScope: 'user:1',
  slotId: 'slot',
  collectionId: 'fish',
  entryId,
  catchCount,
  bestSizeCm,
  firstCaughtAt: '2026-10-28T01:00:00Z',
  lastCaughtAt: '2026-10-28T02:00:00Z',
  schemaVersion: 1,
  dirty: false,
  localRevision: 1,
})

const render = (entries: CollectionEntry[] | null, page = 0) =>
  renderToStaticMarkup(
    <FishBookView
      catalog={FISH_CATALOG}
      entries={entries && new Map(entries.map((item) => [item.entryId, item]))}
      page={page}
      onPage={() => undefined}
      onClose={() => undefined}
    />,
  )

describe('钓鱼图鉴', () => {
  it('pages every species exactly once, from shallow water out to the open sea', () => {
    const ids = FISH_CATALOG.pages.flatMap((page) => page.entries.map((fish) => fish.id))
    expect(ids.sort()).toEqual(FISH_SPECIES.map((species) => species.id).sort())
    expect(FISH_CATALOG.pages.map((page) => page.label)).toEqual([
      '沙晕浅滩',
      '礁坪',
      '断崖边',
      '外海',
      // 钓场独有的鱼单独一页，排在四片水域之后（规划 1.14.0）。
      '沉船礁',
      '发光湾',
      '废弃钻井平台',
    ])
    const open = FISH_CATALOG.pages.find((page) => page.label === '外海')!
    expect(open.entries.map((fish) => fish.id)).toContain('manta-ray')
    const lion = FISH_CATALOG.pages
      .flatMap((page) => page.entries)
      .find((f) => f.id === 'lionfish')!
    expect(lion.conditionLabel).toBe('只在夜里')
  })

  it('shows caught fish with size and count, and the rest as silhouettes with only a hint', () => {
    const html = render([entry('clownfish', 3, 11.5)])
    expect(html).toContain(`已收集 1 / ${FISH_SPECIES.length}`)
    expect(html).toContain('小丑鱼')
    expect(html).toContain('11.5 cm')
    expect(html).toContain('3 条')
    // 同页的蓝纹雀鲷没钓到：名字打问号，提示还在。
    expect(html).not.toContain('蓝纹雀鲷')
    expect(html).toContain('？？？')
    expect(html).toContain('浅水里到处都是的小蓝鱼。')
    expect(html).toContain('fish-book-card unknown')
  })

  it('counts each water page separately and waits while the book is loading', () => {
    const html = render([entry('clownfish', 1, 9), entry('manta-ray', 1, 300)], 3)
    expect(html).toContain('沙晕浅滩<small>1/5</small>')
    expect(html).toContain('外海<small>1/12</small>')
    expect(html).toContain('蝠鲼')
    expect(render(null)).toContain('翻开图鉴')
  })
})

describe('钓法小贴士（规划 1.13.0 T2）', () => {
  const view = (entries: CollectionEntry[]) =>
    renderToStaticMarkup(
      <FishBookView
        catalog={FISH_CATALOG}
        entries={new Map(entries.map((item) => [item.entryId, item]))}
        page={0}
        onPage={() => undefined}
        onClose={() => undefined}
        initialSelection="octopus"
      />,
    )

  it('unlocks the tip only after the fish has been caught', () => {
    expect(view([entry('octopus', 1, 40)])).toContain('钓法小贴士')
    expect(view([])).not.toContain('钓法小贴士')
  })
})

describe('「怪东西」页（规划 1.13.0 T6）', () => {
  const odd = (collectionId: string, entryId: string): CollectionEntry => ({
    ...entry(entryId, 1, 25),
    collectionId,
  })

  it('adds its own tab without changing the 28-fish progress', () => {
    const html = render([entry('clownfish', 1, 8), odd('oddities', 'drift-bottle')])
    expect(html).toContain(`已收集 1 / ${FISH_SPECIES.length}`)
    expect(html).toContain('怪东西')
    expect(html).toContain(`1/${FISH_CATALOG.extras!.entries.length}`)
  })

  it('lists oddities and treasures on that page, treasures drawn as emoji', () => {
    const html = render(
      [odd('oddities', 'drift-bottle'), odd('treasures', 'golden-coconut')],
      FISH_CATALOG.pages.length,
    )
    expect(html).toContain('漂流瓶')
    expect(html).toContain('金椰子')
    expect(html).toContain('🥥')
    expect(html).not.toContain('小丑鱼')
  })
})

describe('「怪东西」页没找到时的样子', () => {
  it('keeps a silhouette with a small question mark, and tells which island to search', () => {
    const html = render([], FISH_CATALOG.pages.length)
    expect(html.match(/fish-book-unknown-mark/g)?.length).toBe(FISH_CATALOG.extras!.entries.length)
    // 宝物的剪影是 emoji 本身（不是空白），不用 <span>，免得被角落小字的样式缩成 9px。
    expect(html).toContain('<b class="fish-book-emoji fish-book-fish" aria-hidden="true">🥥</b>')
    expect(html).toContain('藏在椰冠岛附近的浅水里')
  })
})

describe('去哪里找', () => {
  it('tells where to look on every card, caught or not, and what that water looks like', () => {
    const html = render([], 0)
    const firstPage = FISH_CATALOG.pages[0]!
    for (const fish of firstPage.entries) expect(html).toContain(`📍 ${fish.whereToFind}`)
    expect(html).toContain('fish-book-zone-guide')
    expect(html).toContain(FISH_CATALOG.zoneGuides![firstPage.label]!)
  })

  it('writes the busiest water first and the time-limited ones with their condition', () => {
    const all = FISH_CATALOG.pages.flatMap((page) => page.entries)
    const clownfish = all.find((fish) => fish.id === 'clownfish')!
    expect(clownfish.whereToFind).toBe('沙晕浅滩最多，礁坪也有')
    const lionfish = all.find((fish) => fish.id === 'lionfish')!
    expect(lionfish.whereToFind).toContain('只在夜里')
    for (const fish of all) expect(fish.whereToFind).toBeTruthy()
  })
})

describe('图鉴目录（2026-11-05 改版）', () => {
  it('groups the nav into waters, grounds and keepsakes, and marks a finished page', () => {
    const html = render([], 0)
    const order = ['<h3>水域</h3>', '<h3>钓场</h3>', '<h3>收藏</h3>'].map((tag) =>
      html.indexOf(tag),
    )
    expect(order.every((index) => index >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(html).toContain('⚓')
    const shallow = FISH_CATALOG.pages[0]!
    const full = render(
      shallow.entries.map((fish) => entry(fish.id, 1, 10)),
      0,
    )
    expect(full).toContain(`✓ ${shallow.entries.length}/${shallow.entries.length}`)
  })
})

describe('详情页（2026-11-05 方案 B）', () => {
  const page = FISH_CATALOG.pages[0]!
  const open = (id: string, entries: CollectionEntry[] = []) =>
    renderToStaticMarkup(
      <FishBookView
        catalog={FISH_CATALOG}
        entries={new Map(entries.map((item) => [item.entryId, item]))}
        page={0}
        onPage={() => undefined}
        onClose={() => undefined}
        initialSelection={id}
      />,
    )

  it('takes over the card area instead of stacking a dialog or squeezing the grid', () => {
    const html = open(page.entries[0]!.id)
    expect(html.match(/<dialog/g)?.length).toBe(1)
    expect(html).toContain('class="fish-detail"')
    expect(html).not.toContain('fish-book-grid')
    expect(html).toContain(`← 返回${page.label}`)
    // 目录还在，可以直接换分类。
    expect(html).toContain('fish-book-nav')
  })

  it('steps through the current page in order, unknown ones included', () => {
    const first = open(page.entries[0]!.id)
    expect(first).toContain(`1 / ${page.entries.length}`)
    expect(first).toMatch(/<button type="button" disabled="">← 上一条/)
    const last = open(page.entries[page.entries.length - 1]!.id)
    expect(last).toContain(`${page.entries.length} / ${page.entries.length}`)
    expect(last).toMatch(/<button type="button" disabled="">下一条/)
  })
})
