import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CollectionEntry } from '../save'
import type { BoxNote } from '../store/gameStore'
import { TOY_BOOK } from '../themes/coralArchipelago/blindBox/toyBook'
import { FISH_CATALOG } from '../themes/coralArchipelago/fishing/fishingRules'
import type { BoxReveal, FishingSnapshot } from '../themes/shared/boatFishing'
import { FishBookView } from './FishBook'
import { FishingPanelBody } from './FishingPanel'
import { controlGroups } from './controlsHelpData'
import { GAMEPAD_KEYS } from './keyLabels'

const noop = () => undefined
const render = (
  fishing: Exclude<FishingSnapshot, { phase: 'ready' }>,
  boxNote: BoxNote | null = null,
  keys = undefined as typeof GAMEPAD_KEYS | undefined,
) =>
  renderToStaticMarkup(
    <FishingPanelBody
      fishing={fishing}
      catchNote={null}
      boxNote={boxNote}
      onPress={noop}
      onRelease={noop}
      onCancel={noop}
      onSteer={noop}
      onOpenBox={noop}
      {...(keys ? { keys } : {})}
    />,
  )

const goldCar: BoxReveal = {
  id: 'car-11-gold',
  collection: 'toys',
  name: '黄金火箭',
  tier: 'hidden',
  series: 'car',
  seriesLabel: '赛车',
  emoji: '🏎️',
  color: '#f3c54a',
}

describe('开箱的面板（规划 1.15.0 B2）', () => {
  it('offers to open a box when parked beside one, and counts down during the cooldown', () => {
    const ready = render({ phase: 'box-ready', cooldown: 0, boxes: 3, deck: 12 })
    expect(ready).toContain('开箱')
    expect(ready).toContain('<kbd>F</kbd>')
    expect(ready).toContain('<kbd>空格</kbd>')
    expect(ready).toContain('水里 3 只 · 船上 12 只')
    const waiting = render({ phase: 'box-ready', cooldown: 4, boxes: 2, deck: 12, spotLabel: '货轮边' })
    expect(waiting).toContain('4 秒后能开')
    expect(waiting).not.toContain('fishing-open-box')
    // 冷却中又在钓点里：可以先钓鱼。
    expect(waiting).toContain('抛竿')
  })

  it('shows an extra "reel in and open" button only while a box is in reach', () => {
    const waiting = { phase: 'waiting', perfect: false, nibble: false, biting: false } as const
    expect(render(waiting)).not.toContain('fishing-open-box')
    const near = render({ ...waiting, boxReady: true })
    expect(near).toContain('收线去开箱')
    expect(near).toContain('<kbd>空格</kbd>')
    // 提竿按钮还在原处。
    expect(near).toContain('提竿')
    expect(render({ ...waiting, boxReady: true }, null, GAMEPAD_KEYS)).toContain('<kbd>Y</kbd>')
  })

  it('swaps "fish again" for "open" on the result card when a box is in reach', () => {
    const result = { phase: 'result', outcome: 'missed', catch: null, elapsed: 9 } as const
    expect(render(result)).toContain('再钓一次')
    const near = render({ ...result, boxReady: true })
    expect(near).toContain('🎁 开箱')
    expect(near).not.toContain('再钓一次')
  })

  it('narrates each stage of the ceremony, and only lets the child give up before the box is open', () => {
    expect(render({ phase: 'box', stage: 'hook', elapsed: 0, reveal: null })).toContain('甩竿，钩住箱子！')
    expect(render({ phase: 'box', stage: 'pull', elapsed: 0, reveal: null })).toContain('放弃')
    const shaking = render({ phase: 'box', stage: 'shake', elapsed: 0, reveal: goldCar })
    expect(shaking).toContain('咚、咚、咚')
    expect(shaking).not.toContain('放弃')
  })

  it('shows the toy card with a gold border for hidden toys, the new-toy note and the ×N count', () => {
    const fresh = render(
      { phase: 'box', stage: 'card', elapsed: 0, reveal: goldCar },
      { id: 'car-11-gold', isNew: true, count: 1, toys: [1, 46] },
    )
    expect(fresh).toContain('隐藏款')
    expect(fresh).toContain('is-hidden')
    expect(fresh).toContain('黄金火箭')
    expect(fresh).toContain('新玩具！已放进图鉴「盲盒」（1/46）')
    const again = render(
      { phase: 'box', stage: 'card', elapsed: 0, reveal: goldCar, spotLabel: '货轮边' },
      { id: 'car-11-gold', isNew: false, count: 3, toys: [9, 46] },
    )
    expect(again).toContain('×3')
    // 开完箱直接抛竿就能钓。
    expect(again).toContain('抛竿')
    const egg = render({
      phase: 'box',
      stage: 'card',
      elapsed: 0,
      boxReady: true,
      reveal: {
        id: 'egg-crab',
        collection: 'boxeggs',
        name: '小螃蟹',
        tier: 'empty',
        series: 'egg',
        seriesLabel: '空箱彩蛋',
        emoji: '🦀',
        color: '#e8573a',
        line: '空箱子里蹦出一只小螃蟹，朝你挥了挥钳子！',
      },
    })
    expect(egg).toContain('空箱子……可是有惊喜！')
    expect(egg).toContain('挥了挥钳子')
    expect(egg).toContain('再开一只')
  })

  it('lists the box controls in the controls help', () => {
    const groups = controlGroups('xbox')
    const box = groups.find((group) => group.title.includes('开盲盒'))!
    expect(box.rows[0]!.keyboard).toContain('Space')
    expect(box.rows[0]!.gamepad).toContain('Y')
  })
})

const toyEntry = (collectionId: string, entryId: string, catchCount: number): CollectionEntry => ({
  ownerScope: 'user:1',
  slotId: 'slot',
  collectionId,
  entryId,
  catchCount,
  bestSizeCm: 1,
  firstCaughtAt: '2026-11-06T01:00:00Z',
  lastCaughtAt: '2026-11-06T02:00:00Z',
  schemaVersion: 1,
  dirty: false,
  localRevision: 1,
})

describe('图鉴「盲盒」分类（规划 1.15.0 B3）', () => {
  const catalog = { ...FISH_CATALOG, toys: TOY_BOOK }
  const entries = [
    toyEntry('toys', 'mecha-1-head', 2),
    toyEntry('toys', 'mecha-1-legs', 1),
    toyEntry('toys', 'car-11-gold', 2),
    toyEntry('toys', 'dino-03', 1),
    toyEntry('boxeggs', 'egg-crab', 4),
  ]
  const view = (initialSelection: string | null) =>
    renderToStaticMarkup(
      <FishBookView
        catalog={catalog}
        entries={new Map(entries.map((entry) => [entry.entryId, entry]))}
        page={-1}
        onPage={noop}
        onClose={noop}
        initialSelection={initialSelection}
      />,
    ).replace(/<!-- -->/g, '')

  it('adds a 盲盒 group with three shelves and the egg page, each with its own progress', () => {
    const html = view(null)
    expect(html).toContain('盲盒')
    expect(html).toContain('变形金刚')
    expect(html).toMatch(/变形金刚<small[^>]*>2\/24/)
    expect(html).toMatch(/赛车<small[^>]*>1\/12/)
    expect(html).toMatch(/恐龙<small[^>]*>1\/10/)
    expect(html).toMatch(/空箱彩蛋<small[^>]*>1\/6/)
    // 顶上总进度：玩具 4 / 46（彩蛋不算）。
    expect(html).toContain('🎁 盲盒 4/46')
  })

  it('opens the hidden car straight from the card, gold-framed, with how many times it was opened', () => {
    const html = view('car-11-gold')
    // 从卡片点进来直接是那辆车的详情页。
    expect(html).toContain('黄金火箭')
    expect(html).toContain('开到次数')
    expect(html).toContain('fish-detail-stage is-hidden')
    expect(html).toContain('隐藏款')
  })

  it('shows each transformer as four part slots, lit for the parts the child has', () => {
    const html = view('mecha-1-head')
    // 从零件点进来：那一台的详情，四个零件一一列出。
    expect(html).toContain('擎天柱')
    expect(html).toContain('汽车人')
    expect(html).toContain('重型卡车')
    expect(html).toContain('已拿到 ×2')
    expect(html).toContain('还没开到')
  })
})
