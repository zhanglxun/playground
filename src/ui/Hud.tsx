import { useMemo, useState } from 'react'
import {
  describeTimeOfDay,
  TIME_OF_DAY_LABELS,
  type TimeOfDayLabel,
} from '../domain/weather/dayCycle'
import { BASE_WEATHERS, SEASONS, WIND_LEVELS } from '../domain/weather/Weather'
import type { BaseWeather, Season, WindLevel } from '../domain/weather/Weather'
import { summarizeParkMood, type ParkNeedAlert } from '../domain/visitors/VisitorMood'
import type { GameSpeed } from '../game/GameClock'
import { GAME_SPEEDS } from '../game/GameClock'
import { useGameStore } from '../store/gameStore'
import type { ThemeBranding } from '../themes/types'
import type { DefenseCommand } from '../themes/cliffFortress/defense/defenseController'
import { FleetStatusCard } from './DefenseFleetCard'
import { formatStars } from './parkRatingFormat'
import { TaskBoard } from './TaskBoard'
import { TutorialSpotlight } from './TutorialSpotlight'

/** 左侧教程/任务卡片的收起状态只是个人界面偏好，存在本机即可；读写失败就按展开处理。 */
const MISSION_CARD_COLLAPSED_KEY = 'hud.missionCardCollapsed'

function readMissionCardCollapsed(): boolean {
  try {
    return localStorage.getItem(MISSION_CARD_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

function writeMissionCardCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(MISSION_CARD_COLLAPSED_KEY, collapsed ? '1' : '0')
  } catch {
    // 隐私模式等场景下存不了，只影响下次进园时是否记得收起。
  }
}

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

/**
 * "今日游客最想要什么"横幅文案。判定逻辑在 `VisitorMood.ts`，这里只管展示；
 * 阈值、优先级和防抖全部在那份纯函数里，UI 不重复计算。
 */
const PARK_MOOD_LABELS: Record<ParkNeedAlert, string> = {
  lost: '😵 有游客走丢了，检查一下道路是不是断开了',
  hungry: '🍔 不少游客饿了，考虑加个小吃摊',
  tired: '😴 不少游客累了，加几张长椅让他们歇歇',
}

interface HudProps {
  branding: ThemeBranding
  onGridVisibilityChange: (visible: boolean) => void
  onPauseChange: (paused: boolean) => void
  onResetCamera: () => void
  onSkipTutorial: () => void
  onSpeedChange: (speed: GameSpeed) => void
  onSave: () => void
  /** 海防主题：左侧母船动向卡上的启航 / 迎战。 */
  onDefenseCommand?: (command: DefenseCommand) => void
  onCastWeatherMagic?: (overrides: {
    baseWeather?: BaseWeather
    windLevel?: WindLevel
    season?: Season
    rainbow?: boolean
  }) => void
  /** dev 环境：无视余额、始终可施法且不扣星 */
  weatherMagicUnlimited?: boolean
  /** 钉住/取消昼夜时段。与天气魔法共用扣星出口，取消不收费。 */
  onPinTimeOfDay?: (label: TimeOfDayLabel | null) => void
}

function formatGameTime(elapsedSeconds: number): string {
  const totalMinutes = Math.floor(elapsedSeconds / 60)
  const hours = Math.floor(totalMinutes / 60) % 24
  const minutes = totalMinutes % 60
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`
}

/** 三角面数常在数万到数十万之间，写全会把调试面板撑宽，超过一万就压成 k。 */
function formatCount(value: number): string {
  if (value < 10_000) return String(value)
  return `${(value / 1_000).toFixed(0)}k`
}

export function Hud({
  branding,
  onGridVisibilityChange,
  onPauseChange,
  onResetCamera,
  onSkipTutorial,
  onSpeedChange,
  onSave,
  onDefenseCommand,
  onCastWeatherMagic,
  weatherMagicUnlimited,
  onPinTimeOfDay,
}: HudProps) {
  const {
    buildableCellCount,
    camera,
    elapsedGameSeconds,
    fps,
    frameMsP95,
    frameMsMax,
    updateMs,
    renderMs,
    drawCalls,
    triangles,
    geometries,
    textures,
    gridCellSize,
    isGridVisible,
    isPaused,
    coins,
    defense,
    speed,
    visitorCount,
    visitors,
    missions,
    incomeFeedback,
    cleanliness,
    parkLevel,
    experience,
    activeEventLabel,
    availableHappyStars,
    parkRating,
    dayFraction,
    clockDayFraction,
    pinnedTimeOfDay,
  } = useGameStore()
  const [leftPanelTab, setLeftPanelTab] = useState<'tutorial' | 'tasks'>('tutorial')
  const [confirmingSkip, setConfirmingSkip] = useState(false)
  const [missionCardCollapsed, setMissionCardCollapsedState] = useState(readMissionCardCollapsed)
  const setMissionCardCollapsed = (collapsed: boolean): void => {
    setMissionCardCollapsedState(collapsed)
    writeMissionCardCollapsed(collapsed)
  }
  const parkMoodAlert = useMemo(() => summarizeParkMood(visitors), [visitors])

  return (
    <div className="hud">
      <header className="top-bar">
        <div className="brand-block">
          <span className="brand-kicker">{branding.cityName}</span>
          <strong>{branding.gameTitle}</strong>
        </div>

        <div className="resource-list" aria-label="公园资源">
          {/* 海防主题沿用同一个金币位，数据换成海防钱包。 */}
          <span className="resource-coins">🪙 {defense ? defense.coins : coins}</span>
          {!defense && <span className="resource-visitors">👨‍👩‍👧 {visitorCount}</span>}
          <span className="resource-stars">⭐ {availableHappyStars}</span>
          {onCastWeatherMagic && (
            <WeatherMagicButton
              availableHappyStars={availableHappyStars}
              unlimited={weatherMagicUnlimited ?? false}
              onCast={onCastWeatherMagic}
            />
          )}
          {!defense && <span className="resource-cleanliness">🧹 {Math.round(cleanliness)}%</span>}
          <span className="resource-level">
            🏅 Lv.{parkLevel} · XP {experience}
          </span>
          <span
            className="resource-rating"
            title="乐园星级认证：任务面板的「星级」页能看到详细进度"
          >
            {formatStars(parkRating.stars)}
          </span>
          {missions.freeBuildUnlocked && <span className="resource-freebuild">✨ 自由建造</span>}
        </div>

        <div className="time-controls" aria-label="时间控制">
          <DayCycleScale
            clockDayFraction={clockDayFraction}
            dayFraction={dayFraction}
            pinnedTimeOfDay={pinnedTimeOfDay}
            canSpend={(weatherMagicUnlimited ?? false) || availableHappyStars > 0}
            onPin={onPinTimeOfDay}
          />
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

      {parkMoodAlert && (
        <div className={`park-mood-banner park-mood-banner-${parkMoodAlert.alert}`} role="status">
          {PARK_MOOD_LABELS[parkMoodAlert.alert]}
        </div>
      )}

      <div
        className={['hud-left', missionCardCollapsed ? 'is-collapsed' : '']
          .filter(Boolean)
          .join(' ')}
      >
        {/* 收起后只在屏幕左缘留一枚把手，想看全屏时卡片不再挡画面。 */}
        <button
          className="mission-card-expand"
          type="button"
          aria-label="展开教程与任务"
          aria-expanded={!missionCardCollapsed}
          data-tutorial-target="mission-card-expand"
          tabIndex={missionCardCollapsed ? 0 : -1}
          onClick={() => setMissionCardCollapsed(false)}
        >
          <span aria-hidden="true">📋</span>
          <span className="mission-card-expand-label">任务</span>
          <span aria-hidden="true">›</span>
        </button>
        <aside className="mission-card" inert={missionCardCollapsed}>
          <div className="mission-card-head">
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
                className={
                  leftPanelTab === 'tasks' ? 'mission-card-tab active' : 'mission-card-tab'
                }
                onClick={() => setLeftPanelTab('tasks')}
              >
                📋 任务
              </button>
            </div>
            <button
              className="mission-card-collapse"
              type="button"
              aria-label="收起教程与任务"
              onClick={() => setMissionCardCollapsed(true)}
            >
              ‹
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
      {/* 母船动向放在左下角的胶囊栈里（同小艇的火箭/寻宝条），不占教程任务面板的位置。 */}
      <FleetStatusCard view={defense} onCommand={onDefenseCommand} />
      <TutorialSpotlight />

      {import.meta.env.DEV && (
        <aside className="debug-panel" aria-label="开发调试信息">
          {/* 帧率单独一个数没有诊断力——桌面端顶着 vsync 常年 120，对"多了五千个三角
              面"完全不敏感。p95 与峰值才能把偶发长帧暴露出来。 */}
          <span>
            FPS {fps}{' '}
            <em>
              p95 {frameMsP95.toFixed(1)}ms · 峰值 {frameMsMax.toFixed(1)}ms
            </em>
          </span>
          {/* CPU 模拟与渲染提交拆开：掉帧时先看这两个数谁大，再决定往哪边查。 */}
          <span>
            更新 {updateMs.toFixed(2)}ms · 渲染 {renderMs.toFixed(2)}ms
          </span>
          <span>
            DC {drawCalls} · 三角 {formatCount(triangles)}
          </span>
          {/* 驻留资源：切主题、拆设施后这两个数不回落就是 dispose 漏了。 */}
          <span>
            几何 {geometries} · 纹理 {textures}
          </span>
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
    rainbow?: boolean
  }) => void
}) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<{
    baseWeather?: BaseWeather
    windLevel?: WindLevel
    season?: Season
    rainbow?: boolean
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
            <span className="debug-weather-row-label">特效</span>
            <button
              type="button"
              className={pending.rainbow ? 'debug-weather-button active' : 'debug-weather-button'}
              aria-pressed={!!pending.rainbow}
              onClick={() =>
                setPending((p) => {
                  const { rainbow, ...rest } = p
                  return rainbow ? rest : { ...rest, rainbow: true }
                })
              }
            >
              🌈 彩虹
            </button>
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

/**
 * 顶部时间刻度尺：上排真实时钟，下排八个时段。
 *
 * 两排刻意分开，因为它们是两件不同的事：
 *
 * - **上排**是游戏时钟，只读、永远向前。它不可拖动是设计而非省事 ——
 *   `elapsedGameSeconds` 还喂着每日任务的换日判定和存档里的总游戏时长，
 *   让玩家随手回拨会污染这两处（见 `Game.castWeatherMagic` 里 `pinnedTimeOfDay`
 *   的注释）。
 * - **下排**是昼夜观感。点一个时段把光照钉在那儿（花 1⭐，与天气魔法同一个
 *   出口），再点一次取消、恢复跟随时钟。取消不收费 —— 为撤销收费是惩罚玩家。
 *
 * 钉住时上排照常走，光标停在钉住的时段上，两排的错位本身就是「现在几点」
 * 和「看起来几点」不一致的可视化。
 */
function DayCycleScale({
  clockDayFraction,
  dayFraction,
  pinnedTimeOfDay,
  canSpend,
  onPin,
}: {
  /** 余额够不够钉一次（dev 的无限施法也走这个口子，与天气魔法面板一致）。 */
  clockDayFraction: number
  dayFraction: number
  pinnedTimeOfDay: TimeOfDayLabel | null
  canSpend: boolean
  onPin?: (label: TimeOfDayLabel | null) => void
}) {
  const clock = describeTimeOfDay(clockDayFraction)
  const shown = describeTimeOfDay(dayFraction)
  const pinned = pinnedTimeOfDay !== null
  // 太阳/月亮跟着**观感**走，不是时钟 —— 钉在深夜时它就该待在夜里那一段。
  const markerPercent = (((dayFraction % 1) + 1) % 1) * 100
  const isDaytime = shown.hour >= 6 && shown.hour < 18

  return (
    <div className={pinned ? 'day-scale is-pinned' : 'day-scale'} aria-label="园区时间与昼夜">
      <div className="day-scale-top">
        <span className="day-scale-clock">
          <strong>
            {clock.hour.toString().padStart(2, '0')}:{clock.minute.toString().padStart(2, '0')}
          </strong>
          {/* 未钉住时不重复时段名 —— 下排高亮的那一格已经说明了。钉住时才写出
              「观感 X」，因为此刻它与上排的钟点是两回事。 */}
          {pinned ? <small>观感 {shown.label}</small> : null}
        </span>
        <span className="day-scale-track" aria-hidden="true">
          <span className="day-scale-marker" style={{ left: `${markerPercent}%` }}>
            {isDaytime ? '☀️' : '🌙'}
          </span>
        </span>
      </div>
      <div className="day-scale-bands">
        {TIME_OF_DAY_LABELS.map((label) => {
          const active = pinned ? pinnedTimeOfDay === label : shown.label === label
          return (
            <button
              key={label}
              type="button"
              className={active ? 'day-scale-band active' : 'day-scale-band'}
              aria-pressed={pinnedTimeOfDay === label}
              disabled={!onPin || (!canSpend && pinnedTimeOfDay !== label)}
              title={
                pinnedTimeOfDay === label
                  ? '取消固定，恢复跟随时钟'
                  : `把昼夜固定在${label}（花费 1⭐）`
              }
              onClick={() => onPin?.(pinnedTimeOfDay === label ? null : label)}
            >
              {label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
