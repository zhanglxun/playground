import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { TIDE_BOOK, TIDE_BOOK_GROUPS } from '../themes/tidalFlats/tidalForaging'
import { ThemeBookView, type ThemeBookRecord } from './ThemeBook'

const render = (
  records: ReadonlyMap<string, ThemeBookRecord> | null,
  options: { failed?: boolean; group?: string; selected?: string } = {},
) =>
  renderToStaticMarkup(
    <ThemeBookView
      title="赶海图鉴"
      eyebrow="TIDAL FLATS"
      hint="退潮后点泥滩上发光的小圈"
      groups={TIDE_BOOK_GROUPS}
      entries={TIDE_BOOK}
      records={records}
      failed={options.failed ?? false}
      onClose={() => undefined}
      initialGroup={options.group ?? null}
      initialSelection={options.selected ?? null}
    />,
  )

const found = new Map([['clam', { count: 3, firstFoundAt: '2026-12-03T02:00:00Z' }]])

describe('赶海图鉴', () => {
  it('和海洋观察册同一个版式：左边分类目录带进度，右边筛选 + 卡片墙', () => {
    const html = render(found)
    expect(html).toContain('fish-book theme-book')
    expect(html).toContain('fish-book-nav')
    expect(html).toContain(`已找到 1 / ${TIDE_BOOK.length} 种`)
    for (const group of TIDE_BOOK_GROUPS) expect(html).toContain(group.label)
    // 「泥滩上」那一类：找到 1 种。
    const mud = TIDE_BOOK.filter((entry) => entry.group === '泥滩上').length
    expect(html).toContain(`1/${mud}`)
    expect(html).toContain('已找到')
    expect(html).toContain('未发现')
  })

  it('找到的显示名字和次数；没找到的是剪影，只给「去哪儿找」', () => {
    const html = render(found)
    expect(html).toContain('花蛤')
    expect(html).toContain('找到 3 次')
    expect(html).not.toContain('小章鱼')
    expect(html).toContain('最低潮的时候')
  })

  it('点进一类：只列这一类，顶上一句那块地长什么样', () => {
    const html = render(found, { group: '小岛潮池' })
    expect(html).toContain('灯塔小岛脚下那一圈礁石')
    expect(html).not.toContain('data-entry="clam"')
    expect(html).toContain('data-entry="octopus"')
  })

  it('详情页：找到的给小知识，没找到的不给', () => {
    expect(render(found, { selected: 'clam' })).toContain('钻进泥里')
    const missing = render(found, { selected: 'octopus' })
    expect(missing).not.toContain('躲在石头缝里')
    expect(missing).toContain('最低潮的时候')
  })

  it('读取中与读取失败', () => {
    expect(render(null)).toContain('正在翻开图鉴')
    expect(render(null, { failed: true })).toContain('读取失败')
  })

  it('每一条都归进了一个分类，分类没有空的', () => {
    const labels = new Set(TIDE_BOOK_GROUPS.map((group) => group.label))
    for (const entry of TIDE_BOOK) expect(labels.has(entry.group!), entry.name).toBe(true)
    for (const group of TIDE_BOOK_GROUPS)
      expect(TIDE_BOOK.some((entry) => entry.group === group.label)).toBe(true)
  })
})
