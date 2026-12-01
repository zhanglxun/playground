import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CollectionEntry } from '../save'
import type { BoxNote } from '../store/gameStore'
import { TOY_BOOK } from '../themes/coralArchipelago/blindBox/toyBook'
import { FISH_CATALOG } from '../themes/coralArchipelago/fishing/fishingRules'
import type { BoxReveal, BoxStage, FishingSnapshot } from '../themes/shared/boatFishing'
import { FishBookView } from './FishBook'
import { ToyPreview } from './ToyPreview'
import { FishingPanelBody } from './FishingPanel'
import { BoxCeremonyView } from './BoxCeremony'
import { spinBeats } from './spinBeats'
import { controlGroups } from './controlsHelpData'
import { GAMEPAD_KEYS } from './keyLabels'

const noop = () => undefined
const render = (
  fishing: Exclude<FishingSnapshot, { phase: 'ready' }>,
  keys = undefined as typeof GAMEPAD_KEYS | undefined,
) =>
  renderToStaticMarkup(
    <FishingPanelBody
      fishing={fishing}
      catchNote={null}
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

const crab: BoxReveal = {
  id: 'egg-crab',
  collection: 'boxeggs',
  name: '小螃蟹',
  tier: 'empty',
  series: 'egg',
  seriesLabel: '空箱彩蛋',
  emoji: '🦀',
  color: '#e8573a',
  line: '空箱子里蹦出一只小螃蟹，朝你挥了挥钳子！',
}

const ceremony = (stage: BoxStage, reveal: BoxReveal, note: BoxNote | null = null, keys?: typeof GAMEPAD_KEYS) =>
  renderToStaticMarkup(
    <BoxCeremonyView
      fishing={{ phase: 'box', stage, elapsed: 0, duration: null, reveal }}
      note={note}
      onPress={noop}
      {...(keys ? { keys } : {})}
    />,
  ).replace(/<!-- -->/g, '')

describe('捞箱子的提示条和面板（规划 1.15.0 第二轮）', () => {
  it('offers the grapple when a box is in the ring, warns when going too fast, and counts down during the cooldown', () => {
    const ready = render({ phase: 'box-ready', cooldown: 0, boxes: 3, deck: 12 })
    expect(ready).toContain('捞箱子')
    expect(ready).toContain('<kbd>F</kbd>')
    expect(ready).toContain('<kbd>空格</kbd>')
    expect(ready).toContain('水里 3 只 · 船上 12 只')
    const fast = render({ phase: 'box-ready', cooldown: 0, boxes: 3, deck: 12, tooFast: true })
    expect(fast).toContain('慢一点')
    expect(fast).not.toContain('fishing-open-box')
    const waiting = render({ phase: 'box-ready', cooldown: 4, boxes: 2, deck: 12, spotLabel: '货轮边' })
    expect(waiting).toContain('4 秒后能捞')
    expect(waiting).not.toContain('fishing-open-box')
    expect(waiting).toContain('抛竿')
    // 在钓点里：F 是抛竿，捞箱子只给空格。
    const both = render({ phase: 'box-ready', cooldown: 0, boxes: 2, deck: 12, spotLabel: '货轮边' })
    expect(both).toContain('抛竿 <kbd>F</kbd>')
    expect(both).toMatch(/捞箱子 +<kbd>空格<\/kbd>/)
  })

  it('shows an extra "reel in and hook the box" button only while a box is in reach', () => {
    const waiting = { phase: 'waiting', perfect: false, nibble: false, biting: false } as const
    expect(render(waiting)).not.toContain('fishing-open-box')
    const near = render({ ...waiting, boxReady: true })
    expect(near).toContain('收线去捞箱子')
    expect(near).toContain('<kbd>空格</kbd>')
    expect(near).toContain('提竿')
    expect(render({ ...waiting, boxReady: true }, GAMEPAD_KEYS)).toContain('<kbd>Y</kbd>')
  })

  it('swaps "fish again" for "hook the box" on the result card when a box is in reach', () => {
    const result = { phase: 'result', outcome: 'missed', catch: null, elapsed: 9 } as const
    expect(render(result)).toContain('再钓一次')
    const near = render({ ...result, boxReady: true })
    expect(near).toContain('捞箱子')
    expect(near).not.toContain('再钓一次')
  })

  it('narrates the grapple stages, lets the child give up, and leaves the ceremony to the centre overlay', () => {
    expect(render({ phase: 'box', stage: 'stow', elapsed: 0, reveal: null })).toContain('换上抓钩')
    expect(render({ phase: 'box', stage: 'hook', elapsed: 0, reveal: null })).toContain('甩出抓钩')
    expect(render({ phase: 'box', stage: 'pull', elapsed: 0, reveal: null })).toContain('放弃')
    for (const stage of ['spin', 'burst', 'reveal', 'card'] as const)
      expect(render({ phase: 'box', stage, elapsed: 0, reveal: goldCar })).toBe('')
  })
})

describe('屏幕中央的开箱仪式（规划 1.15.0 第二轮）', () => {
  it('spins, bursts and rises with a fast-forward button, without the card yet', () => {
    expect(ceremony('spin', goldCar)).toContain('转呀转')
    expect(ceremony('burst', goldCar)).toContain('砰！')
    const rising = ceremony('reveal', goldCar)
    expect(rising).toContain('哇')
    expect(rising).toContain('快进')
    expect(rising).not.toContain('收下')
    // 全屏遮罩 + 中间的 3D 场景（没有 WebGL 时画会转的箱子）。
    expect(rising).toContain('box-ceremony-backdrop')
    expect(rising).toContain('box-ceremony-stage')
  })

  it('shows the card with name, stars, series badge, gold border for hidden toys, the new-toy note and the 收下 button', () => {
    const fresh = ceremony('card', goldCar, { id: 'car-11-gold', isNew: true, count: 1, toys: [1, 46] })
    expect(fresh).toContain('黄金火箭')
    expect(fresh).toContain('隐藏款')
    expect(fresh).toContain('box-ceremony-card is-hidden')
    expect(fresh).toContain('3 颗星')
    expect(fresh).toContain('赛车')
    expect(fresh).toContain('新玩具！已放进图鉴「盲盒」（1/46）')
    expect(fresh).toContain('收下 <kbd>空格</kbd>')
    expect(fresh).not.toContain('快进')
    const again = ceremony('card', goldCar, { id: 'car-11-gold', isNew: false, count: 3, toys: [9, 46] })
    expect(again).toContain('×3')
    expect(ceremony('card', goldCar, null, GAMEPAD_KEYS)).toContain('收下 <kbd>A</kbd>')
  })

  it('gives empty boxes their little surprise instead of stars', () => {
    const egg = ceremony('card', crab)
    expect(egg).toContain('空箱子……可是有惊喜！')
    expect(egg).toContain('挥了挥钳子')
    expect(egg).not.toContain('颗星')
    expect(egg).toContain('box-ceremony is-empty')
  })

  it('schedules the drum beats closer and closer, higher and higher', () => {
    const beats = spinBeats(2.6)
    expect(beats.length).toBeGreaterThanOrEqual(8)
    for (let i = 2; i < beats.length; i++) {
      expect(beats[i]!.at - beats[i - 1]!.at).toBeLessThanOrEqual(beats[i - 1]!.at - beats[i - 2]!.at + 1e-9)
      expect(beats[i]!.rate).toBeGreaterThan(beats[i - 1]!.rate)
    }
    expect(beats.at(-1)!.at).toBeLessThan(2.6)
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

  it('adds a 盲盒 group with four shelves and the egg page, each with its own progress', () => {
    const html = view(null)
    expect(html).toContain('盲盒')
    expect(html).toContain('变形金刚')
    expect(html).toMatch(/变形金刚<small[^>]*>2\/84/)
    expect(html).toMatch(/赛车<small[^>]*>1\/12/)
    expect(html).toMatch(/恐龙<small[^>]*>1\/10/)
    expect(html).toMatch(/航天<small[^>]*>0\/8/)
    expect(html).toMatch(/空箱彩蛋<small[^>]*>1\/6/)
    // 顶上总进度：玩具 4 / 114（彩蛋不算；航天 8 件只从发射回收舱里开出来）。
    expect(html).toContain('🎁 盲盒 4/114')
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
    expect(html).toContain('已拿到 ×2')
    expect(html).toContain('还没开到')
  })

  it('shows an unfinished transformer as a blueprint: the vehicle form stays locked until all four parts are in', () => {
    const partial = view('mecha-1-head')
    expect(partial).toContain('蓝色虚影')
    expect(partial).toContain('🔒')
    expect(partial).toContain('disabled')
    // 没集齐：不能提前看到变形后是什么（车型的名字也不能漏出来）。
    expect(partial).not.toContain('重型卡车')
    expect(partial).toContain('？？？')
  })
})


describe('盲盒模型观察', () => {
  it('provides the same viewing controls with automatic rotation initially off', () => {
    for (const id of ['mecha-1', 'car-01', 'dino-01', 'egg-crab']) {
      const html = renderToStaticMarkup(<ToyPreview id={id} label="模型" emoji="🎁" color="#ffffff" />)
      expect(html).toContain('特色演示')
      expect(html).toContain('aria-pressed="false">自动旋转')
      expect(html).toContain('暂停动作')
      expect(html).toContain('放大模型')
      expect(html).toContain('缩小模型')
      expect(html).toContain('重置视角')
      expect(html).toContain('拖动旋转 · 滚轮缩放')
    }
  })
})
