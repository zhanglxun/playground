import { useGameStore } from '../store/gameStore'

export function TaskBoard({ onClose }: { onClose: () => void }) {
  const { missions } = useGameStore()
  const daily = missions.daily
  const tasks = daily?.tasks ?? []

  return (
    <div className="task-board" role="dialog" aria-label="任务板">
      <div className="task-board-head">
        <strong>📋 每日任务</strong>
        <button type="button" className="task-board-close" onClick={onClose} aria-label="关闭任务板">
          ✕
        </button>
      </div>
      {tasks.length === 0 ? (
        <p className="task-board-empty">今日任务准备中…</p>
      ) : (
        <ul className="task-list">
          {tasks.map((task) => (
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
