import { useState } from 'react'

import { FACILITY_DEFINITIONS, type AvailableFacilityDefinitionId } from '../data/facilities'
import { useGameStore } from '../store/gameStore'

type MenuCategory = 'all' | 'ride' | 'shop' | 'public-facility' | 'road'

const CATEGORY_TABS: Array<{ key: MenuCategory; label: string; icon: string }> = [
  { key: 'all', label: '全部', icon: '✨' },
  { key: 'ride', label: '游乐设施', icon: '🎡' },
  { key: 'shop', label: '商店', icon: '🍦' },
  { key: 'public-facility', label: '公共设施', icon: '🚻' },
  { key: 'road', label: '道路', icon: '🛤️' },
]

interface BuildMenuProps {
  open: boolean
  onClose: () => void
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
  open,
  onClose,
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
  const [activeCategory, setActiveCategory] = useState<MenuCategory>('all')

  const showFacilities = activeCategory !== 'road'
  const showRoadTools = activeCategory === 'all' || activeCategory === 'road'
  const visibleFacilityIds = showFacilities
    ? BUILD_MENU_ITEMS.filter(
        (definitionId) =>
          activeCategory === 'all' ||
          FACILITY_DEFINITIONS[definitionId].category === activeCategory,
      )
    : []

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
    <section className={open ? 'build-drawer open' : 'build-drawer'} aria-label="建造菜单">
      <div className="build-drawer-inner" inert={!open}>
        <div className="build-drawer-header">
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
          <button className="icon-button" type="button" aria-label="收起建造菜单" onClick={onClose}>
            ×
          </button>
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

        <div className="menu-category-tabs" role="tablist" aria-label="设施分类">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeCategory === tab.key}
              className={
                activeCategory === tab.key ? 'menu-category-tab active' : 'menu-category-tab'
              }
              onClick={() => setActiveCategory(tab.key)}
            >
              <span aria-hidden="true">{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </div>
        <div className="facility-cards">
          {visibleFacilityIds.map((definitionId) => {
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
                onClick={() => {
                  onSelectFacility(definitionId)
                  onClose()
                }}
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
          {showRoadTools && (
            <>
              <button
                className={
                  roadModeActive ? 'facility-card selected road-card' : 'facility-card road-card'
                }
                type="button"
                aria-pressed={roadModeActive}
                disabled={!missions.freeBuildUnlocked && coins < 2 && !roadModeActive}
                onClick={() => {
                  onSelectRoad()
                  onClose()
                }}
              >
                <span className="facility-icon" aria-hidden="true">
                  🛤️
                </span>
                <span>
                  <strong>步行道路</strong>
                  <small>🪙 2 / 格</small>
                </span>
              </button>
              <button
                className="facility-card road-card"
                type="button"
                onClick={() => {
                  onRemoveRoad()
                  onClose()
                }}
              >
                <span className="facility-icon" aria-hidden="true">
                  🚧
                </span>
                <span>
                  <strong>拆除道路</strong>
                  <small>返还 🪙 1 / 格</small>
                </span>
              </button>
            </>
          )}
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
