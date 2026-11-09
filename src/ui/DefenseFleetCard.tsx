import { useState } from 'react'

import type { DefenseCommand, DefenseView } from '../themes/cliffFortress/defense/defenseController'
import { fleetLine, logisticsSummary } from './defenseHudText'

/**
 * 左侧面板里的「母船动向」卡（版式同珊瑚群岛的火箭发射条）：一行状态 + 一枚阶段按钮
 * （整备期「启航」、巡航期「迎战」，来袭中没有按钮）；幕、时代、本幕机制、甲板预览、后勤、
 * 引导收在「详情」里，默认折叠，免得占画面。只在有海防且对局进行中时出现。
 */
export function FleetStatusCard({
  view,
  onCommand,
}: {
  view: DefenseView | null
  onCommand?: (command: DefenseCommand) => void
}) {
  const [open, setOpen] = useState(false)
  if (!view || view.phase !== 'play') return null
  const line = fleetLine(view)
  const logistics = logisticsSummary(view.logistics)
  return (
    <div
      className={line.urgent ? 'fleet-card defense-scope is-urgent' : 'fleet-card defense-scope'}
    >
      <div
        className="fleet-card-row"
        role="status"
        aria-live="polite"
        aria-label={`母船动向：${line.text}`}
      >
        <span className="fleet-card-icon" aria-hidden="true">
          🏴‍☠️
        </span>
        <span className="fleet-card-text">
          <b>{view.actName}</b> · {line.text}
        </span>
      </div>
      {view.prep && view.canStart && (
        <button
          type="button"
          className="defense-go defense-start"
          onClick={() => onCommand?.({ type: 'startAct' })}
        >
          ⚓ {view.startLabel}
        </button>
      )}
      {!view.prep && view.canHurry && (
        <button type="button" className="defense-go" onClick={() => onCommand?.({ type: 'hurry' })}>
          ⚔ 迎战
          {view.hurryBonus > 0 && <span className="defense-go-bonus">+{view.hurryBonus} 🪙</span>}
        </button>
      )}
      {view.tutorial && (
        <div className="defense-tutorial">
          <span>{view.tutorial}</span>
          <button type="button" onClick={() => onCommand?.({ type: 'dismissTutorial' })}>
            跳过引导
          </button>
        </div>
      )}
      <button
        type="button"
        className="fleet-card-more"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? '收起详情 ▴' : '战况详情 ▾'}
      </button>
      {open && (
        <div className="fleet-card-detail">
          <p className="defense-era">
            <b>{view.era}</b> ·{' '}
            {view.climax ? '幕末高潮' : `第 ${view.assault}/${view.assaults} 次进攻`} ·{' '}
            {view.nextUnlock}
          </p>
          <p className="defense-status">{view.status}</p>
          <p className="defense-preview">
            母船甲板 <b>{view.mothershipStock}</b> 艘
            {view.escorts > 0 && <> · 护卫舰 {view.escorts}</>} · 会出：
            {view.enemyNames.join('、')}
          </p>
          {logistics && (
            <p className="defense-logistics" aria-label={`后勤：${logistics}`}>
              🚚 {logistics}
            </p>
          )}
          <p className="defense-preview">登陆口：{view.gateNames.join('、')}</p>
        </div>
      )}
    </div>
  )
}
