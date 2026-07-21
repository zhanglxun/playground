import { BASE_WEATHERS, SEASONS, WIND_LEVELS } from '../domain/weather/Weather'
import type { BaseWeather, Season, WindLevel } from '../domain/weather/Weather'
import type { GameSpeed } from '../game/GameClock'
import { GAME_SPEEDS } from '../game/GameClock'
import { useGameStore } from '../store/gameStore'
import type { ThemeBranding } from '../themes/types'

const WEATHER_LABELS: Record<BaseWeather, string> = {
  sunny: '晴',
  cloudy: '多云',
  rain: '雨',
  fog: '雾',
}

const WIND_LABELS: Record<WindLevel, string> = {
  calm: '无风',
  breezy: '微风',
  gusty: '大风',
}

const SEASON_LABELS: Record<Season, string> = {
  spring: '春',
  summer: '夏',
  autumn: '秋',
  winter: '冬',
}

interface HudProps {
  branding: ThemeBranding
  onGridVisibilityChange: (visible: boolean) => void
  onPauseChange: (paused: boolean) => void
  onResetCamera: () => void
  onSpeedChange: (speed: GameSpeed) => void
  onSave: () => void
  onDebugForceWeather?: (overrides: {
    baseWeather?: BaseWeather
    windLevel?: WindLevel
    season?: Season
  }) => void
  onDebugSetHourOfDay?: (hour: number) => void
}

function formatGameTime(elapsedSeconds: number): string {
  const totalMinutes = Math.floor(elapsedSeconds / 60)
  const hours = Math.floor(totalMinutes / 60) % 24
  const minutes = totalMinutes % 60
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`
}

export function Hud({
  branding,
  onGridVisibilityChange,
  onPauseChange,
  onResetCamera,
  onSpeedChange,
  onSave,
  onDebugForceWeather,
  onDebugSetHourOfDay,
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
    visitorCount,
    missions,
    incomeFeedback,
    cleanliness,
    parkLevel,
    experience,
    activeEventLabel,
  } = useGameStore()

  return (
    <div className="hud">
      <header className="top-bar">
        <div className="brand-block">
          <span className="brand-kicker">{branding.cityName}</span>
          <strong>{branding.gameTitle}</strong>
        </div>

        <div className="resource-list" aria-label="公园资源">
          <span className="resource-coins">🪙 {coins}</span>
          <span className="resource-visitors">👨‍👩‍👧 {visitorCount}</span>
          {/* 星星/清洁度/等级在教程阶段先隐藏，减少新玩家一次性要看的数字；教程完成后再全部露出。 */}
          {!missions.currentMission && (
            <>
              <span className="resource-stars">⭐ {missions.happyStars}</span>
              <span className="resource-cleanliness">🧹 {Math.round(cleanliness)}%</span>
              <span className="resource-level">
                🏅 Lv.{parkLevel} · XP {experience}
              </span>
            </>
          )}
          {missions.freeBuildUnlocked && <span className="resource-freebuild">✨ 自由建造</span>}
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
        <span className="panel-label">{missions.currentMission ? '教程任务' : '教程完成'}</span>
        <strong>{missions.currentMission?.title ?? '你已经会经营乐园了！'}</strong>
        {missions.currentMission ? (
          <ul className="mission-objectives">
            {missions.currentMission.objectives.map((objective) => (
              <li className={objective.completed ? 'completed' : ''} key={objective.id}>
                <span>{objective.completed ? '✓' : '○'}</span>
                {objective.label}
                {objective.progress && <b>{objective.progress}</b>}
              </li>
            ))}
          </ul>
        ) : (
          <p>{branding.tutorialCompleteMessage}</p>
        )}
        {missions.currentMission && (
          <small className="mission-reward">{missions.currentMission.rewardLabel}</small>
        )}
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
        <button className="secondary-button" type="button" onClick={onSave}>
          保存游戏
        </button>
      </aside>

      {import.meta.env.DEV && (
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
      )}

      {import.meta.env.DEV && onDebugForceWeather && onDebugSetHourOfDay && (
        <aside className="debug-weather-panel" aria-label="开发天气调试">
          <div className="debug-weather-row">
            <span className="debug-weather-row-label">天气</span>
            {BASE_WEATHERS.map((weather) => (
              <button
                key={weather}
                type="button"
                className="debug-weather-button"
                onClick={() => onDebugForceWeather({ baseWeather: weather })}
              >
                {WEATHER_LABELS[weather]}
              </button>
            ))}
          </div>
          <div className="debug-weather-row">
            <span className="debug-weather-row-label">风力</span>
            {WIND_LEVELS.map((wind) => (
              <button
                key={wind}
                type="button"
                className="debug-weather-button"
                onClick={() => onDebugForceWeather({ windLevel: wind })}
              >
                {WIND_LABELS[wind]}
              </button>
            ))}
          </div>
          <div className="debug-weather-row">
            <span className="debug-weather-row-label">季节</span>
            {SEASONS.map((season) => (
              <button
                key={season}
                type="button"
                className="debug-weather-button"
                onClick={() => onDebugForceWeather({ season })}
              >
                {SEASON_LABELS[season]}
              </button>
            ))}
          </div>
          <div className="debug-weather-row">
            <span className="debug-weather-row-label">时间</span>
            <button
              type="button"
              className="debug-weather-button"
              onClick={() => onDebugSetHourOfDay(12)}
            >
              白天
            </button>
            <button
              type="button"
              className="debug-weather-button"
              onClick={() => onDebugSetHourOfDay(22)}
            >
              夜晚
            </button>
          </div>
        </aside>
      )}

      <div className="interaction-hint">左键拖动平移 · 中键拖动旋转 · 滚轮缩放</div>
      {incomeFeedback && (
        <div className="income-feedback" key={incomeFeedback.id} role="status">
          +{incomeFeedback.amount} 🪙 · {incomeFeedback.visitorCount} 位游客完成游玩
        </div>
      )}
      {activeEventLabel && (
        <div className="income-feedback" role="status">
          ⚡ {activeEventLabel}
        </div>
      )}
    </div>
  )
}
