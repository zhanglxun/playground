import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DefenseView } from '../themes/cliffFortress/defense/defenseController'
import { DefenseBuildMenuView, DefenseHudView } from './DefenseHud'
import { FleetStatusCard } from './DefenseFleetCard'
import { DefenseTestEntryView } from './DefenseTestBench'
import { fleetLine, logisticsSummary } from './defenseHudText'

const noop = () => undefined
const base: DefenseView = {
  phase: 'play',
  act: 1,
  actName: '第一幕 · 古代',
  era: '古代',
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
  test: { speed: 1, invincible: false, reports: 0, runs: 0, upload: null },
  status: '母船巡航中，主攻东岸浅滩 · 12 秒后集结',
  mothershipStock: 9,
  mothershipStockMax: 12,
  mothershipHull: null,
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
      id: 'fire',
      label: '岸防火力',
      icon: '⚔️',
      items: [
        {
          chain: 'artillery',
          name: '投石机',
          chainName: '炮击链',
          icon: '🪨',
          blurb: '抛射巨石，范围溅射',
          combat: '💣 爆破 · 克 🛡 木盾 · 弱 ⚙️ 铁甲',
          unlockLabel: '第一幕（古代）解锁',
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
      label: '工事障碍',
      icon: '🧱',
      items: [
        {
          chain: 'works',
          name: '木栅',
          chainName: '工事链',
          icon: '🧱',
          blurb: '拖慢近岸敌船',
          combat: '',
          unlockLabel: '第一幕（古代）解锁',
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
  combat: '💣 爆破 · 克 🛡 木盾 · 弱 ⚙️ 铁甲',
  material: '🧱 石构 · 怕 💣 爆破',
  tier: 3,
  tiers: 4,
  upgrade: {
    name: '火箭炮阵地',
    cost: 230,
    locked: true,
    reason: '第三幕解锁',
    gain: '射程 30→36 · 伤害 20→34',
  },
  ...patch,
})
const render = (patch: Partial<DefenseView>) =>
  renderToStaticMarkup(<DefenseHudView view={{ ...base, ...patch }} onCommand={noop} />)
const drawer = (patch: Partial<DefenseView>) =>
  renderToStaticMarkup(
    <DefenseBuildMenuView
      view={{ ...base, ...patch }}
      open={false}
      onClose={noop}
      onCommand={noop}
    />,
  )
const card = (patch: Partial<DefenseView>) =>
  renderToStaticMarkup(<FleetStatusCard view={{ ...base, ...patch }} onCommand={noop} />)

describe('底部防线条与顶部提示（只显示，不含操作）', () => {
  it('只有耐久条：没有迎战/启航/升级/测试台', () => {
    const html = render({})
    expect(html).toContain('总部耐久 24 / 24')
    for (const text of ['迎战', '启航', '升级', '拆除', '测试台', 'defense-hud'])
      expect(html).not.toContain(text)
    expect(html).not.toContain('defense-corebar defense-scope low')
  })
  it('防线低于三分之一变红并写告急；来袭期照常显示', () => {
    const html = render({ commander: 'assault', canHurry: false, enemiesLeft: 4, coreHp: 7 })
    expect(html).toContain('defense-corebar defense-scope low')
    expect(html).toContain('告急')
  })
  it('已选工事：顶部提示点炮位并可取消；操作反馈优先', () => {
    const html = render({ armed: 'artillery', armedName: '投石机', armedCost: 90 })
    expect(html).toContain('已选 <b>投石机</b>')
    expect(html).toContain('点一个发亮的位建造')
    expect(html).toContain('取消')
    const msg = render({ message: '金币不够', armed: 'artillery', armedName: '投石机' })
    expect(msg).toContain('金币不够')
    expect(msg).not.toContain('点一个发亮的位建造')
  })
  it('没有提示时不渲染提示条', () => {
    expect(render({})).not.toContain('defense-toast')
  })
  it('失守：弹出重开卡；胜利：弹出再来一局', () => {
    const html = render({ phase: 'over', coreHp: 0, canHurry: false })
    expect(html).toContain('role="alertdialog"')
    expect(html).toContain('总部失守了')
    expect(html).toContain('重新开始')
    expect(html).toContain('重试这次进攻')
    expect(html).toContain('第一幕 · 第 2 次进攻')
    expect(html).not.toContain('defense-corebar')
    expect(render({ phase: 'victory', canHurry: false })).toContain('崖岛守住了')
  })
})

describe('右抽屉：建造清单 ↔ 工事详情', () => {
  it('没选工事：关着时不显示，是建造清单', () => {
    const html = drawer({})
    expect(html).not.toContain('build-drawer open')
    expect(html).toContain('选择要建的工事')
    expect(html).not.toContain('defense-detail')
  })
  it('选中空位：仍是清单，不自动展开', () => {
    const html = drawer({
      selected: { ...padOf('ok'), status: 'empty', kindName: '', chainName: '', upgrade: null },
    })
    expect(html).not.toContain('build-drawer open')
    expect(html).not.toContain('defense-detail')
  })
  it('选中已建工事：抽屉自动展开成详情——路线进度、耐久、下一级数值、升级与拆除', () => {
    const html = drawer({
      commander: 'assault',
      repairCost: 12,
      selected: padOf('ok', { label: '角楼 6 号', hp: 90, maxHp: 120 }),
    })
    expect(html).toContain('build-drawer open')
    expect(html).toContain('角楼 6 号')
    expect(html).toContain('岸防炮 · 炮击链 3/4')
    expect(html).toContain('投石机')
    expect(html).toContain('<li class="current">岸防炮</li>')
    expect(html).toContain('耐久 90/120')
    expect(html).toContain('射程 30→36 · 伤害 20→34')
    expect(html).toContain('升级 火箭炮阵地 · 第三幕解锁')
    expect(html).toContain('💣 爆破 · 克 🛡 木盾 · 弱 ⚙️ 铁甲 ｜ 🧱 石构 · 怕 💣 爆破')
    expect(html).toContain('修理 12')
    expect(html).toContain('拆除 +63 🪙')
    expect(html).toContain('aria-label="关闭"')
  })
  it('链顶不再有升级；失守时没有操作与关闭', () => {
    expect(drawer({ selected: padOf('ok', { upgrade: null }) })).not.toContain('升级 ')
    const over = drawer({ phase: 'over', selected: padOf('ok') })
    expect(over).not.toContain('拆除')
    expect(over).not.toContain('aria-label="关闭"')
  })
  it('被打垮的炮位：重建与清理', () => {
    const html = drawer({
      selected: padOf('ruin', { padId: 'p2', label: '码头 2 号', hp: 0, maxHp: 120 }),
    })
    expect(html).toContain('被打垮了')
    expect(html).toContain('重建 40 🪙')
    expect(html).toContain('清理')
  })
})

describe('左侧母船动向卡：启航 / 迎战按钮与折叠详情', () => {
  it('巡航期：带奖励的迎战，奖励用模拟给的精确值', () => {
    const html = card({ hurryBonus: 5 })
    expect(html).toContain('⚔ 迎战')
    expect(html).toContain('+5 🪙')
    expect(html).not.toContain('启航')
  })
  it('来袭 / 集结期没有按钮', () => {
    expect(card({ commander: 'assault', canHurry: false })).not.toContain('迎战')
    expect(card({ commander: 'muster', canHurry: false })).not.toContain('defense-go')
  })
  it('整备期：启航按钮带文案，不显示迎战', () => {
    const html = card({
      prep: true,
      canStart: true,
      canHurry: false,
      commander: 'prep',
      startLabel: '启航 · 开始第二幕',
    })
    expect(html).toContain('defense-go defense-start')
    expect(html).toContain('启航 · 开始第二幕')
    expect(html).not.toContain('迎战')
    expect(card({})).not.toContain('defense-start')
  })
  it('引导显示在卡上，详情默认折叠', () => {
    const html = card({ tutorial: '① 先建箭塔' })
    expect(html).toContain('① 先建箭塔')
    expect(html).toContain('跳过引导')
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('古代海防')
    expect(html).toContain('第一幕 · 古代')
  })
})

describe('后勤概况行', () => {
  const empty = base.logistics
  it('没有后勤建筑时不显示', () => {
    expect(logisticsSummary(empty)).toBeNull()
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

describe('防线条信息与胶囊栈布局', () => {
  it('防线条带进攻进度与来袭数', () => {
    const html = render({ commander: 'assault', canHurry: false, enemiesLeft: 4 })
    expect(html).toContain('第一幕 · 古代 · 第 2/4 次进攻')
    expect(html).toContain('来袭剩 4 艘')
  })
  it('母船动向复用左下角胶囊栈，建造栏分类复用游乐场样式', () => {
    expect(card({})).toContain('boat-hud defense-fleet')
    const drawer = renderToStaticMarkup(
      <DefenseBuildMenuView view={base} open onClose={noop} onCommand={noop} />,
    )
    expect(drawer).toContain('menu-category-tabs')
    expect(drawer).not.toContain('defense-tab')
  })
})

describe('建造栏后勤分类', () => {
  it('显示后勤分类与位类型文案', () => {
    const logistics: DefenseView['categories'][number] = {
      id: 'logistics',
      label: '后勤工程',
      icon: '📦',
      items: [
        {
          chain: 'supply',
          name: '补给棚',
          chainName: '补给站',
          icon: '📦',
          blurb: '被动产出金币',
          combat: '',
          unlockLabel: '第一幕（古代）解锁',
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
    expect(html).toContain('后勤工程')
    expect(html).toContain('岸防火力')
    // 开火的链在卡片上写明伤害类型和克谁；不开火的不写。
    expect(html).toContain('💣 爆破 · 克 🛡 木盾 · 弱 ⚙️ 铁甲')
    expect(html.match(/defense-combat/g)).toHaveLength(1)
  })
})

describe('测试台独立入口', () => {
  it('默认只有一枚入口按钮，点开才出面板；与战况显示分开', () => {
    const closed = renderToStaticMarkup(<DefenseTestEntryView view={base} onCommand={noop} />)
    expect(closed).toContain('🧪 测试台')
    expect(closed).not.toContain('本幕总攻')
    const open = renderToStaticMarkup(
      <DefenseTestEntryView view={base} onCommand={noop} initiallyOpen />,
    )
    for (const text of ['本幕总攻', '立即出击', '+500', '无敌']) expect(open).toContain(text)
    expect(render({})).not.toContain('测试台')
  })
})
