import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { TIDE_BOOK } from '../themes/tidalFlats/tidalForaging'
import { ThemeBookView } from './ThemeBook'

const render = (counts: ReadonlyMap<string, number> | null, failed = false) =>
  renderToStaticMarkup(
    <ThemeBookView
      title="赶海图鉴"
      entries={TIDE_BOOK}
      counts={counts}
      failed={failed}
      onClose={() => undefined}
    />,
  )

describe('赶海图鉴', () => {
  it('找到的显示名字、次数和小知识；没找到的只给"去哪儿找"', () => {
    const html = render(new Map([['clam', 3]]))
    expect(html).toContain('已找到 1 / 8 种')
    expect(html).toContain('花蛤')
    expect(html).toContain('找到 3 次')
    expect(html).toContain('钻进泥里')
    expect(html).not.toContain('小章鱼')
    expect(html).toContain('最低潮的时候')
  })
  it('读取中与读取失败', () => {
    expect(render(null)).toContain('正在翻开图鉴')
    expect(render(null, true)).toContain('读取失败')
  })
})
