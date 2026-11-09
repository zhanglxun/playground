import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DefenseView } from '../themes/cliffFortress/defense/defenseController'
import { DefenseHudView } from './DefenseHud'

const noop = () => undefined
const base: DefenseView = {
  phase: 'play',
  act: 1,
  actName: '第一幕',
  era: '古代海防',
  assault: 2,
  assaults: 4,
  climax: false,
  commander: 'cruise',
  commanderSeconds: 12,
  targetGate: '东岸浅滩',
  targetGates: ['东岸浅滩'],
  scout: 'none',
  escorts: 1,
  mechanism: '第一幕：4 次常规进攻 + 幕末总攻，打退总攻进入第二幕 · 这次 1 路',
  test: { speed: 1, invincible: false },
  status: '母船巡航中，主攻东岸浅滩 · 12 秒后集结',
  mothershipStock: 9,
  mothershipStockMax: 12,
  hurryBonus: 6,
  canHurry: true,
  nextUnlock: '第二幕解锁岸防炮',
  tutorial: null,
  upgradeCost: 65,
  repairCost: 0,
  coins: 240,
  coreHp: 24,
  coreMax: 24,
  bestLabel: '第一幕 · 第 2 次进攻',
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
      unlockAct: 2,
      locked: true,
    },
  ],
  armed: null,
  rebuildCost: 40,
  sellRefund: 63,
  gateNames: ['海湾沙滩', '东岸浅滩'],
  enemyNames: ['弓手划艇'],
  selected: null,
  message: null,
}
const render = (patch: Partial<DefenseView>) =>
  renderToStaticMarkup(<DefenseHudView view={{ ...base, ...patch }} onCommand={noop} />)

describe('海防战况卡', () => {
  it('巡航期：幕、母船动向、金币、防线耐久、带奖励的迎战', () => {
    const html = render({})
    expect(html).toContain('aria-label="海防战况"')
    expect(html).toContain('第一幕')
    expect(html).toContain('第 2/4 次进攻')
    expect(html).toContain('母船巡航中，主攻东岸浅滩')
    expect(html).toContain('母船甲板 <b>9</b> 艘')
    expect(html).toContain('aria-label="金币 240"')
    expect(html).toContain('防线耐久 24 / 24')
    expect(html).toContain('迎战')
    expect(html).toContain('+6 🪙')
    expect(html).toContain('海湾沙滩、东岸浅滩')
    expect(html).not.toContain('defense-meter low')
  })

  it('来袭期：显示剩余敌船，不显示迎战；防线低于三分之一变红', () => {
    const html = render({ commander: 'assault', canHurry: false, enemiesLeft: 4, coreHp: 7 })
    expect(html).toContain('来袭 · 剩 4 艘')
    expect(html).not.toContain('⚔ 迎战')
    expect(html).toContain('defense-meter low')
    expect(html).toContain('告急')
  })

  it('选中炮位：炮位名、工事名、耐久与拆除按钮', () => {
    const html = render({
      commander: 'assault',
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
    const html = render({ phase: 'over', coreHp: 0, canHurry: false })
    expect(html).toContain('role="alertdialog"')
    expect(html).toContain('防线失守了')
    expect(html).toContain('重新开始')
    expect(html).toContain('第一幕 · 第 2 次进攻')
    expect(html).not.toContain('⚔ 迎战')
  })
})

describe('海防成长信息', () => {
  it('迎战奖励直接用模拟给的精确值', () => {
    const html = render({ commanderSeconds: 12, hurryBonus: 5 })
    expect(html).toContain('+5 🪙')
    expect(html).not.toContain('+6 🪙')
  })
  it('集结与胜利', () => {
    expect(render({ commander: 'muster', status: '⚠ 海盗在海湾沙滩外集结！' })).toContain('集结中')
    expect(render({ phase: 'victory', canHurry: false })).toContain('崖岛守住了')
  })
  it('显示时代、预告、跳过引导、升级和修理价格', () => {
    const html = render({
      tutorial: '① 先建箭塔',
      repairCost: 12,
      selected: { padId: 'p2', label: '码头', status: 'ok', hp: 90, maxHp: 120, level: 1 },
    })
    for (const text of [
      '古代海防',
      '会出：弓手划艇',
      '跳过引导',
      '升级 Lv.2',
      '修理 12',
      '第二幕解锁岸防炮',
    ])
      expect(html).toContain(text)
  })
  it('三级工事不再显示升级按钮，失守提供本波重试', () => {
    expect(
      render({
        selected: { padId: 'p2', label: '码头', status: 'ok', hp: 270, maxHp: 270, level: 3 },
      }),
    ).not.toContain('升级 Lv.')
    expect(render({ phase: 'over' })).toContain('重试这次进攻')
  })
})
