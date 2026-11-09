import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DefenseView } from '../themes/cliffFortress/defense/defenseController'
import { DefenseBuildMenuView, DefenseHudView } from './DefenseHud'
import { DefenseWallet, FleetStatusCard } from './DefenseWallet'
import { fleetLine, formatWalletDelta, logisticsSummary, mergeWalletDelta } from './defenseHudText'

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
  tactic: null,
  escorts: 1,
  mechanism: '第一幕：4 次常规进攻 + 幕末总攻，打退总攻进入第二幕 · 这次 1 路',
  test: { speed: 1, invincible: false },
  status: '母船巡航中，主攻东岸浅滩 · 12 秒后集结',
  mothershipStock: 9,
  mothershipStockMax: 12,
  hurryBonus: 6,
  canHurry: true,
  nextUnlock: '第二幕解锁岸防炮',
  prep: false,
  canStart: false,
  startLabel: '启航 · 开始第一幕',
  fleet: { phaseName: '巡航', gate: '东岸浅滩', distance: 40, seconds: 12 },
  logistics: {
    depots: 0,
    passivePerSec: 0,
    cars: 0,
    boats: 0,
    packs: 0,
    crates: 0,
    wrecks: 0,
    income: {},
  },
  tutorial: null,
  repairCost: 0,
  coins: 240,
  coreHp: 24,
  coreMax: 24,
  bestLabel: '第一幕 · 第 2 次进攻',
  enemiesLeft: 0,
  categories: [
    {
      id: 'towers',
      label: '防御塔',
      icon: '🏹',
      items: [
        {
          chain: 'artillery',
          name: '投石机',
          chainName: '炮击链',
          icon: '🪨',
          blurb: '抛射巨石，范围溅射',
          cost: 90,
          range: 24,
          unlockAct: 1,
          locked: false,
          sites: '塔位 / 高地位',
          path: '投石机 → 青铜炮台 → 岸防炮 → 火箭炮阵地',
        },
      ],
    },
    {
      id: 'works',
      label: '工事',
      icon: '🧱',
      items: [
        {
          chain: 'works',
          name: '木栅',
          chainName: '工事链',
          icon: '🧱',
          blurb: '拖慢近岸敌船',
          cost: 40,
          range: 0,
          unlockAct: 1,
          locked: false,
          sites: '拦截位',
          path: '木栅 → 石墙 → 碉堡 → 混凝土堡垒',
        },
      ],
    },
  ],
  armed: null,
  armedName: '',
  armedCost: 0,
  rebuildCost: 40,
  sellRefund: 63,
  gateNames: ['海湾沙滩', '东岸浅滩'],
  enemyNames: ['弓手划艇'],
  selected: null,
  message: null,
}
const padOf = (
  status: 'ok' | 'ruin',
  patch: Partial<NonNullable<DefenseView['selected']>> = {},
): NonNullable<DefenseView['selected']> => ({
  padId: 'p6',
  label: '塔位',
  site: '塔位',
  status,
  hp: 100,
  maxHp: 120,
  kindName: '岸防炮',
  chainName: '炮击链',
  blurb: '抛射炮弹，会预判航向，范围溅射',
  tier: 3,
  tiers: 4,
  upgrade: { name: '火箭炮阵地', cost: 230, locked: true, reason: '第三幕解锁' },
  ...patch,
})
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
    expect(html).not.toContain('defense-coins')
    expect(html).not.toContain('aria-label="金币')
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
      selected: padOf('ok', { label: '角楼 6 号', hp: 90, maxHp: 120 }),
    })
    expect(html).toContain('角楼 6 号')
    expect(html).toContain('岸防炮 · 炮击链 3/4')
    expect(html).toContain('升级 火箭炮阵地 · 第三幕解锁')
    expect(html).toContain('耐久 90/120')
    expect(html).toContain('拆除 +63 🪙')
    expect(html).toContain('aria-label="关闭"')
  })

  it('被打垮的炮位：重建与清理', () => {
    const html = render({
      selected: padOf('ruin', { padId: 'p2', label: '码头 2 号', hp: 0, maxHp: 120 }),
    })
    expect(html).toContain('被打垮了')
    expect(html).toContain('重建 40 🪙')
    expect(html).toContain('清理')
  })

  it('已选工事：提示点炮位并可取消', () => {
    const html = render({ armed: 'artillery', armedName: '投石机', armedCost: 90 })
    expect(html).toContain('已选 <b>投石机</b>')
    expect(html).toContain('点一个发亮的位建造')
    expect(html).toContain('取消')
  })

  it('操作反馈优先显示', () => {
    const html = render({ message: '金币不够', armed: 'artillery', armedName: '投石机' })
    expect(html).toContain('金币不够')
    expect(html).not.toContain('点一个发亮的位建造')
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
      selected: padOf('ok', { padId: 'p2', label: '码头', hp: 90, maxHp: 120 }),
    })
    for (const text of [
      '古代海防',
      '会出：弓手划艇',
      '跳过引导',
      '升级 火箭炮阵地',
      '修理 12',
      '第二幕解锁岸防炮',
    ])
      expect(html).toContain(text)
  })
  it('三级工事不再显示升级按钮，失守提供本波重试', () => {
    expect(
      render({
        selected: padOf('ok', { padId: 'p2', label: '码头', hp: 270, maxHp: 270, upgrade: null }),
      }),
    ).not.toContain('升级 ')
    expect(render({ phase: 'over' })).toContain('重试这次进攻')
  })
})

describe('整备期启航', () => {
  const prep = {
    prep: true,
    canStart: true,
    canHurry: false,
    commander: 'prep' as const,
    startLabel: '启航 · 开始第二幕',
    status: '整备中，建好工事再启航',
  }
  it('显示整宽启航按钮与状态行，不显示迎战', () => {
    const html = render(prep)
    expect(html).toContain('defense-go defense-start')
    expect(html).toContain('启航 · 开始第二幕')
    expect(html).toContain('整备中，建好工事再启航')
    expect(html).not.toContain('迎战')
  })
  it('非整备期没有启航按钮', () => {
    expect(render({})).not.toContain('defense-start')
  })
})

describe('后勤概况行', () => {
  const empty = base.logistics
  it('没有后勤建筑时不显示', () => {
    expect(logisticsSummary(empty)).toBeNull()
    expect(render({})).not.toContain('defense-logistics')
  })
  it('有后勤时一行写清补给站、被动收入、车艇与场上物件', () => {
    const logistics = {
      ...empty,
      depots: 2,
      passivePerSec: 0.55,
      cars: 1,
      boats: 1,
      packs: 3,
      crates: 1,
      wrecks: 2,
    }
    expect(logisticsSummary(logistics)).toBe(
      '补给站 2 · +0.55/秒 · 车 1 艇 1 · 补给包 3 · 战利品箱 1 · 打捞点 2',
    )
    const html = render({ logistics })
    expect(html).toContain('defense-logistics')
    expect(html).toContain('补给站 2')
  })
})

describe('母船动向块', () => {
  const line = (patch: Partial<DefenseView>) => fleetLine({ ...base, ...patch }).text
  it('各阶段文案', () => {
    expect(line({ prep: true, commander: 'prep' })).toBe('待命 · 点启航开始')
    expect(line({})).toBe('母船 → 东岸浅滩 · 距离 40 · 12 秒后集结')
    expect(line({ commander: 'muster' })).toBe('⚠ 集结中 · 东岸浅滩')
    expect(line({ commander: 'assault', enemiesLeft: 5 })).toBe('来袭 · 剩 5 艘')
    expect(line({ commander: 'retreat' })).toBe('撤退补给')
  })
  it('带 aria-live 与无障碍文字；没有海防或已结束时不出现', () => {
    const html = renderToStaticMarkup(<FleetStatusCard view={base} />)
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('aria-label="母船动向：母船 → 东岸浅滩')
    expect(renderToStaticMarkup(<FleetStatusCard view={null} />)).toBe('')
    expect(renderToStaticMarkup(<FleetStatusCard view={{ ...base, phase: 'over' }} />)).toBe('')
  })
})

describe('钱包变动提示', () => {
  it('多次变动合并，正负号用 + 与 −', () => {
    expect(formatWalletDelta(12)).toBe('+12')
    expect(formatWalletDelta(-30)).toBe('−30')
    expect(mergeWalletDelta(mergeWalletDelta(0, 10), -4)).toBe(6)
  })
})

describe('建造栏后勤分类', () => {
  it('显示后勤分类与位类型文案', () => {
    const logistics: DefenseView['categories'][number] = {
      id: 'logistics',
      label: '后勤',
      icon: '📦',
      items: [
        {
          chain: 'supply',
          name: '补给棚',
          chainName: '补给站',
          icon: '📦',
          blurb: '被动产出金币',
          cost: 60,
          range: 0,
          unlockAct: 1,
          locked: false,
          sites: '补给站位',
          path: '补给棚 → 仓库 → 物流站',
        },
      ],
    }
    const view = { ...base, categories: [...base.categories, logistics] }
    const html = renderToStaticMarkup(
      <DefenseBuildMenuView view={view} open onClose={noop} onCommand={noop} />,
    )
    expect(html).toContain('后勤')
    expect(html).toContain('防御塔')
  })
})

describe('左上角主金额位', () => {
  it('有海防时显示海防钱包', () => {
    const html = renderToStaticMarkup(<DefenseWallet coins={321} />)
    expect(html).toContain('aria-label="海防金币 321"')
    expect(html).toContain('🪙 321')
  })
})
