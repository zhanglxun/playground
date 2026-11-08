import { useGameStore } from '../store/gameStore'
import type { GuideArrow } from '../themes/shared/guideArrow'
import type { LaunchStatus } from '../themes/shared/boatFishing'
import { launchLine } from './launchLine'

interface BoatHudProps {
  onRecall: () => void
}

/**
 * 可驾驶小艇的浮层（只在开了镜头跟船的主题出现，目前是珊瑚群岛）。
 *
 * 放在左下「主题选择」按钮上方：右下是建造菜单和声音面板，压上去会吃掉点击
 * （见 `AudioControls` 的说明）。
 */
export function BoatHud({ onRecall }: BoatHudProps) {
  const boatHud = useGameStore((state) => state.boatHud)
  const hasFishBook = useGameStore((state) => state.fishCatalog !== null)
  const openFishBook = useGameStore((state) => state.setFishBookOpen)
  // 用手柄时：停靠是上方按钮（Y），图鉴是菜单键（规划 1.13.0 T9）。
  const gamepad = useGameStore((state) => state.lastInputDevice === 'gamepad')
  const nintendo = useGameStore((state) => state.gamepadLayout === 'nintendo')
  const helpOpen = useGameStore((state) => state.controlsHelpOpen)
  const toggleHelp = useGameStore((state) => state.setControlsHelpOpen)
  const guide = useGameStore((state) => state.guide)
  const launch = useGameStore((state) => state.launch)
  if (!boatHud) return null
  return (
    <div className="boat-hud" role="group" aria-label="小艇">
      <GuideChip guide={guide} launch={launch} />
      {boatHud.dockedAt ? (
        <span className="boat-hud-hint">已停靠 · {boatHud.dockedAt}</span>
      ) : (
        boatHud.dockPrompt && (
          <span className="boat-hud-hint">
            <kbd>{gamepad ? (nintendo ? 'X' : 'Y') : 'Enter'}</kbd> 停靠 · {boatHud.dockPrompt}
          </span>
        )
      )}
      {hasFishBook && (
        <button type="button" onClick={() => openFishBook(true)}>
          📖 钓鱼图鉴{gamepad && <kbd>☰</kbd>}
        </button>
      )}
      <button type="button" aria-pressed={helpOpen} onClick={() => toggleHelp()}>
        🎮 操作说明<kbd>{gamepad ? '⧉' : 'H'}</kbd>
      </button>
      {!boatHud.following && (
        <button type="button" onClick={onRecall}>
          ⛵ 回到小艇
        </button>
      )}
    </div>
  )
}

const BAND_LABELS = { far: '还很远', near: '快到了', close: '很近了', here: '就在这儿！' } as const

/**
 * 目标卡片（规划 1.14.0 N2；1.16.0 并入火箭倒计时）：一枚小标写着目标的名字和距离，旁边一个箭头指向它，
 * 远近用文字和颜色表示；火箭快发射了，卡片下面多一行倒计时——货轮离多远、火箭几秒后发射，一张卡看完。
 * 没有目标但火箭在倒计时，卡片只显示火箭。孩子不用读纸条——箭头指哪儿开到哪儿。
 * `GuideChip` 导出给测试直接渲染（服务端渲染读不到 store 的实时值）。
 */
export function GuideChip({ guide, launch = null }: { guide: GuideArrow | null; launch?: LaunchStatus | null }) {
  const rocket = launchLine(launch)
  if (!guide && !rocket) return null
  const band = guide?.band ?? 'far'
  return (
    <div
      className={`boat-hud-guide is-${band}${rocket?.urgent ? ' is-launching' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span
        className={`boat-hud-guide-arrow${guide ? '' : ' is-rocket'}`}
        style={guide ? { transform: `rotate(${guide.angle}deg)` } : undefined}
        aria-hidden="true"
      >
        {guide ? '➤' : '🚀'}
      </span>
      <span className="boat-hud-guide-text">
        {guide && (
          <>
            <b>
              {guide.emoji} {guide.label}
            </b>
            <small>
              {BAND_LABELS[guide.band]} · {guide.meters} 米
            </small>
          </>
        )}
        {rocket && <small className="boat-hud-guide-launch">{rocket.text}</small>}
      </span>
    </div>
  )
}
