import type { GameSpeed } from '../game/GameClock'
import { GAME_SPEEDS } from '../game/GameClock'
import { useGameStore } from '../store/gameStore'

interface HudProps {
  onGridVisibilityChange: (visible: boolean) => void
  onPauseChange: (paused: boolean) => void
  onResetCamera: () => void
  onSpeedChange: (speed: GameSpeed) => void
}

function formatGameTime(elapsedSeconds: number): string {
  const totalMinutes = Math.floor(elapsedSeconds / 60)
  const hours = Math.floor(totalMinutes / 60) % 24
  const minutes = totalMinutes % 60
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`
}

export function Hud({
  onGridVisibilityChange,
  onPauseChange,
  onResetCamera,
  onSpeedChange,
}: HudProps) {
  const {
    buildableCellCount,
    camera,
    elapsedGameSeconds,
    fps,
    gridCellSize,
    isGridVisible,
    isPaused,
    coins,
    speed,
  } = useGameStore()

  return (
    <div className="hud">
      <header className="top-bar">
        <div className="brand-block">
          <span className="brand-kicker">悉尼港</span>
          <strong>小小乐园经理</strong>
        </div>

        <div className="resource-list" aria-label="公园资源">
          <span>🪙 {coins}</span>
          <span>⭐ 0</span>
          <span>👨‍👩‍👧 10</span>
          <span>🏅 Lv.1</span>
        </div>

        <div className="time-controls" aria-label="时间控制">
          <button
            className={isPaused ? 'control-button active' : 'control-button'}
            type="button"
            aria-pressed={isPaused}
            onClick={() => onPauseChange(!isPaused)}
          >
            {isPaused ? '▶ 继续' : 'Ⅱ 暂停'}
          </button>
          {GAME_SPEEDS.map((gameSpeed) => (
            <button
              className={speed === gameSpeed ? 'speed-button active' : 'speed-button'}
              type="button"
              aria-pressed={speed === gameSpeed}
              key={gameSpeed}
              onClick={() => onSpeedChange(gameSpeed)}
            >
              {gameSpeed}×
            </button>
          ))}
        </div>
      </header>

      <aside className="mission-card">
        <span className="panel-label">准备阶段</span>
        <strong>欢迎来到悉尼港</strong>
        <p>拖动画面参观公园，滚轮可以缩放。</p>
        <button type="button" onClick={onResetCamera}>
          回到公园中心
        </button>
        <button
          className="secondary-button"
          type="button"
          aria-pressed={isGridVisible}
          onClick={() => onGridVisibilityChange(!isGridVisible)}
        >
          {isGridVisible ? '隐藏建造网格' : '显示建造网格'}
        </button>
      </aside>

      <aside className="debug-panel" aria-label="开发调试信息">
        <span>FPS {fps}</span>
        <span>游戏时间 {formatGameTime(elapsedGameSeconds)}</span>
        <span>
          镜头 {camera.x.toFixed(0)}, {camera.y.toFixed(0)}, {camera.z.toFixed(0)}
        </span>
        <span>
          网格 {gridCellSize}u · 可建 {buildableCellCount}
        </span>
      </aside>

      <div className="interaction-hint">左键拖动平移 · 中键拖动旋转 · 滚轮缩放</div>
    </div>
  )
}
