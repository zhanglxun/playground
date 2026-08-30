import { useState } from 'react'
import { describeTimeOfDay } from '../domain/weather/dayCycle'
import { BASE_WEATHERS, SEASONS, WIND_LEVELS } from '../domain/weather/Weather'
import type { BaseWeather, Season, WindLevel } from '../domain/weather/Weather'
import type { GameSpeed } from '../game/GameClock'
import { GAME_SPEEDS } from '../game/GameClock'
import { useGameStore } from '../store/gameStore'
import type { ThemeBranding } from '../themes/types'
import { TaskBoard } from './TaskBoard'
import { TutorialSpotlight } from './TutorialSpotlight'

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
  onSkipTutorial: () => void
  onSpeedChange: (speed: GameSpeed) => void
  onSave: () => void
  onCastWeatherMagic?: (overrides: {
    baseWeather?: BaseWeather
    windLevel?: WindLevel
    season?: Season
    hourOfDay?: number
  }) => void
  /** dev 环境：无视余额、始终可施法且不扣星 */
  weatherMagicUnlimited?: boolean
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
  onSkipTutorial,
  onSpeedChange,
  onSave,
  onCastWeatherMagic,
  weatherMagicUnlimited,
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
    availableHappyStars,
    dayFraction,
  } = useGameStore()
  const timeOfDay = describeTimeOfDay(dayFraction)
  const [leftPanelTab, setLeftPanelTab] = useState<'tutorial' | 'tasks'>('tutorial')
  const [confirmingSkip, setConfirmingSkip] = useState(false)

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
          <span className="resource-stars">⭐ {availableHappyStars}</span>
          {onCastWeatherMagic && (
            <WeatherMagicButton
              availableHappyStars={availableHappyStars}
              unlimited={weatherMagicUnlimited ?? false}
              onCast={onCastWeatherMagic}
            />
          )}
          <span className="resource-cleanliness">🧹 {Math.round(cleanliness)}%</span>
          <span className="resource-level">
            🏅 Lv.{parkLevel} · XP {experience}
          </span>
          {missions.freeBuildUnlocked && <span className="resource-freebuild">✨ 自由建造</span>}
        </div>

        <div className="time-controls" aria-label="时间控制">
          <div
            className="park-clock"
            aria-label={`园区时间 ${timeOfDay.hour} 点 ${timeOfDay.minute} 分，${timeOfDay.label}`}
          >
            <strong>
              {timeOfDay.hour.toString().padStart(2, '0')}:
              {timeOfDay.minute.toString().padStart(2, '0')}
            </strong>
            <span>{timeOfDay.label}</span>
          </div>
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

      <div className="hud-left">
        <aside className="mission-card">
          <div className="mission-card-tabs" role="tablist" aria-label="教程与任务">
            <button
              type="button"
              role="tab"
              aria-selected={leftPanelTab === 'tutorial'}
              className={
                leftPanelTab === 'tutorial' ? 'mission-card-tab active' : 'mission-card-tab'
              }
              onClick={() => setLeftPanelTab('tutorial')}
            >
              {missions.currentMission ? '📖 教程任务' : '📖 教程完成'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftPanelTab === 'tasks'}
              className={leftPanelTab === 'tasks' ? 'mission-card-tab active' : 'mission-card-tab'}
              onClick={() => setLeftPanelTab('tasks')}
            >
              📋 任务
            </button>
          </div>

          <div className="mission-card-body">
            {leftPanelTab === 'tutorial' ? (
              <div className="mission-tutorial-panel">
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
                  <p className="mission-complete-message">{branding.tutorialCompleteMessage}</p>
                )}
                {missions.currentMission && (
                  <small className="mission-reward">{missions.currentMission.rewardLabel}</small>
                )}
                <button type="button" data-tutorial-target="reset-camera" onClick={onResetCamera}>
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
                {missions.currentMission && (
                  <button
                    className={
                      confirmingSkip ? 'skip-tutorial-button confirming' : 'skip-tutorial-button'
                    }
                    type="button"
                    onBlur={() => setConfirmingSkip(false)}
                    onClick={() => {
                      if (confirmingSkip) {
                        onSkipTutorial()
                        setConfirmingSkip(false)
                      } else {
                        setConfirmingSkip(true)
                      }
                    }}
                  >
                    {confirmingSkip ? '确定跳过？直接自由建造' : '跳过教程'}
                  </button>
                )}
              </div>
            ) : (
              <TaskBoard />
            )}
          </div>
        </aside>
      </div>
      <TutorialSpotlight />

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

function WeatherMagicButton({
  availableHappyStars,
  unlimited,
  onCast,
}: {
  availableHappyStars: number
  unlimited: boolean
  onCast: (overrides: {
    baseWeather?: BaseWeather
    windLevel?: WindLevel
    season?: Season
    hourOfDay?: number
  }) => void
}) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<{
    baseWeather?: BaseWeather
    windLevel?: WindLevel
    season?: Season
    hourOfDay?: number
  }>({})

  const canCast = unlimited || availableHappyStars >= 1
  const hasSelection = Object.keys(pending).length > 0

  const cast = () => {
    if (!canCast || !hasSelection) return
    onCast(pending)
    setPending({})
    setOpen(false)
  }

  return (
    <div className="weather-magic">
      <button
        type="button"
        className="weather-magic-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        🪄 天气魔法
      </button>
      {open && (
        <div className="weather-magic-panel" aria-label="天气魔法">
          <div className="weather-magic-head">
            <strong>🪄 天气魔法</strong>
            <span>花费 1⭐</span>
          </div>
          <div className="debug-weather-row">
            <span className="debug-weather-row-label">天气</span>
            {BASE_WEATHERS.map((weather) => (
              <button
                key={weather}
                type="button"
                className={
                  pending.baseWeather === weather
                    ? 'debug-weather-button active'
                    : 'debug-weather-button'
                }
                onClick={() => setPending((p) => ({ ...p, baseWeather: weather }))}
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
                className={
                  pending.windLevel === wind
                    ? 'debug-weather-button active'
                    : 'debug-weather-button'
                }
                onClick={() => setPending((p) => ({ ...p, windLevel: wind }))}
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
                className={
                  pending.season === season ? 'debug-weather-button active' : 'debug-weather-button'
                }
                onClick={() => setPending((p) => ({ ...p, season }))}
              >
                {SEASON_LABELS[season]}
              </button>
            ))}
          </div>
          <div className="debug-weather-row">
            <span className="debug-weather-row-label">时间</span>
            <button
              type="button"
              className={
                pending.hourOfDay === 12 ? 'debug-weather-button active' : 'debug-weather-button'
              }
              onClick={() => setPending((p) => ({ ...p, hourOfDay: 12 }))}
            >
              🌞白天
            </button>
            <button
              type="button"
              className={
                pending.hourOfDay === 22 ? 'debug-weather-button active' : 'debug-weather-button'
              }
              onClick={() => setPending((p) => ({ ...p, hourOfDay: 22 }))}
            >
              🌙夜晚
            </button>
          </div>
          <button
            type="button"
            className="weather-magic-cast"
            disabled={!canCast || !hasSelection}
            onClick={cast}
          >
            🪄 施法 -1⭐
          </button>
        </div>
      )}
    </div>
  )
}
