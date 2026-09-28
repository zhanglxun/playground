import { useState } from 'react'
import type { FacilityDefinition } from '../domain/facilities/Facility'
import type { DecorationDefinition } from '../domain/decorations/Decoration'
import { useGameStore } from '../store/gameStore'
import { PLACEMENT_FAILURE_MESSAGES } from './placementMessages'

export function PlacementPanel({
  definitions,
  decorations = {},
  onRotate,
  onCancel,
  onContinuous,
}: {
  definitions: Readonly<Record<string, FacilityDefinition>>
  decorations?: Readonly<Record<string, DecorationDefinition>>
  onRotate: (direction: number) => void
  onCancel: () => void
  onContinuous: (enabled: boolean) => void
}) {
  const state = useGameStore()
  const [continuous, setContinuous] = useState(false)
  if (!state.activeDefinitionId && !state.activeDecorationDefinitionId) return null
  const decoration = Boolean(state.activeDecorationDefinitionId)
  const definition = decoration
    ? decorations[state.activeDecorationDefinitionId!]
    : definitions[state.activeDefinitionId!]
  if (!definition) return null
  const rotation = decoration ? state.decorationRotation : state.rotation
  const valid = decoration ? state.decorationIsValid : state.isValid
  const reason = decoration ? state.decorationFailureReason : state.failureReason
  const moving = Boolean(state.movingFacilityId || state.movingDecorationId)
  const feedback =
    state.actionMessage &&
    ![
      '移动鼠标选择位置，点击公园完成建造。',
      '移动鼠标选择位置，点击公园放置装饰。',
      '选择新位置并点击确认；取消后设施会回到原位。',
      '选择新位置并点击确认；取消后装饰会回到原位。',
    ].includes(state.actionMessage)
      ? state.actionMessage
      : null
  const status =
    valid === false
      ? reason
        ? PLACEMENT_FAILURE_MESSAGES[reason]
        : '这里无法放置，请换一个位置'
      : valid
        ? '位置合法 · 点击场景确认'
        : '移动鼠标选择位置'
  return (
    <aside
      className="object-panel placement-panel"
      aria-label="放置信息"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="object-panel-heading">
        <div>
          <span className="panel-label">{moving ? '正在移动' : '待建造'}</span>
          <strong>{definition.name}</strong>
        </div>
        <button className="icon-button" type="button" aria-label="取消放置" onClick={onCancel}>
          ×
        </button>
      </div>
      <p>{definition.description}</p>
      <dl className="facility-facts">
        <div>
          <dt>方向</dt>
          <dd>{rotation}°</dd>
        </div>
      </dl>
      <output
        className={valid === false ? 'placement-status invalid' : 'placement-status'}
        aria-live="polite"
      >
        {status}
      </output>
      {feedback && (
        <p className="placement-feedback" role="status">
          {feedback}
        </p>
      )}
      <div className="object-panel-actions rotation-actions" aria-label="旋转">
        <button type="button" onClick={() => onRotate(-1)}>
          ↶ 左转 90°
        </button>
        <button type="button" onClick={() => onRotate(1)}>
          ↻ 右转 90°
        </button>
      </div>
      {!moving && (
        <label className="continuous-build">
          <input
            type="checkbox"
            checked={continuous}
            onChange={(event) => {
              setContinuous(event.target.checked)
              onContinuous(event.target.checked)
            }}
          />
          连续建造
        </label>
      )}
      <button className="object-action" type="button" onClick={onCancel}>
        取消 Esc
      </button>
    </aside>
  )
}
