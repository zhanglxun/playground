import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { createDefaultPlayerProfile, unlockThemes } from '../profile'
import type { SaveSlotSummary } from '../save'
import { THEME_CATALOG } from '../themes/themeCatalog'
import { ThemeSelectionScreen } from './ThemeSelectionScreen'

const noop = vi.fn()
const alwaysOpen = THEME_CATALOG.filter((entry) => entry.unlock.kind === 'always').map(
  (entry) => entry.id,
)
const profile = unlockThemes(createDefaultPlayerProfile(), alwaysOpen)

function render(extra: Partial<Parameters<typeof ThemeSelectionScreen>[0]> = {}): string {
  return renderToStaticMarkup(
    <ThemeSelectionScreen
      entries={THEME_CATALOG}
      profile={profile}
      saveSlots={{}}
      onContinue={noop}
      onNew={noop}
      onRename={async () => undefined}
      onDelete={noop}
      onResolveConflict={noop}
      onCopy={noop}
      {...extra}
    />,
  )
}

describe('选场景页：世界书架', () => {
  it('品牌是奇境乐园，不再出现旧名字', () => {
    const html = render()
    expect(html).toContain('奇境乐园')
    expect(html).toContain('口袋里的治愈小世界')
    expect(html).not.toContain('世界主题护照')
    expect(html).not.toContain('Theme Park Explorer')
  })

  it('新用户：主按钮是可点击的「登岛开始」，不是灰掉的「新建后开始」', () => {
    const html = render()
    expect(html).toContain('开始你的第一座岛')
    expect(html).toContain('登岛开始')
    expect(html).not.toContain('新建后开始')
    expect(html).not.toMatch(/class="home-cta"[^>]*disabled/)
  })

  it('有存档的老用户：首屏是「继续经营」', () => {
    const slot = {
      id: 'slot-1',
      name: '我的小岛',
      hasPayload: true,
      syncState: 'synced',
      updatedAt: '2026-11-20T10:00:00.000Z',
      summary: { coins: 1234, savedAt: '2026-11-20T10:00:00.000Z' },
      save: null,
    } as unknown as SaveSlotSummary
    const html = render({ saveSlots: { sydney: [slot] } })
    expect(html).toContain('继续上次游玩')
    expect(html).toContain('我的小岛')
    expect(html).toContain('1,234')
  })

  it('14 个世界全部露出：已解锁成卡片，未解锁成「雾中的岛」并带进度', () => {
    const html = render({ unlockStats: { bestParkCoins: 500, themesVisited: 0 } })
    for (const entry of THEME_CATALOG) expect(html).toContain(entry.title)
    expect(html).toContain('一座乐园攒到 2,000 金币后开放')
    expect(html).toContain('500 / 2,000')
    expect(html).toContain('下一座')
    // 只有金币门槛最低的那一座带「下一座」
    expect(html.match(/world-next/g)).toHaveLength(1)
  })

  it('分好四组，挑战单独成组', () => {
    const html = render()
    for (const title of ['海岛 · 治愈', '城市 · 探索', '自然奇观', '挑战 · 高能'])
      expect(html).toContain(title)
  })

  it('护照：到访的世界计入邮票数', () => {
    const visited = { ...profile, passportStamps: ['sydney', 'coral-cove'] }
    const html = render({ profile: visited })
    expect(html).toContain('已到访')
    expect(html).toContain(`<b>2</b> / ${THEME_CATALOG.length}`)
  })
})
