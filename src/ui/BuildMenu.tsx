import { FACILITY_DEFINITIONS, type AvailableFacilityDefinitionId } from '../data/facilities'
import { useGameStore } from '../store/gameStore'

interface BuildMenuProps {
  onCancel: () => void
  onRotate: () => void
  onSelectFacility: (definitionId: AvailableFacilityDefinitionId) => void
  onUndo: () => void
}

const BUILD_MENU_ITEMS: AvailableFacilityDefinitionId[] = ['carousel', 'bench']

const FAILURE_MESSAGES = {
  'out-of-bounds': '设施超出了地图边界',
  'not-buildable': '这里不是可建造区域',
  occupied: '这里已经有其他设施',
} as const

export function BuildMenu({ onCancel, onRotate, onSelectFacility, onUndo }: BuildMenuProps) {
  const {
    actionMessage,
    activeDefinitionId,
    anchor,
    canUndoBuild,
    coins,
    failureReason,
    isValid,
    movingFacilityId,
    rotation,
  } = useGameStore()

  const statusMessage = (() => {
    if (!activeDefinitionId) return '选择一个设施，开始规划你的乐园。'
    if (isValid === null) return '移动鼠标到公园中预览位置。'
    if (!isValid && failureReason) return FAILURE_MESSAGES[failureReason]
    if (anchor) return `位置可用 · 网格 ${anchor.x}, ${anchor.y}`
    return '移动鼠标到公园中预览位置。'
  })()

  return (
    <section className="build-menu" aria-label="建造菜单">
      <div className="build-menu-header">
        <div>
          <span className="panel-label">建造模式</span>
          <strong>
            {movingFacilityId
              ? '移动已建设施'
              : activeDefinitionId
                ? '选择建造位置'
                : '建设你的乐园'}
          </strong>
        </div>
        <span
          className={
            isValid === null
              ? 'placement-status'
              : isValid
                ? 'placement-status valid'
                : 'placement-status invalid'
          }
          role="status"
        >
          {statusMessage}
        </span>
      </div>

      <div className="build-menu-content">
        <div className="facility-cards">
          {BUILD_MENU_ITEMS.map((definitionId) => {
            const definition = FACILITY_DEFINITIONS[definitionId]
            const selected = activeDefinitionId === definitionId
            return (
              <button
                className={selected ? 'facility-card selected' : 'facility-card'}
                type="button"
                aria-pressed={selected}
                disabled={coins < definition.buildCost && !selected}
                key={definitionId}
                onClick={() => onSelectFacility(definitionId)}
              >
                <span className="facility-icon" aria-hidden="true">
                  {definition.type === 'carousel' ? '🎠' : '🪑'}
                </span>
                <span>
                  <strong>{definition.name}</strong>
                  <small>🪙 {definition.buildCost}</small>
                </span>
              </button>
            )
          })}
        </div>

        {activeDefinitionId && (
          <div className="build-actions">
            <button type="button" onClick={onRotate}>
              ↻ 旋转 {rotation}°
            </button>
            <button className="cancel-button" type="button" onClick={onCancel}>
              取消建造
            </button>
          </div>
        )}
        {!activeDefinitionId && (
          <div className="build-actions">
            <button type="button" disabled={!canUndoBuild} onClick={onUndo}>
              ↶ 撤销上次建造
            </button>
          </div>
        )}
      </div>
      {actionMessage && (
        <div className="park-action-message" aria-live="polite">
          {actionMessage}
        </div>
      )}
    </section>
  )
}
