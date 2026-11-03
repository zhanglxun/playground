import { useGameStore } from '../store/gameStore'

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
  if (!boatHud) return null
  return (
    <div className="boat-hud" role="group" aria-label="小艇">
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
