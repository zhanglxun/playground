import { useEffect, useRef, useState } from 'react'
import { PLACEMENT_FAILURE_MESSAGES as FAILURE_MESSAGES } from './placementMessages'

import { ROAD_STYLES, type RoadStyleId } from '../domain/world/RoadStyle'
import { useGameStore } from '../store/gameStore'
import type { ThemeFacilityCatalog } from '../themes/createThemeFacilityCatalog'
import type { ThemeContent } from '../themes/types'

interface BuildMenuProps {
  catalog: ThemeFacilityCatalog
  content?: ThemeContent
  open: boolean
  onClose: () => void
  onCancel: () => void
  onRotate: () => void
  onSelectFacility: (definitionId: string) => void
  onSelectDecoration: (definitionId: string) => void
  onSelectRoad: (styleId: RoadStyleId) => void
  onRemoveRoad: () => void
  onUndo: () => void
}

export function BuildMenu({
  catalog,
  content,
  open,
  onClose,
  onCancel,
  onRotate,
  onSelectFacility,
  onSelectDecoration,
  onSelectRoad,
  onRemoveRoad,
  onUndo,
}: BuildMenuProps) {
  const {
    actionMessage,
    activeDefinitionId,
    activeDecorationDefinitionId,
    decorationAnchor,
    decorationFailureReason,
    decorationIsValid,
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
    roadStyleId,
    missions,
  } = useGameStore()
  const [activeCategory, setActiveCategory] = useState('all')
  const [activeZone, setActiveZone] = useState('all')
  const drawerRef = useRef<HTMLElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  /**
   * 点抽屉以外的地方收起抽屉。
   *
   * 两处例外：建造开关按钮自己负责开合（这里再关一次会和它的 onClick 打架，变成关了又开）；
   * 铺路模式下抽屉是有意保持打开的——它在显示铺设费用与校验状态，而铺路本身就是在地图上
   * 按住拖动，按这里的规则会一落笔就把抽屉收掉。
   */
  useEffect(() => {
    if (!open || roadModeActive) return
    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (drawerRef.current?.contains(target)) return
      if (
        target instanceof Element &&
        target.closest('[data-tutorial-target="build-drawer-toggle"]')
      )
        return
      onCloseRef.current()
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [open, roadModeActive])

  const activeCategoryDefinition = catalog.categories.find(({ id }) => id === activeCategory)
  const decorationCategory = activeCategory === 'decoration'
  const showFacilities = activeCategoryDefinition?.kind !== 'road' && !decorationCategory
  const showRoadTools = activeCategory === 'all' || activeCategoryDefinition?.kind === 'road'
  const visibleFacilityItems = showFacilities
    ? catalog.menuItems.filter(
        ({ definitionId }) =>
          activeCategory === 'all' ||
          (catalog.presentations[definitionId]?.menuCategory ??
            catalog.definitions[definitionId]?.category) === activeCategory,
      )
    : []

  const activeRoadStyle = ROAD_STYLES.find(({ id }) => id === roadStyleId) ?? ROAD_STYLES[0]!

  const statusMessage = (() => {
    if (roadModeActive) {
      if (roadPreviewValid === false) return '道路不能穿过设施或不可建造区域'
      if (roadPreviewValid) return `松开鼠标铺设${activeRoadStyle.label} · 🪙 ${roadPreviewCost}`
      return `在地图上按住并拖动鼠标铺设${activeRoadStyle.label}。`
    }
    if (!activeDefinitionId && !activeDecorationDefinitionId)
      return '选择设施、装饰或道路，开始规划你的乐园。'
    const previewValid = activeDecorationDefinitionId ? decorationIsValid : isValid
    const previewFailure = activeDecorationDefinitionId ? decorationFailureReason : failureReason
    const previewAnchor = activeDecorationDefinitionId ? decorationAnchor : anchor
    if (previewValid === null) return '移动鼠标到公园中预览位置。'
    if (!previewValid && previewFailure) return FAILURE_MESSAGES[previewFailure]
    if (previewAnchor) return `位置可用 · 网格 ${previewAnchor.x}, ${previewAnchor.y}`
    return '移动鼠标到公园中预览位置。'
  })()

  return (
    <>
      <section
        ref={drawerRef}
        className={open ? 'build-drawer open' : 'build-drawer'}
        aria-label="建造菜单"
      >
        <div className="build-drawer-inner" inert={!open}>
          <div className="build-drawer-header">
            <div>
              <span className="panel-label">建造模式</span>
              <strong>
                {roadModeActive
                  ? `铺设${activeRoadStyle.label}`
                  : movingFacilityId
                    ? '移动已建设施'
                    : activeDefinitionId || activeDecorationDefinitionId
                      ? '选择建造位置'
                      : '建设你的乐园'}
              </strong>
            </div>
            <button
              className="icon-button"
              type="button"
              aria-label="收起建造菜单"
              onClick={onClose}
            >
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
                : (activeDecorationDefinitionId ? decorationIsValid : isValid) === null
                  ? 'placement-status'
                  : activeDecorationDefinitionId
                    ? decorationIsValid
                      ? 'placement-status valid'
                      : 'placement-status invalid'
                    : isValid
                      ? 'placement-status valid'
                      : 'placement-status invalid'
            }
            role="status"
          >
            {statusMessage}
          </span>

          <div className="menu-category-tabs" role="tablist" aria-label="设施分类">
            {[
              { id: 'all', label: '全部', icon: '✨' },
              ...catalog.categories.map(({ id, label, icon }) => ({ id, label, icon })),
              ...(content ? [{ id: 'decoration', label: '装饰', icon: '🌿' }] : []),
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeCategory === tab.id}
                className={
                  activeCategory === tab.id ? 'menu-category-tab active' : 'menu-category-tab'
                }
                onClick={() => setActiveCategory(tab.id)}
              >
                <span aria-hidden="true">{tab.icon}</span>
                {tab.label}
              </button>
            ))}
          </div>
          {decorationCategory && content && (
            <div className="decoration-zone-filters" aria-label="主题区筛选">
              {[{ id: 'all', name: '全部装饰' }, ...content.zonePacks].map((zone) => (
                <button
                  type="button"
                  key={zone.id}
                  className={activeZone === zone.id ? 'active' : ''}
                  onClick={() => setActiveZone(zone.id)}
                >
                  {zone.name}
                </button>
              ))}
            </div>
          )}
          <div className="facility-cards">
            {decorationCategory &&
              content &&
              Object.values(content.decorations)
                .filter((item) => activeZone === 'all' || item.zonePackId === activeZone)
                .map((definition) => (
                  <button
                    className={
                      activeDecorationDefinitionId === definition.id
                        ? 'facility-card selected'
                        : 'facility-card'
                    }
                    type="button"
                    key={definition.id}
                    data-facility-id={definition.id}
                    disabled={coins < definition.buildCost && !missions.freeBuildUnlocked}
                    onClick={() => onSelectDecoration(definition.id)}
                  >
                    <span className="facility-icon" aria-hidden="true">
                      {definition.menuIcon}
                    </span>
                    <span>
                      <strong>{definition.name}</strong>
                      <small>
                        {missions.freeBuildUnlocked ? '✨ 自由建造' : `🪙 ${definition.buildCost}`}
                      </small>
                    </span>
                  </button>
                ))}
            {visibleFacilityItems.map(({ definitionId, icon }) => {
              const definition = catalog.definitions[definitionId]
              if (!definition) return null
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
                  data-facility-id={definitionId}
                  onClick={() => onSelectFacility(definitionId)}
                >
                  <span className="facility-icon" aria-hidden="true">
                    {icon}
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
                {ROAD_STYLES.map((style, index) => {
                  const active = roadModeActive && roadStyleId === style.id
                  return (
                    <button
                      className={
                        active ? 'facility-card selected road-card' : 'facility-card road-card'
                      }
                      key={style.id}
                      type="button"
                      aria-pressed={active}
                      /* 教程只认第一张卡片。教程步骤讲的是"铺一条路"，不是"选某一档
                         样式"，所以锚点跟着列表首项走，加档、改名都不会让教程指空。 */
                      data-tutorial-target={index === 0 ? 'road-tool' : undefined}
                      disabled={!missions.freeBuildUnlocked && coins < style.costPerCell && !active}
                      onClick={() => onSelectRoad(style.id)}
                    >
                      <span className="facility-icon" aria-hidden="true">
                        {style.icon}
                      </span>
                      <span>
                        <strong>{style.label}</strong>
                        <small>🪙 {style.costPerCell} / 格</small>
                        <small>{style.description}</small>
                      </span>
                    </button>
                  )
                })}
                <button className="facility-card road-card" type="button" onClick={onRemoveRoad}>
                  <span className="facility-icon" aria-hidden="true">
                    🚧
                  </span>
                  <span>
                    <strong>拆除道路</strong>
                    <small>按所拆样式返还金币</small>
                  </span>
                </button>
              </>
            )}
          </div>

          {(activeDefinitionId || activeDecorationDefinitionId || roadModeActive) && (
            <div className="build-actions">
              {(activeDefinitionId || activeDecorationDefinitionId) && (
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
      </section>
      {actionMessage && !activeDefinitionId && !activeDecorationDefinitionId && (
        <div className="park-action-message" aria-live="polite">
          {actionMessage}
        </div>
      )}
    </>
  )
}
