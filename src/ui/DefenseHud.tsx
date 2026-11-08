import { useGameStore } from '../store/gameStore'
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
  const armedTower = view.towers.find((t) => t.id === view.armed)
  const bonus = view.earlyBonus
  return (
    <>
      <section className="defense-hud" aria-label="海防战况">
        <header className="defense-heading">
          <div className="defense-title">
            <strong className="defense-wave">
              第 <b>{view.wave}</b> 波
            </strong>
            {view.phase === 'prep' && (
              <span className="defense-phase prep">备战 {view.countdown} 秒</span>
            )}
            {view.phase === 'wave' && (
              <span className="defense-phase wave">来袭 · 剩 {view.enemiesLeft} 艘</span>
            )}
            {view.phase === 'over' && <span className="defense-phase over">失守</span>}
          </div>
          <span className="defense-coins" aria-label={`金币 ${view.coins}`}>
            <span aria-hidden="true">🪙</span> <b>{view.coins}</b>
          </span>
        </header>

        <p className="defense-era">
          <b>{view.era}</b> · {view.nextUnlock}
        </p>
        {view.phase === 'prep' && (
          <p className="defense-preview">
            来袭预告：{view.enemyNames.join('、')} · {view.laneNames.join('、')}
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
          ) : armedTower ? (
            <div className="defense-armed">
              <p>
                已选 <b>{armedTower.name}</b>
                <small>点一个发亮的炮位建造 · {armedTower.cost} 🪙</small>
              </p>
              <button
                type="button"
                className="defense-ghost"
                onClick={() => onCommand({ type: 'arm', tower: null })}
              >
                取消
              </button>
            </div>
          ) : (
            <p className="defense-tip">
              右下角「🔨 建造」选工事，再点炮位落地。海盗从{view.laneNames.join('、')}
              登陆，别让他们上岸！
            </p>
          )}
        </div>

        {view.phase === 'prep' && (
          <button
            type="button"
            className="defense-go"
            onClick={() => onCommand({ type: 'startWave' })}
          >
            ⚔ 提前出击
            {bonus > 0 && <span className="defense-go-bonus">+{bonus} 🪙</span>}
          </button>
        )}
      </section>
      {view.phase === 'over' && (
        <div className="defense-over" role="alertdialog" aria-label="防线失守">
          <strong>防线失守了</strong>
          <p>
            你守住了 <b>{view.wavesCleared}</b> 波。试试把炮位布得更靠近登陆点吧。
          </p>
          <button
            type="button"
            className="defense-primary"
            onClick={() => onCommand({ type: 'retry' })}
          >
            重试本波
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
      ? '空炮位'
      : sel.status === 'ok'
        ? `${view.towerName} · Lv.${sel.level}`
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
          {sel.level < 3 && (
            <button
              type="button"
              disabled={view.coins < view.upgradeCost}
              onClick={() => onCommand({ type: 'upgrade' })}
            >
              升级 Lv.{sel.level + 1} · {view.upgradeCost} 🪙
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
  return (
    <section className={open ? 'build-drawer open' : 'build-drawer'} aria-label="建造菜单">
      <div className="build-drawer-inner" inert={!open}>
        <div className="build-drawer-header">
          <div>
            <span className="panel-label">海防工事</span>
            <strong>{view.armed ? '点亮着的炮位建造' : '选择要建的工事'}</strong>
          </div>
          <button className="icon-button" type="button" aria-label="收起建造菜单" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="facility-cards">
          {view.towers.map((tower) => {
            const selected = view.armed === tower.id
            return (
              <button
                key={tower.id}
                type="button"
                className={selected ? 'facility-card selected' : 'facility-card'}
                aria-pressed={selected}
                disabled={tower.locked || (view.coins < tower.cost && !selected)}
                onClick={() => {
                  onCommand({ type: 'arm', tower: selected ? null : tower.id })
                  onClose()
                }}
              >
                <span className="facility-icon" aria-hidden="true">
                  {tower.icon}
                </span>
                <span>
                  <strong>{tower.name}</strong>
                  <small>
                    🪙 {tower.cost} · 射程 {tower.range}
                  </small>
                  <small>{tower.locked ? `第 ${tower.unlockWave} 波解锁` : tower.blurb}</small>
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
              onClick={() => onCommand({ type: 'arm', tower: null })}
            >
              取消
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
