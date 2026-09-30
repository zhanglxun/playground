import { useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { ParkRatingCard } from './ParkRatingCard'

type Tab = 'daily' | 'achievement' | 'collection' | 'rating' | 'badges'

/** 任务面板正文：作为 mission-card 的一个 Tab 内嵌渲染，不再是独立浮层。 */
export function TaskBoard() {
  const { missions, badges, parkRating } = useGameStore()
  const [tab, setTab] = useState<Tab>('daily')
  const oneTime = missions.achievements?.tasks ?? []
  const items =
    tab === 'daily'
      ? (missions.daily?.tasks ?? [])
      : tab === 'achievement'
        ? oneTime.filter((t) => t.category === 'achievement')
        : tab === 'collection'
          ? oneTime.filter((t) => t.category === 'collection')
          : []

  const TABS: { key: Tab; label: string }[] = [
    { key: 'daily', label: '📅 每日' },
    { key: 'achievement', label: '🏆 成就' },
    { key: 'collection', label: '🧩 收集' },
    { key: 'rating', label: '🌟 星级' },
    { key: 'badges', label: '🎖️ 收集册' },
  ]

  return (
    <div className="task-board-panel" role="tabpanel" aria-label="任务列表">
      <div className="task-board-tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={tab === t.key ? 'task-tab active' : 'task-tab'}
            aria-pressed={tab === t.key}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'rating' ? (
        <ParkRatingCard rating={parkRating} />
      ) : tab === 'badges' ? (
        badges.length === 0 ? (
          <p className="task-board-empty">还没有收集到徽章</p>
        ) : (
          <div className="badge-wall">
            {badges.map((id) => (
              <span key={id} className="badge-chip" title={id}>
                🎖️
              </span>
            ))}
          </div>
        )
      ) : items.length === 0 ? (
        <p className="task-board-empty">
          {tab === 'daily'
            ? '今日任务准备中…'
            : tab === 'collection'
              ? '本城暂无可收集的主题区'
              : '暂无成就'}
        </p>
      ) : (
        <ul className="task-list">
          {items.map((task) => (
            <li key={task.id} className={task.completed ? 'task-item completed' : 'task-item'}>
              <div className="task-item-title">
                <span>{task.completed ? '✅' : '○'}</span>
                {task.title}
              </div>
              {task.objectives.map((objective) => (
                <div key={objective.id} className="task-progress">
                  {objective.progress && <b>{objective.progress}</b>}
                </div>
              ))}
              <small className="task-reward">{task.rewardLabel}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
