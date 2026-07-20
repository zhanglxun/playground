import { useState } from 'react'

import { FACILITY_DEFINITIONS } from '../data/facilities'
import { useGameStore } from '../store/gameStore'

interface ObjectPanelProps {
  onClose: () => void
  onDemolish: (facilityId: string) => void
  onMove: (facilityId: string) => void
}

export function ObjectPanel({ onClose, onDemolish, onMove }: ObjectPanelProps) {
  const { facilities, selectedFacilityId } = useGameStore()
  const [confirmingFacilityId, setConfirmingFacilityId] = useState<string | null>(null)
  const facility = facilities.find(({ id }) => id === selectedFacilityId)
  if (!facility) return null

  const definition =
    FACILITY_DEFINITIONS[facility.definitionId as keyof typeof FACILITY_DEFINITIONS]
  if (!definition) return null
  const refund = Math.floor(definition.buildCost * definition.refundRate)
  const confirming = confirmingFacilityId === facility.id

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
          <dd>等待连接道路</dd>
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
      </dl>

      <button className="object-action primary" type="button" onClick={() => onMove(facility.id)}>
        移动或旋转
      </button>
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
