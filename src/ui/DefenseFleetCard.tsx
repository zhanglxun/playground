import { useState } from 'react'

import type { DefenseCommand, DefenseView } from '../themes/cliffFortress/defense/defenseController'
import { fleetLine, logisticsSummary } from './defenseHudText'

/**
 * 左下角胶囊栈里的「母船动向」（同珊瑚群岛的火箭/寻宝条与「钓鱼图鉴」「操作说明」按钮，
 * 直接复用 `.boat-hud` 的版式）：一张状态条 + 一枚阶段按钮（整备期「启航」、巡航期「迎战」，
 * 来袭中没有按钮）+「战况详情」折叠按钮；时代、机制、甲板预览、后勤收在详情里。
 * 只在有海防且对局进行中时出现。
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
    <div className="boat-hud defense-fleet defense-scope" role="group" aria-label="母船动向">
      {open && (
        <div className="boat-hud-guide defense-fleet-detail">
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
      {view.tutorial && (
        <div className="boat-hud-hint defense-tutorial">
          <span>{view.tutorial}</span>
          <button type="button" onClick={() => onCommand?.({ type: 'dismissTutorial' })}>
            跳过引导
          </button>
        </div>
      )}
      <div
        className={`boat-hud-guide${line.urgent ? ' is-launching' : ''}`}
        role="status"
        aria-live="polite"
        aria-label={`母船动向：${line.text}`}
      >
        <span className="boat-hud-guide-arrow is-rocket" aria-hidden="true">
          🏴‍☠️
        </span>
        <span className="boat-hud-guide-text">
          <b>{view.actName}</b>
          <small className={line.urgent ? 'boat-hud-guide-launch' : undefined}>{line.text}</small>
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
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        📜 {open ? '收起战况' : '战况详情'}
      </button>
    </div>
  )
}
