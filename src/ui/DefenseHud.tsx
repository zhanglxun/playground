import { useState } from 'react'

import { useGameStore } from '../store/gameStore'
import { coreSummary } from './defenseHudText'
import type { DefenseCommand, DefenseView } from '../themes/cliffFortress/defense/defenseController'

interface DefenseHudProps {
  onCommand: (command: DefenseCommand) => void
}

/**
 * 海防塔防的常驻显示（崖岛要塞）——只做显示，不放控制：
 * - 底部居中一条窄的总部耐久条；
 * - 顶部居中一行短提示（操作反馈 / 已选工事，等着点炮位）；
 * - 失守 / 胜利时居中的弹窗。
 * 幕与母船动向、启航/迎战在左侧 `FleetStatusCard`；建造与选中工事的升级/维修/拆除在右侧抽屉
 * `DefenseBuildMenu`；测试台是独立入口 `DefenseTestBench`。
 */
export function DefenseHud({ onCommand }: DefenseHudProps) {
  const view = useGameStore((state) => state.defense)
  if (!view) return null
  return <DefenseHudView view={view} onCommand={onCommand} />
}

const clampPercent = (value: number, max: number) =>
  max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0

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
  const playing = view.phase === 'play'
  const summary = coreSummary(view)
  const toast = view.message ? (
    <p className="defense-note">{view.message}</p>
  ) : view.armed ? (
    <p>
      已选 <b>{view.armedName}</b> · 点一个发亮的位建造 · {view.armedCost} 🪙
      <button
        type="button"
        className="defense-ghost"
        onClick={() => onCommand({ type: 'arm', chain: null })}
      >
        取消
      </button>
    </p>
  ) : null
  return (
    <>
      {playing && (
        <div
          className={
            coreLow ? 'defense-corebar defense-scope low' : 'defense-corebar defense-scope'
          }
          role="img"
          aria-label={`总部耐久 ${view.coreHp} / ${view.coreMax}。${summary.join('，')}`}
        >
          <div className="defense-corebar-main" aria-hidden="true">
            <span>🏰 {coreLow ? '总部告急' : '总部'}</span>
            <span className="defense-corebar-track">
              <span className="defense-corebar-fill" style={{ width: `${corePercent}%` }} />
            </span>
            <span>
              {view.coreHp}/{view.coreMax}
            </span>
          </div>
          {view.mothershipHull && (
            <div
              className="defense-corebar-main ship"
              aria-label={`海盗母船船体 ${view.mothershipHull.hull}%`}
            >
              <span>🏴 {view.mothershipHull.decisive ? '决战 · 母船' : '母船'}</span>
              <span className="defense-corebar-track">
                <span
                  className="defense-corebar-fill"
                  style={{ width: `${view.mothershipHull.hull}%` }}
                />
              </span>
              <span>
                {view.mothershipHull.hull}%
                {view.mothershipHull.sails < 100 ? ` · 帆 ${view.mothershipHull.sails}%` : ''}
              </span>
            </div>
          )}
          <div className="defense-corebar-chips" aria-hidden="true">
            {summary.map((text) => (
              <span key={text}>{text}</span>
            ))}
          </div>
        </div>
      )}
      {playing && toast && (
        <div className="defense-toast defense-scope" role="status" aria-live="polite">
          {toast}
        </div>
      )}
      {view.phase === 'over' && (
        <div className="defense-over" role="alertdialog" aria-label="总部失守">
          <strong>总部失守了</strong>
          <p>
            最远守到：<b>{view.bestLabel}</b>
            。看母船往哪开，守住登陆兵去总部的必经之路（海滩、折桥、要塞门口）。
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

/**
 * 右侧抽屉（同游乐场的建造抽屉）：没选工事时是建造清单；点选已有工事（或废墟）时自动切成
 * 「工事详情」——升级路线、下一级数值、升级/维修/拆除；点空地回到清单。
 */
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
  const [tab, setTab] = useState<string>('fire')
  const category = view.categories.find((c) => c.id === tab) ?? view.categories[0]
  const sel = view.selected && view.selected.status !== 'empty' ? view.selected : null
  const shown = open || sel !== null
  return (
    <section className={shown ? 'build-drawer open' : 'build-drawer'} aria-label="建造菜单">
      <div className="build-drawer-inner defense-scope" inert={!shown}>
        {sel ? (
          <DefenseDetail view={view} sel={sel} onCommand={onCommand} />
        ) : (
          <>
            <div className="build-drawer-header">
              <div>
                <span className="panel-label">海防工事</span>
                <strong>{view.armed ? '点亮着的位建造' : '选择要建的工事'}</strong>
              </div>
              <button
                className="icon-button"
                type="button"
                aria-label="收起建造菜单"
                onClick={onClose}
              >
                ×
              </button>
            </div>
            <div className="menu-category-tabs" role="tablist" aria-label="工事分类">
              {view.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={category?.id === cat.id}
                  className={
                    category?.id === cat.id ? 'menu-category-tab active' : 'menu-category-tab'
                  }
                  onClick={() => setTab(cat.id)}
                >
                  <span aria-hidden="true">{cat.icon}</span>
                  {cat.label}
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
                        {item.locked
                          ? `🔒 ${item.unlockLabel}`
                          : `🪙 ${item.cost}${item.range > 0 ? ` · 射程 ${item.range}` : ''} · 建在${item.sites}`}
                      </small>
                      {!item.locked && item.combat && (
                        <small className="defense-combat">{item.combat}</small>
                      )}
                      {!item.locked && <small>{item.blurb}</small>}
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
          </>
        )}
      </div>
    </section>
  )
}

/** 选中工事 / 废墟的详情：路线进度、耐久、下一级数值与升级/维修/拆除/重建。 */
function DefenseDetail({
  view,
  sel,
  onCommand,
}: {
  view: DefenseView
  sel: NonNullable<DefenseView['selected']>
  onCommand: DefenseHudProps['onCommand']
}) {
  const over = view.phase === 'over'
  const route = view.categories
    .flatMap((c) => c.items)
    .find((item) => item.chainName === sel.chainName)
    ?.path.split(' → ')
  const subtitle =
    sel.status === 'ok' ? `${sel.kindName} · ${sel.chainName} ${sel.tier}/${sel.tiers}` : '被打垮了'
  return (
    <div className={`defense-detail ${sel.status}`}>
      <div className="build-drawer-header">
        <div>
          <span className="panel-label">{sel.label}</span>
          <strong>{subtitle}</strong>
        </div>
        {!over && (
          <button
            className="icon-button"
            type="button"
            aria-label="关闭"
            onClick={() => onCommand({ type: 'deselect' })}
          >
            ×
          </button>
        )}
      </div>
      {sel.status === 'ok' && <p className="defense-pad-hint">{sel.blurb}</p>}
      {sel.status === 'ok' && (sel.combat || sel.material) && (
        <p className="defense-pad-hint defense-combat">
          {[sel.combat, sel.material].filter(Boolean).join(' ｜ ')}
        </p>
      )}
      {sel.status === 'ok' && route && (
        <ol className="defense-route" aria-label="升级路线">
          {route.map((name, index) => (
            <li
              key={name}
              className={index + 1 < sel.tier ? 'done' : index + 1 === sel.tier ? 'current' : ''}
            >
              {name}
            </li>
          ))}
        </ol>
      )}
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
      {sel.status === 'ok' && sel.upgrade && (
        <p className="defense-next">
          下一级 <b>{sel.upgrade.name}</b>
          {sel.upgrade.gain && <small>{sel.upgrade.gain}</small>}
        </p>
      )}
      {!over && sel.status === 'ok' && (
        <div className="defense-pad-actions">
          {sel.upgrade && (
            <button
              type="button"
              className="defense-primary"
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
