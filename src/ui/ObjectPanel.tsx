import { useState } from 'react'

import { FACILITY_DEFINITIONS } from '../data/facilities'
import { useGameStore } from '../store/gameStore'

// Facility types with an animated moving part worth pointing the camera
// follow feature at. See docs/design/specs/相机跟随视角规范.md 规则四.
const FOLLOWABLE_FACILITY_TYPES = new Set([
  'carousel',
  'drop-tower',
  'water-ride',
  'observation-tower',
  'ferris-wheel',
  'roller-coaster',
])

interface ObjectPanelProps {
  onClose: () => void
  onDemolish: (facilityId: string) => void
  onMove: (facilityId: string) => void
  onRepair: (facilityId: string) => void
  onFollow: (facilityId: string) => void
  onStopFollow: () => void
}

export function ObjectPanel({
  onClose,
  onDemolish,
  onMove,
  onRepair,
  onFollow,
  onStopFollow,
}: ObjectPanelProps) {
  const { facilities, selectedFacilityId, followTarget } = useGameStore()
  const [confirmingFacilityId, setConfirmingFacilityId] = useState<string | null>(null)
  const facility = facilities.find(({ id }) => id === selectedFacilityId)
  if (!facility) return null

  const definition =
    FACILITY_DEFINITIONS[facility.definitionId as keyof typeof FACILITY_DEFINITIONS]
  if (!definition) return null
  const refund = Math.floor(definition.buildCost * definition.refundRate)
  const confirming = confirmingFacilityId === facility.id
  const connectedToRoad = facility.status !== 'closed' && Boolean(facility.entranceNodeId)
  const statusLabels = {
    closed: '未连接道路 · 无法营业',
    idle: '等待游客',
    boarding: '游客上车中',
    'safety-check': '安全检查',
    running: '运行中',
    unloading: '游客下车中',
    cleaning: '清洁准备中',
    broken: '设施故障',
    repairing: '维修中',
  } as const

  return (
    <aside className="object-panel" aria-label="设施信息">
      <div className="object-panel-heading">
        <div>
          <span className="panel-label">已选择设施</span>
          <strong>{definition.name}</strong>
        </div>
        <button className="icon-button" type="button" aria-label="关闭设施信息" onClick={onClose}>
          ×
        </button>
      </div>

      <dl className="facility-facts">
        <div>
          <dt>状态</dt>
          <dd
            className={
              connectedToRoad ? 'connection-state connected' : 'connection-state disconnected'
            }
          >
            {statusLabels[facility.status]}
          </dd>
        </div>
        <div>
          <dt>入口</dt>
          <dd>{facility.entranceNodeId ?? '请在入口外铺路'}</dd>
        </div>
        <div>
          <dt>网格</dt>
          <dd>
            {facility.gridPosition.x}, {facility.gridPosition.y}
          </dd>
        </div>
        <div>
          <dt>方向</dt>
          <dd>{facility.rotation}°</dd>
        </div>
        <div>
          <dt>队列 / 乘坐</dt>
          <dd>
            {facility.queueVisitorIds.length} / {facility.ridingVisitorIds.length}
          </dd>
        </div>
        <div>
          <dt>累计收入</dt>
          <dd>🪙 {facility.totalRevenue}</dd>
        </div>
      </dl>

      {FOLLOWABLE_FACILITY_TYPES.has(definition.type) &&
        (followTarget?.type === 'facility' && followTarget.id === facility.id ? (
          <button className="object-action primary" type="button" onClick={onStopFollow}>
            🛑 退出跟随
          </button>
        ) : (
          <button
            className="object-action primary"
            type="button"
            onClick={() => onFollow(facility.id)}
          >
            🎥 跟随视角
          </button>
        ))}
      {facility.status === 'broken' && (
        <button
          className="object-action primary"
          type="button"
          onClick={() => onRepair(facility.id)}
        >
          开始维修
        </button>
      )}
      {facility.status !== 'repairing' && (
        <button className="object-action primary" type="button" onClick={() => onMove(facility.id)}>
          移动或旋转
        </button>
      )}
      <button
        className={confirming ? 'object-action danger confirming' : 'object-action danger'}
        type="button"
        onClick={() => {
          if (confirming) onDemolish(facility.id)
          else setConfirmingFacilityId(facility.id)
        }}
      >
        {confirming ? `确认拆除 · 返还 ${refund}` : `拆除 · 返还 ${refund}`}
      </button>
    </aside>
  )
}
