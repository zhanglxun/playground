import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CollectionEntry } from '../save'
import { CHART_PIECES, FISH_CATALOG, GROUNDS } from '../themes/coralArchipelago/fishing/fishingRules'
import type { FishingChart, FishingSnapshot } from '../themes/shared/boatFishing'
import type { GuideArrow } from '../themes/shared/guideArrow'
import { GuideChip } from './BoatHud'
import { ChartMap, FishingPanelBody } from './FishingPanel'
import { FishBookView } from './FishBook'

const noop = () => undefined
const guide = (band: GuideArrow['band'], angle = 45): GuideArrow => ({
  id: 'golden-coconut',
  kind: 'treasure',
  label: '金椰子',
  emoji: '🥥',
  angle,
  band,
  meters: 85,
})

describe('寻宝目标条（规划 1.14.0 N2）', () => {
  it('names the target, turns the arrow to face it, and says how close it is', () => {
    const html = renderToStaticMarkup(<GuideChip guide={guide('near', 135)} />)
    expect(html).toContain('金椰子')
    expect(html).toContain('🥥')
    expect(html).toContain('rotate(135deg)')
    expect(html).toContain('boat-hud-guide is-near')
    expect(html).toContain('快到了')
    expect(html).toContain('85 米')
  })

  it('merges the rocket countdown into the same card, and stands alone when there is no target', () => {
    const merged = renderToStaticMarkup(<GuideChip guide={guide('far')} launch={{ phase: 'countdown', seconds: 8 }} />)
    expect(merged).toContain('金椰子')
    expect(merged).toContain('发射倒计时 8')
    expect(merged).toContain('is-launching')
    const alone = renderToStaticMarkup(<GuideChip guide={null} launch={{ phase: 'waiting', seconds: 95 }} />)
    expect(alone).toContain('1:35 后发射')
    expect(alone).not.toContain('➤')
    // 离得还远、或没有火箭：不挂这一行。
    expect(renderToStaticMarkup(<GuideChip guide={guide('far')} launch={{ phase: 'waiting', seconds: 300 }} />)).not.toContain('后发射')
    expect(renderToStaticMarkup(<GuideChip guide={null} launch={null} />)).toBe('')
    expect(renderToStaticMarkup(<GuideChip guide={null} launch={{ phase: 'ignition', seconds: null }} />)).toContain('点火')
  })

  it('has a wording for every distance', () => {
    const words = (['far', 'near', 'close', 'here'] as const).map((band) =>
      renderToStaticMarkup(<GuideChip guide={guide(band)} />),
    )
    expect(new Set(words).size).toBe(4)
    expect(words[0]).toContain('还很远')
    expect(words[3]).toContain('就在这儿')
  })
})

describe('漂流瓶里的小地图', () => {
  const chart: FishingChart = {
    islands: [
      { x: -20, y: 10, r: 15 },
      { x: 30, y: -25, r: 12 },
    ],
    target: { x: 30, y: -25 },
    boat: { x: 0, y: 0 },
    emoji: '🗺️',
  }

  it('draws every island, the boat and a blinking target', () => {
    const html = renderToStaticMarkup(<ChartMap chart={chart} />)
    expect(html.match(/fishing-chart-island/g)).toHaveLength(2)
    expect(html).toContain('fishing-chart-boat')
    expect(html).toContain('fishing-chart-target')
    expect(html).toContain('🗺️')
    expect(html).toContain('role="img"')
  })

  it('shows up on the bottle card, above the note', () => {
    const html = renderToStaticMarkup(
      <FishingPanelBody
        fishing={
          {
            phase: 'result',
            outcome: 'caught',
            catch: {
              collection: 'oddities',
              note: '纸条上画着半张海图',
              chart,
              speciesId: 'drift-bottle',
              name: '漂流瓶',
              rarity: 'uncommon',
              sizeCm: 25,
              color: '#6fae95',
              look: { shape: 'bottle', proportions: [1, 1, 1], color: '#6fae95', accent: '#f3e6c4', pattern: 'none' },
            },
          } as FishingSnapshot as Exclude<FishingSnapshot, { phase: 'ready' }>
        }
        catchNote={null}
        onPress={noop}
        onRelease={noop}
        onCancel={noop}
        onSteer={noop}
      />,
    )
    expect(html.indexOf('fishing-chart')).toBeGreaterThan(-1)
    expect(html.indexOf('fishing-chart')).toBeLessThan(html.indexOf('纸条上画着半张海图'))
  })
})

describe('找到东西的卡片', () => {
  const found = (kind: 'treasure' | 'chart' | 'ground' | undefined) =>
    renderToStaticMarkup(
      <FishingPanelBody
        fishing={{ phase: 'found', treasureId: 'x', name: '某物', emoji: '🥥', text: '说明', ...(kind ? { kind } : {}) }}
        catchNote={null}
        onPress={noop}
        onRelease={noop}
        onCancel={noop}
        onSteer={noop}
      />,
    )

  it('titles a treasure, a chart piece and a new ground differently, and says which page they went to', () => {
    expect(found(undefined)).toContain('找到宝物了！')
    expect(found('treasure')).toContain('怪东西')
    expect(found('chart')).toContain('找到海图碎片了！')
    expect(found('chart')).toContain('「海图」')
    expect(found('ground')).toContain('到了新钓场！')
  })
})

describe('图鉴「海图」页', () => {
  const entry = (entryId: string): CollectionEntry => ({
    ownerScope: 'user:1',
    slotId: 'slot',
    collectionId: 'charts',
    entryId,
    catchCount: 1,
    bestSizeCm: 1,
    firstCaughtAt: '2026-11-05T01:00:00Z',
    lastCaughtAt: '2026-11-05T01:00:00Z',
    schemaVersion: 1,
    dirty: false,
    localRevision: 1,
  })
  const pages = FISH_CATALOG.pages.length
  const render = (found: string[], page: number) =>
    renderToStaticMarkup(
      <FishBookView
        catalog={FISH_CATALOG}
        entries={new Map(found.map((id) => [id, entry(id)]))}
        page={page}
        onPage={noop}
        onClose={noop}
      />,
    )

  it('adds a chart tab after the oddities tab, counting what has been found', () => {
    const html = render(['chart-wreck-1'], -1)
    expect(html).toContain('<i class="fish-book-nav-icon" aria-hidden="true">🗺️</i>海图')
    expect(html.indexOf('怪东西')).toBeLessThan(html.indexOf('海图'))
    expect(render(['chart-wreck-1'], pages + 1)).toContain(`1/${CHART_PIECES.length + GROUNDS.length}`)
  })

  it('shows found chart pieces and unfound ones with a hint, and keeps them out of the fish count', () => {
    const html = render(['chart-wreck-1'], pages + 1)
    expect(html).toContain('沉船礁 · 海图碎片 1/3')
    expect(html).toContain('fish-book-card unknown')
    expect(html).toContain('找到于')
    expect(html).toContain('已收集 0 / ')
  })
})
