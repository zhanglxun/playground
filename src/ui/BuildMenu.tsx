import { FACILITY_DEFINITIONS, type AvailableFacilityDefinitionId } from '../data/facilities'
import { useGameStore } from '../store/gameStore'

interface BuildMenuProps {
  onCancel: () => void
  onRotate: () => void
  onSelectFacility: (definitionId: AvailableFacilityDefinitionId) => void
  onSelectRoad: () => void
  onRemoveRoad: () => void
  onUndo: () => void
}

const BUILD_MENU_ITEMS: AvailableFacilityDefinitionId[] = [
  'carousel',
  'bench',
  'ice-cream-shop',
  'toilet',
  'trash-bin',
  'ferris-wheel',
  'roller-coaster',
  'drop-tower',
  'water-ride',
  'observation-tower',
  'harbour-cafe',
]

const FACILITY_ICONS: Record<AvailableFacilityDefinitionId, string> = {
  carousel: '🎠',
  bench: '🪑',
  'ice-cream-shop': '🍦',
  toilet: '🚻',
  'trash-bin': '🗑️',
  'ferris-wheel': '🎡',
  'roller-coaster': '🎢',
  'drop-tower': '⬆️',
  'water-ride': '🌊',
  'observation-tower': '🗼',
  'harbour-cafe': '☕',
}

const FAILURE_MESSAGES = {
  'out-of-bounds': '设施超出了地图边界',
  'not-buildable': '这里不是可建造区域',
  occupied: '这里已经有其他设施',
} as const

export function BuildMenu({
  onCancel,
  onRotate,
  onSelectFacility,
  onSelectRoad,
  onRemoveRoad,
  onUndo,
}: BuildMenuProps) {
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
    roadModeActive,
    roadPreviewCost,
    roadPreviewValid,
    missions,
  } = useGameStore()

  const statusMessage = (() => {
    if (roadModeActive) {
      if (roadPreviewValid === false) return '道路不能穿过设施或不可建造区域'
      if (roadPreviewValid) return `松开鼠标铺设道路 · 🪙 ${roadPreviewCost}`
      return '在地图上按住并拖动鼠标铺设道路。'
    }
    if (!activeDefinitionId) return '选择设施或道路，开始规划你的乐园。'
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
            {roadModeActive
              ? '铺设步行道路'
              : movingFacilityId
                ? '移动已建设施'
                : activeDefinitionId
                  ? '选择建造位置'
                  : '建设你的乐园'}
          </strong>
        </div>
        <span
          className={
            roadModeActive
              ? roadPreviewValid === null
                ? 'placement-status'
                : roadPreviewValid
                  ? 'placement-status valid'
                  : 'placement-status invalid'
              : isValid === null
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
            const unlocked = missions.unlockedFacilityIds.includes(definitionId)
            return (
              <button
                className={selected ? 'facility-card selected' : 'facility-card'}
                type="button"
                aria-pressed={selected}
                disabled={
                  !missions.freeBuildUnlocked &&
                  (!unlocked || (coins < definition.buildCost && !selected))
                }
                key={definitionId}
                onClick={() => onSelectFacility(definitionId)}
              >
                <span className="facility-icon" aria-hidden="true">
                  {FACILITY_ICONS[definitionId]}
                </span>
                <span>
                  <strong>{definition.name}</strong>
                  <small>
                    {missions.freeBuildUnlocked
                      ? '✨ 自由建造'
                      : unlocked
                        ? `🪙 ${definition.buildCost}`
                        : '🔒 完成游客任务解锁'}
                  </small>
                </span>
              </button>
            )
          })}
          <button
            className={
              roadModeActive ? 'facility-card selected road-card' : 'facility-card road-card'
            }
            type="button"
            aria-pressed={roadModeActive}
            disabled={!missions.freeBuildUnlocked && coins < 2 && !roadModeActive}
            onClick={onSelectRoad}
          >
            <span className="facility-icon" aria-hidden="true">
              🛤️
            </span>
            <span>
              <strong>步行道路</strong>
              <small>🪙 2 / 格</small>
            </span>
          </button>
          <button className="facility-card road-card" type="button" onClick={onRemoveRoad}>
            <span className="facility-icon" aria-hidden="true">
              🚧
            </span>
            <span>
              <strong>拆除道路</strong>
              <small>返还 🪙 1 / 格</small>
            </span>
          </button>
        </div>

        {(activeDefinitionId || roadModeActive) && (
          <div className="build-actions">
            {activeDefinitionId && (
              <button type="button" onClick={onRotate}>
                ↻ 旋转 {rotation}°
              </button>
            )}
            <button className="cancel-button" type="button" onClick={onCancel}>
              取消
            </button>
          </div>
        )}
        {!activeDefinitionId && !roadModeActive && (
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
