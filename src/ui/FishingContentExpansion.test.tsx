import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CollectionEntry } from '../save'
import {
  FISH_CATALOG,
  FISH_SPECIES,
  KEEPSAKES,
  shinyLook,
} from '../themes/coralArchipelago/fishing/fishingRules'
import type { FishingCatch } from '../themes/shared/boatFishing'
import type { CatchNote } from '../store/gameStore'
import { FishBookView } from './FishBook'
import { FishIcon } from './FishIcon'
import { FishingPanelBody } from './FishingPanel'

/** 内容扩充五项的界面：异色、纪录、小收藏、清晨 / 黄昏的标签（规划 1.14.0 §18）。 */
const noop = () => undefined
const clown = FISH_SPECIES.find((s) => s.id === 'clownfish')!

const card = (fish: FishingCatch, note: CatchNote | null) =>
  renderToStaticMarkup(
    <FishingPanelBody
      fishing={{ phase: 'result', outcome: 'caught', catch: fish, elapsed: 9 }}
      catchNote={note}
      onPress={noop}
      onRelease={noop}
      onCancel={noop}
      onSteer={noop}
    />,
  )

const entry = (
  entryId: string,
  bestSizeCm = 10,
  collectionId = 'fish',
  catchCount = 1,
): CollectionEntry => ({
  ownerScope: 'user:1',
  slotId: 'slot',
  collectionId,
  entryId,
  catchCount,
  bestSizeCm,
  firstCaughtAt: '2026-11-06T01:00:00Z',
  lastCaughtAt: '2026-11-06T02:00:00Z',
  schemaVersion: 1,
  dirty: false,
  localRevision: 1,
})

const book = (
  entries: CollectionEntry[],
  options: { page?: number; shiny?: string[]; selected?: string } = {},
) =>
  renderToStaticMarkup(
    <FishBookView
      catalog={FISH_CATALOG}
      entries={new Map(entries.map((item) => [item.entryId, item]))}
      shiny={new Set(options.shiny ?? [])}
      page={options.page ?? -1}
      onPage={noop}
      onClose={noop}
      initialSelection={options.selected ?? null}
    />,
  )

const fish = (overrides: Partial<FishingCatch> = {}): FishingCatch => ({
  speciesId: clown.id,
  name: clown.name,
  rarity: clown.rarity,
  sizeCm: 9,
  color: clown.look.color,
  look: clown.look,
  ...overrides,
})

describe('异色版的卡片和图鉴（内容扩充 1）', () => {
  it('titles a shiny catch, rings the card gold and says when the book slot lights up', () => {
    const look = shinyLook(clown.look)
    const html = card(fish({ shiny: true, look, color: look.color }), {
      isNew: false,
      isRecord: false,
      catchCount: 4,
      shinyNew: true,
    })
    expect(html).toContain('钓到异色的了')
    expect(html).toContain('fishing-catch is-shiny')
    expect(html).toContain('「异色」点亮了')
    expect(html).toContain(look.color)
    const plain = card(fish(), { isNew: false, isRecord: false, catchCount: 4 })
    expect(plain).not.toContain('异色')
  })

  it('puts a grey empty shiny slot on every fish card, and a lit one once caught', () => {
    const html = book([entry('clownfish')], { page: 0 })
    const fishCards = FISH_CATALOG.pages[0]!.entries.length
    expect(html.match(/class="fish-book-shiny"/g)?.length).toBe(fishCards)
    expect(html).not.toContain('fish-book-shiny got')
    const lit = book([entry('clownfish')], { page: 0, shiny: ['clownfish'] })
    expect(lit.match(/fish-book-shiny got/g)?.length).toBe(1)
    expect(lit).toContain('✨ 异色 1')
    expect(lit).toContain('fish-book-card is-shiny')
    expect(lit).toContain('👑 已收藏异色')
    expect(html).not.toContain('fish-book-card is-shiny')
  })

  it('explains the shiny slot in the detail page', () => {
    const missing = book([entry('clownfish')], { selected: 'clownfish' })
    expect(missing).toContain('还没钓到')
    expect(missing).toContain('3%')
    const got = book([entry('clownfish')], { selected: 'clownfish', shiny: ['clownfish'] })
    expect(got).toContain('fish-observation-shiny got')
    expect(got).toContain('aria-label="选择展示版本"')
    expect(got).toContain('👑 异色版')
    expect(missing).not.toContain('aria-label="选择展示版本"')
  })
})

describe('大小纪录（内容扩充 2）', () => {
  it('says 新纪录 with the old best on the card when the record is broken', () => {
    const html = card(fish({ sizeCm: 11 }), {
      isNew: false,
      isRecord: true,
      catchCount: 5,
      previousBestCm: 9.5,
    })
    expect(html).toContain('新纪录！')
    expect(html).toContain('9.5 cm')
  })

  it('shows the biggest size on the card and in the detail page', () => {
    expect(book([entry('clownfish', 10.5)], { page: 0 })).toContain('最大 10.5 cm')
    const detail = book([entry('clownfish', 10.5)], { selected: 'clownfish' })
    expect(detail).toContain('最大尺寸')
    expect(detail).toContain('10.5')
  })
})

describe('小收藏的卡片和图鉴页（内容扩充 3）', () => {
  const shell = KEEPSAKES[0]!
  const keepsake = (overrides: Partial<FishingCatch> = {}): FishingCatch => ({
    collection: 'keepsakes',
    speciesId: shell.id,
    name: shell.name,
    rarity: shell.rarity,
    sizeCm: 4,
    color: shell.look.color,
    look: shell.look,
    ...overrides,
  })

  it('titles the catch and counts towards the set', () => {
    const html = card(keepsake(), {
      isNew: true,
      isRecord: false,
      catchCount: 1,
      keepsakes: [3, 10],
    })
    expect(html).toContain('捞到一件小收藏！')
    expect(html).toContain('「小收藏」（3/10）')
    const done = card(keepsake(), {
      isNew: true,
      isRecord: false,
      catchCount: 1,
      keepsakes: [10, 10],
    })
    expect(done).toContain('全部集齐了')
  })

  it('draws an icon for every keepsake shape', () => {
    for (const item of KEEPSAKES) {
      const html = renderToStaticMarkup(<FishIcon look={item.look} />)
      expect(html, item.id).toContain(item.look.color)
    }
  })

  it('has its own page with a collection meter that does not count towards the fish', () => {
    const pages = FISH_CATALOG.pages.length
    // 收藏组里的顺序：怪东西、海图、小收藏。
    const html = book(
      [entry(KEEPSAKES[0]!.id, 4, 'keepsakes'), entry(KEEPSAKES[1]!.id, 9, 'keepsakes', 2)],
      { page: pages + 2 },
    )
    expect(html).toContain('小收藏')
    expect(html).toContain('集齐进度 2 / 10')
    expect(html).toContain('🐚')
    expect(html).toContain('2 件')
    expect(html).toContain(`已收集 0 / ${FISH_SPECIES.length}`)
    // 小收藏没有异色那一格。
    expect(html).not.toContain('fish-book-shiny')
  })
})

describe('清晨 / 黄昏的标签（内容扩充 5）', () => {
  it('says only at dusk / only at dawn on the card and in the detail page', () => {
    const snapper = book([], { page: 2 })
    expect(snapper).toContain('（只在黄昏）')
    const detail = book([entry('parrotfish')], { selected: 'parrotfish' })
    expect(detail).toContain('只在清晨')
  })
})
