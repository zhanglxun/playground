import { useState } from 'react'
import { useGameStore } from '../store/gameStore'

type Tab = 'daily' | 'achievement'

export function TaskBoard({ onClose }: { onClose: () => void }) {
  const { missions } = useGameStore()
  const [tab, setTab] = useState<Tab>('daily')
  const items = tab === 'daily' ? missions.daily?.tasks ?? [] : missions.achievements?.tasks ?? []

  return (
    <div className="task-board" role="dialog" aria-label="任务板">
      <div className="task-board-head">
        <strong>📋 任务</strong>
        <button type="button" className="task-board-close" onClick={onClose} aria-label="关闭任务板">
          ✕
        </button>
      </div>
      <div className="task-board-tabs">
        <button
          type="button"
          className={tab === 'daily' ? 'task-tab active' : 'task-tab'}
          aria-pressed={tab === 'daily'}
          onClick={() => setTab('daily')}
        >
          📅 每日
        </button>
        <button
          type="button"
          className={tab === 'achievement' ? 'task-tab active' : 'task-tab'}
          aria-pressed={tab === 'achievement'}
          onClick={() => setTab('achievement')}
        >
          🏆 成就
        </button>
      </div>
      {items.length === 0 ? (
        <p className="task-board-empty">{tab === 'daily' ? '今日任务准备中…' : '暂无成就'}</p>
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
