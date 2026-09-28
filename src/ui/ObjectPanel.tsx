import type { FacilitySkinOverride } from '../themes/types'
import { useState } from 'react'

import { useGameStore } from '../store/gameStore'
import type { ThemeFacilityCatalog } from '../themes/createThemeFacilityCatalog'

interface ObjectPanelProps {
  catalog: ThemeFacilityCatalog
  skins?: Readonly<Record<string, FacilitySkinOverride>>
  onStartParade?: (id: string, reverse: boolean) => void
  onStopParade?: () => void
  onSkinChange?: (facilityId: string, skinId: string | null) => void
  onClose: () => void
  onDemolish: (facilityId: string) => void
  onRotate?: (facilityId: string, direction: number) => void
  onMove: (facilityId: string) => void
  onRepair: (facilityId: string) => void
  onFollow: (facilityId: string) => void
  onStopFollow: () => void
}

export function ObjectPanel({
  catalog,
  skins,
  onStartParade,
  onStopParade,
  onSkinChange,
  onClose,
  onDemolish,
  onMove,
  onRotate,
  onRepair,
  onFollow,
  onStopFollow,
}: ObjectPanelProps) {
  const {
    facilities,
    selectedFacilityId,
    followTarget,
    parade,
    activeDefinitionId,
    activeDecorationDefinitionId,
  } = useGameStore()
  const [confirmingFacilityId, setConfirmingFacilityId] = useState<string | null>(null)
  const facility = facilities.find(({ id }) => id === selectedFacilityId)
  if (!facility || activeDefinitionId || activeDecorationDefinitionId) return null

  const definition = catalog.definitions[facility.definitionId]
  if (!definition) return null
  const manualSkins = Object.values(skins ?? {}).filter(
    (skin) => skin.activation === 'manual' && skin.baseFacilityType === facility.definitionId,
  )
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

      {definition.id === 'carnival-parade-base' && onStartParade && (
        <section className="object-panel-actions" aria-label="花车巡游">
          <p>入口旗前接单格宽闭合巡游车道；普通道路可连接环路。</p>
          <output aria-live="polite">
            {parade.status === 'running'
              ? `巡游中 · ${parade.progress}%`
              : parade.status === 'performing'
                ? `广场停留 · ${parade.remaining} 秒`
                : parade.status === 'cooldown'
                  ? `准备中 · ${parade.remaining} 秒`
                  : '花车待命'}
          </output>
          <button
            type="button"
            className="object-action primary"
            disabled={parade.status !== 'idle'}
            onClick={() => onStartParade(facility.id, facility.paradeReverse === true)}
          >
            启动巡游（⭐×1）
          </button>
          <button
            type="button"
            className="object-action primary"
            disabled={parade.status !== 'idle'}
            onClick={() => onStartParade(facility.id, facility.paradeReverse !== true)}
          >
            反向启动（⭐×1）
          </button>
          <button className="object-action" type="button" onClick={onStopParade}>
            停止巡游
          </button>
        </section>
      )}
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

      {catalog.presentations[facility.definitionId]?.followable &&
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
          移动
        </button>
      )}
      <div className="object-panel-actions rotation-actions" aria-label="旋转">
        <button type="button" onClick={() => onRotate?.(facility.id, -1)}>
          ↶ 左转 90°
        </button>
        <button type="button" onClick={() => onRotate?.(facility.id, 1)}>
          ↻ 右转 90°
        </button>
      </div>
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
      {manualSkins.length > 0 && onSkinChange && (
        <div className="object-panel-actions" aria-label="设施外观">
          {manualSkins.map((skin) => (
            <button key={skin.id} type="button" onClick={() => onSkinChange(facility.id, skin.id)}>
              使用{skin.name}
            </button>
          ))}
          <button type="button" onClick={() => onSkinChange(facility.id, null)}>
            恢复原版外观
          </button>
        </div>
      )}
    </aside>
  )
}
