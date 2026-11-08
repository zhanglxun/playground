import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DefenseView } from '../themes/cliffFortress/defense/defenseController'
import { DefenseHudView } from './DefenseHud'

const noop = () => undefined
const base: DefenseView = {
  phase: 'prep',
  earlyBonus: 6,
  era: '古代海防',
  nextUnlock: '第 6 波解锁岸防炮',
  tutorial: null,
  upgradeCost: 65,
  repairCost: 0,
  wave: 3,
  countdown: 12,
  coins: 240,
  coreHp: 24,
  coreMax: 24,
  wavesCleared: 2,
  enemiesLeft: 0,
  towerName: '岸防炮',
  towerCost: 80,
  towerRange: 9,
  towers: [
    {
      id: 'cannon',
      name: '岸防炮',
      icon: '💣',
      blurb: '打得远',
      cost: 80,
      range: 9,
      unlockWave: 6,
      locked: true,
    },
  ],
  armed: null,
  rebuildCost: 40,
  sellRefund: 63,
  laneNames: ['北湾', '南滩'],
  enemyNames: ['海盗小艇'],
  selected: null,
  message: null,
}
const render = (patch: Partial<DefenseView>) =>
  renderToStaticMarkup(<DefenseHudView view={{ ...base, ...patch }} onCommand={noop} />)

describe('海防战况卡', () => {
  it('备战期：波次、倒计时、金币、防线耐久、带奖励的提前出击', () => {
    const html = render({})
    expect(html).toContain('aria-label="海防战况"')
    expect(html).toContain('<b>3</b> 波')
    expect(html).toContain('备战 12 秒')
    expect(html).toContain('aria-label="金币 240"')
    expect(html).toContain('防线耐久 24 / 24')
    expect(html).toContain('提前出击')
    expect(html).toContain('+6 🪙')
    expect(html).toContain('北湾、南滩')
    expect(html).not.toContain('defense-meter low')
  })

  it('来袭期：显示剩余敌船，不显示提前出击；防线低于三分之一变红', () => {
    const html = render({ phase: 'wave', enemiesLeft: 4, coreHp: 7 })
    expect(html).toContain('来袭 · 剩 4 艘')
    expect(html).not.toContain('提前出击')
    expect(html).toContain('defense-meter low')
    expect(html).toContain('告急')
  })

  it('选中炮位：炮位名、工事名、耐久与拆除按钮', () => {
    const html = render({
      phase: 'wave',
      selected: { padId: 'p6', label: '角楼 6 号', status: 'ok', hp: 90, maxHp: 120, level: 1 },
    })
    expect(html).toContain('角楼 6 号')
    expect(html).toContain('岸防炮')
    expect(html).toContain('耐久 90/120')
    expect(html).toContain('拆除 +63 🪙')
    expect(html).toContain('aria-label="关闭"')
  })

  it('被打垮的炮位：重建与清理', () => {
    const html = render({
      selected: { padId: 'p2', label: '码头 2 号', status: 'ruin', hp: 0, maxHp: 120, level: 1 },
    })
    expect(html).toContain('被打垮了')
    expect(html).toContain('重建 40 🪙')
    expect(html).toContain('清理')
  })

  it('已选工事：提示点炮位并可取消', () => {
    const html = render({ armed: 'cannon' })
    expect(html).toContain('已选 <b>岸防炮</b>')
    expect(html).toContain('点一个发亮的炮位建造')
    expect(html).toContain('取消')
  })

  it('操作反馈优先显示', () => {
    const html = render({ message: '金币不够', armed: 'cannon' })
    expect(html).toContain('金币不够')
    expect(html).not.toContain('点一个发亮的炮位建造')
  })

  it('失守：弹出重开卡', () => {
    const html = render({ phase: 'over', coreHp: 0, wavesCleared: 5 })
    expect(html).toContain('role="alertdialog"')
    expect(html).toContain('防线失守了')
    expect(html).toContain('<b>5</b> 波')
    expect(html).toContain('重新开始')
    expect(html).not.toContain('提前出击')
  })
})

describe('海防成长信息', () => {
  it('奖励使用模拟精确值，不用向上取整后的倒计时推算', () => {
    const html = render({ countdown: 12, earlyBonus: 5 })
    expect(html).toContain('+5 🪙')
    expect(html).not.toContain('+6 🪙')
  })
  it('显示时代、预告、跳过引导、升级和修理价格', () => {
    const html = render({
      tutorial: '① 先建箭塔',
      repairCost: 12,
      selected: { padId: 'p2', label: '码头', status: 'ok', hp: 90, maxHp: 120, level: 1 },
    })
    for (const text of [
      '古代海防',
      '来袭预告',
      '跳过引导',
      '升级 Lv.2',
      '修理 12',
      '第 6 波解锁岸防炮',
    ])
      expect(html).toContain(text)
  })
  it('三级工事不再显示升级按钮，失守提供本波重试', () => {
    expect(
      render({
        selected: { padId: 'p2', label: '码头', status: 'ok', hp: 270, maxHp: 270, level: 3 },
      }),
    ).not.toContain('升级 Lv.')
    expect(render({ phase: 'over' })).toContain('重试本波')
  })
})
