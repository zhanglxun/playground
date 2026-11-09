import { useState } from 'react'

import { useGameStore } from '../store/gameStore'
import { logisticsSummary } from './defenseHudText'
import type { DefenseCommand, DefenseView } from '../themes/cliffFortress/defense/defenseController'

interface DefenseHudProps {
  onCommand: (command: DefenseCommand) => void
}

/**
 * 海防塔防的底部战况卡（崖岛要塞），版式照钓鱼面板：底部居中的窄玻璃卡片，纵向分区——
 * 标题行（波次 + 阶段 + 金币）、防线耐久条、情境区（提示 / 已选工事 / 选中炮位 / 操作反馈）、
 * 备战期的整宽「提前出击」主按钮。只在主题带塔防玩法时出现（`defense` 视图非空）。
 */
export function DefenseHud({ onCommand }: DefenseHudProps) {
  const view = useGameStore((state) => state.defense)
  if (!view) return null
  return <DefenseHudView view={view} onCommand={onCommand} />
}

const clampPercent = (value: number, max: number) =>
  max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0

/** 测试台：开发版，或网址带 `?defenseTest=1`（给试玩验收用）。 */
const TEST_MODE =
  import.meta.env.DEV ||
  (typeof location !== 'undefined' && new URLSearchParams(location.search).has('defenseTest'))

const COMMANDER_TAGS = {
  prep: { label: '整备中', tone: 'prep' },
  cruise: { label: '母船巡航', tone: 'prep' },
  muster: { label: '集结中', tone: 'warn' },
  assault: { label: '来袭', tone: 'wave' },
  retreat: { label: '撤退补给', tone: 'prep' },
} as const

/** 导出给测试直接渲染。 */
export function DefenseHudView({
  view,
  onCommand,
}: {
  view: DefenseView
  onCommand: DefenseHudProps['onCommand']
}) {
  const corePercent = clampPercent(view.coreHp, view.coreMax)
  const coreLow = view.coreHp * 3 < view.coreMax
  const sel = view.selected
  const tag = COMMANDER_TAGS[view.commander]
  const playing = view.phase === 'play'
  const logistics = logisticsSummary(view.logistics)
  return (
    <>
      <section className="defense-hud" aria-label="海防战况">
        <header className="defense-heading">
          <div className="defense-title">
            <strong className="defense-wave">{view.actName}</strong>
            {playing && (
              <span className={`defense-phase ${tag.tone}`}>
                {view.commander === 'assault' ? `来袭 · 剩 ${view.enemiesLeft} 艘` : tag.label}
              </span>
            )}
            {view.phase === 'over' && <span className="defense-phase over">失守</span>}
            {view.phase === 'victory' && <span className="defense-phase prep">胜利</span>}
          </div>
        </header>

        <p className="defense-era">
          <b>{view.era}</b> ·{' '}
          {view.climax ? '幕末高潮' : `第 ${view.assault}/${view.assaults} 次进攻`} ·{' '}
          {view.nextUnlock}
        </p>
        <p className="defense-status" role="status" aria-live="polite">
          {view.status}
        </p>
        <p className="defense-preview">
          母船甲板 <b>{view.mothershipStock}</b> 艘
          {view.escorts > 0 && <> · 护卫舰 {view.escorts}</>} · 会出：{view.enemyNames.join('、')}
        </p>
        {logistics && (
          <p className="defense-logistics" aria-label={`后勤：${logistics}`}>
            🚚 {logistics}
          </p>
        )}
        {view.tutorial && (
          <div className="defense-tutorial">
            <span>{view.tutorial}</span>
            <button type="button" onClick={() => onCommand({ type: 'dismissTutorial' })}>
              跳过引导
            </button>
          </div>
        )}
        <div
          className={coreLow ? 'defense-meter low' : 'defense-meter'}
          role="img"
          aria-label={`防线耐久 ${view.coreHp} / ${view.coreMax}`}
        >
          <div className="defense-meter-label" aria-hidden="true">
            <span>🏰 防线耐久{coreLow && ' · 告急'}</span>
            <span>
              {view.coreHp}/{view.coreMax}
            </span>
          </div>
          <div className="defense-meter-track" aria-hidden="true">
            <span className="defense-meter-fill" style={{ width: `${corePercent}%` }} />
          </div>
        </div>

        <div className="defense-context" role="status" aria-live="polite">
          {view.message ? (
            <p className="defense-note">{view.message}</p>
          ) : sel ? (
            <SelectedPad view={view} onCommand={onCommand} />
          ) : view.armed ? (
            <div className="defense-armed">
              <p>
                已选 <b>{view.armedName}</b>
                <small>点一个发亮的位建造 · {view.armedCost} 🪙</small>
              </p>
              <button
                type="button"
                className="defense-ghost"
                onClick={() => onCommand({ type: 'arm', chain: null })}
              >
                取消
              </button>
            </div>
          ) : (
            <p className="defense-tip">
              右下角「🔨 建造」选工事，再点炮位落地。母船会攻打火力最弱的登陆口：
              {view.gateNames.join('、')}。
            </p>
          )}
        </div>

        {view.prep && view.canStart && (
          <button
            type="button"
            className="defense-go defense-start"
            onClick={() => onCommand({ type: 'startAct' })}
          >
            {view.startLabel}
          </button>
        )}
        {!view.prep && view.canHurry && (
          <button type="button" className="defense-go" onClick={() => onCommand({ type: 'hurry' })}>
            ⚔ 迎战
            {view.hurryBonus > 0 && <span className="defense-go-bonus">+{view.hurryBonus} 🪙</span>}
          </button>
        )}
        {TEST_MODE && <DefenseTestBench view={view} onCommand={onCommand} />}
      </section>
      {view.phase === 'over' && (
        <div className="defense-over" role="alertdialog" aria-label="防线失守">
          <strong>防线失守了</strong>
          <p>
            最远守到：<b>{view.bestLabel}</b>。看母船往哪开，提前在那个登陆口布防。
          </p>
          <button
            type="button"
            className="defense-primary"
            onClick={() => onCommand({ type: 'retry' })}
          >
            重试这次进攻
          </button>
          <button
            type="button"
            className="defense-ghost"
            onClick={() => onCommand({ type: 'restart' })}
          >
            重新开始
          </button>
        </div>
      )}
      {view.phase === 'victory' && (
        <div className="defense-over" role="alertdialog" aria-label="守住了">
          <strong>崖岛守住了！</strong>
          <p>海盗母船败退，三幕全部守住。</p>
          <button
            type="button"
            className="defense-primary"
            onClick={() => onCommand({ type: 'restart' })}
          >
            再来一局
          </button>
        </div>
      )}
    </>
  )
}

function SelectedPad({
  view,
  onCommand,
}: {
  view: DefenseView
  onCommand: DefenseHudProps['onCommand']
}) {
  const sel = view.selected!
  const over = view.phase === 'over'
  const subtitle =
    sel.status === 'empty'
      ? `空${sel.site}`
      : sel.status === 'ok'
        ? `${sel.kindName} · ${sel.chainName} ${sel.tier}/${sel.tiers}`
        : '被打垮了'
  return (
    <div className={`defense-pad ${sel.status}`}>
      <div className="defense-pad-head">
        <div>
          <strong>{sel.label}</strong>
          <small>{subtitle}</small>
        </div>
        {!over && (
          <button
            type="button"
            className="defense-close"
            aria-label="关闭"
            onClick={() => onCommand({ type: 'deselect' })}
          >
            ✕
          </button>
        )}
      </div>
      {sel.status === 'empty' && !over && (
        <p className="defense-pad-hint">请在右下角「🔨 建造」里选工事</p>
      )}
      {sel.status === 'ok' && <p className="defense-pad-hint">{sel.blurb}</p>}
      {sel.status === 'ok' && (
        <div className="defense-pad-hp" role="img" aria-label={`耐久 ${sel.hp}/${sel.maxHp}`}>
          <span className="defense-pad-track" aria-hidden="true">
            <i style={{ width: `${clampPercent(sel.hp, sel.maxHp)}%` }} />
          </span>
          <span aria-hidden="true">
            耐久 {sel.hp}/{sel.maxHp}
          </span>
        </div>
      )}
      {!over && sel.status === 'ok' && (
        <div className="defense-pad-actions">
          {sel.upgrade && (
            <button
              type="button"
              disabled={sel.upgrade.locked || view.coins < sel.upgrade.cost}
              onClick={() => onCommand({ type: 'upgrade' })}
            >
              升级 {sel.upgrade.name} ·{' '}
              {sel.upgrade.locked ? sel.upgrade.reason : `${sel.upgrade.cost} 🪙`}
            </button>
          )}
          {view.repairCost > 0 && (
            <button
              type="button"
              disabled={view.coins < view.repairCost}
              onClick={() => onCommand({ type: 'repair' })}
            >
              修理 {view.repairCost} 🪙
            </button>
          )}
          <button type="button" onClick={() => onCommand({ type: 'sell' })}>
            拆除 +{view.sellRefund} 🪙
          </button>
        </div>
      )}
      {!over && sel.status === 'ruin' && (
        <div className="defense-pad-actions">
          <button
            type="button"
            className="defense-primary"
            disabled={view.coins < view.rebuildCost}
            onClick={() => onCommand({ type: 'rebuild' })}
          >
            重建 {view.rebuildCost} 🪙
          </button>
          <button type="button" onClick={() => onCommand({ type: 'sell' })}>
            清理
          </button>
        </div>
      )}
    </div>
  )
}

/** 右侧建造栏里的塔防工事清单：选中后点炮位落地（沿用常规建造抽屉的版式）。 */
export function DefenseBuildMenu({
  open,
  onClose,
  onCommand,
}: {
  open: boolean
  onClose: () => void
  onCommand: DefenseHudProps['onCommand']
}) {
  const view = useGameStore((state) => state.defense)
  if (!view) return null
  return <DefenseBuildMenuView view={view} open={open} onClose={onClose} onCommand={onCommand} />
}

/** 导出给测试直接渲染。 */
export function DefenseBuildMenuView({
  view,
  open,
  onClose,
  onCommand,
}: {
  view: DefenseView
  open: boolean
  onClose: () => void
  onCommand: DefenseHudProps['onCommand']
}) {
  const [tab, setTab] = useState<string>('towers')
  const category = view.categories.find((c) => c.id === tab) ?? view.categories[0]
  return (
    <section className={open ? 'build-drawer open' : 'build-drawer'} aria-label="建造菜单">
      <div className="build-drawer-inner" inert={!open}>
        <div className="build-drawer-header">
          <div>
            <span className="panel-label">海防工事</span>
            <strong>{view.armed ? '点亮着的位建造' : '选择要建的工事'}</strong>
          </div>
          <button className="icon-button" type="button" aria-label="收起建造菜单" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="defense-tabs" role="tablist" aria-label="工事分类">
          {view.categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category?.id === cat.id}
              className={category?.id === cat.id ? 'defense-tab active' : 'defense-tab'}
              onClick={() => setTab(cat.id)}
            >
              <span aria-hidden="true">{cat.icon}</span> {cat.label}
            </button>
          ))}
        </div>
        <div className="facility-cards">
          {category?.items.map((item) => {
            const selected = view.armed === item.chain
            return (
              <button
                key={item.chain}
                type="button"
                className={selected ? 'facility-card selected' : 'facility-card'}
                aria-pressed={selected}
                disabled={item.locked || (view.coins < item.cost && !selected)}
                onClick={() => {
                  onCommand({ type: 'arm', chain: selected ? null : item.chain })
                  onClose()
                }}
              >
                <span className="facility-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span>
                  <strong>
                    {item.chainName} · {item.name}
                  </strong>
                  <small>
                    🪙 {item.cost}
                    {item.range > 0 && ` · 射程 ${item.range}`} · 建在{item.sites}
                  </small>
                  <small>
                    {item.locked
                      ? `${['', '第一幕', '第二幕', '第三幕'][item.unlockAct]}解锁`
                      : item.blurb}
                  </small>
                  <small>升级路线：{item.path}</small>
                </span>
              </button>
            )
          })}
        </div>
        {view.armed && (
          <div className="build-actions">
            <button
              className="cancel-button"
              type="button"
              onClick={() => onCommand({ type: 'arm', chain: null })}
            >
              取消
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

/**
 * 测试台：直接跳到某一幕、某一幕的总攻，跳过等待，补金币，防线无敌，海防倍速。
 * 只改海防模拟，不碰全局存档版本（跳幕后的进度照常写进海防自己的存档）。
 */
function DefenseTestBench({
  view,
  onCommand,
}: {
  view: DefenseView
  onCommand: DefenseHudProps['onCommand']
}) {
  const test = (action: Extract<DefenseCommand, { type: 'test' }>['action']) =>
    onCommand({ type: 'test', action })
  return (
    <details className="defense-test">
      <summary>🧪 测试台</summary>
      <p className="defense-test-note">{view.mechanism}</p>
      <div className="defense-test-row">
        {([1, 2, 3] as const).map((act) => (
          <button key={act} type="button" onClick={() => test({ kind: 'jump', act })}>
            第{'一二三'[act - 1]}幕
          </button>
        ))}
        <button type="button" onClick={() => test({ kind: 'jump', act: view.act, climax: true })}>
          本幕总攻
        </button>
      </div>
      <div className="defense-test-row">
        <button type="button" onClick={() => test({ kind: 'assaultNow' })}>
          立即出击
        </button>
        <button type="button" onClick={() => test({ kind: 'coins', amount: 500 })}>
          +500 🪙
        </button>
        <button
          type="button"
          aria-pressed={view.test.invincible}
          onClick={() => test({ kind: 'invincible' })}
        >
          {view.test.invincible ? '无敌 ✓' : '无敌'}
        </button>
      </div>
      <div className="defense-test-row">
        {[1, 3, 6, 10].map((speed) => (
          <button
            key={speed}
            type="button"
            aria-pressed={view.test.speed === speed}
            onClick={() => test({ kind: 'speed', speed })}
          >
            {speed}×
          </button>
        ))}
      </div>
    </details>
  )
}
