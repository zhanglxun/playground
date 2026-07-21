import type { FacilityDefinition } from '../domain/facilities/Facility'
import { useGameStore } from '../store/gameStore'

const TYPE_LABELS = {
  child: '儿童',
  family: '亲子家庭',
  adventure: '冒险家',
  sightseeing: '观光客',
}
const STATE_LABELS: Record<string, string> = {
  entering: '入园中',
  'choosing-target': '选择目标',
  walking: '前往设施',
  queueing: '排队中',
  riding: '游玩中',
  shopping: '购物中',
  resting: '休息中',
  'using-facility': '使用设施',
  wandering: '闲逛',
  leaving: '离园中',
  exited: '已离园',
}

interface VisitorPanelProps {
  definitions: Readonly<Record<string, FacilityDefinition>>
  onClose: () => void
  onFollow: (visitorId: string) => void
  onStopFollow: () => void
}

export function VisitorPanel({ definitions, onClose, onFollow, onStopFollow }: VisitorPanelProps) {
  const { selectedVisitorId, visitors, facilities, followTarget } = useGameStore()
  const visitor = visitors.find(({ id }) => id === selectedVisitorId)
  if (!visitor) return null
  const isFollowing = followTarget?.type === 'visitor' && followTarget.id === visitor.id
  const targetFacility = facilities.find(({ id }) => id === visitor.target?.entityId)
  const targetName = targetFacility
    ? definitions[targetFacility.definitionId]?.name
    : visitor.target?.kind === 'exit'
      ? '公园出口'
      : '暂无'
  return (
    <aside className="object-panel visitor-panel" aria-label="游客详情">
      <div className="object-panel-heading">
        <div>
          <span className="panel-label">游客详情</span>
          <strong>{visitor.name}</strong>
        </div>
        <button className="icon-button" type="button" onClick={onClose}>
          ×
        </button>
      </div>
      <p>
        {TYPE_LABELS[visitor.type]} · {STATE_LABELS[visitor.state] ?? visitor.state}
      </p>
      <dl className="visitor-stats">
        <div>
          <dt>快乐</dt>
          <dd>{Math.round(visitor.happiness)}%</dd>
        </div>
        <div>
          <dt>饥饿</dt>
          <dd>{Math.round(visitor.hunger)}%</dd>
        </div>
        <div>
          <dt>体力</dt>
          <dd>{Math.round(visitor.energy)}%</dd>
        </div>
        <div>
          <dt>预算</dt>
          <dd>🪙 {visitor.budget}</dd>
        </div>
      </dl>
      <small>目标：{targetName}</small>
      <small>已体验 {visitor.visitedFacilityIds.length} 个设施</small>
      {isFollowing ? (
        <button className="object-action primary" type="button" onClick={onStopFollow}>
          🛑 退出跟随
        </button>
      ) : (
        <button
          className="object-action primary"
          type="button"
          onClick={() => onFollow(visitor.id)}
        >
          🎥 跟随视角
        </button>
      )}
    </aside>
  )
}
