import {
  createFacilityInstance,
  getFacilityEntranceCoordinate,
  getFacilityOccupiedCells,
  validateFacilityDefinition,
} from '../domain/facilities/Facility'
import { MapGrid } from '../domain/world/MapGrid'
import { MapOccupancy } from '../domain/world/MapOccupancy'
import { validateMissionDefinitions } from '../domain/missions/TutorialMissionSystem'
import type { ThemePack } from './types'
import { validateThemeExtensionDefinitions } from './validateThemeExtensions'
import { validateDecorationDefinition } from '../domain/decorations/Decoration'

export function validateThemePack(theme: ThemePack): void {
  if (!theme.id.trim()) throw new Error('主题必须包含 id')
  if (!Number.isInteger(theme.version) || theme.version < 1) throw new Error('主题版本必须是正整数')
  if (!theme.branding.cityName.trim() || !theme.branding.gameTitle.trim()) {
    throw new Error(`主题 ${theme.id} 缺少品牌名称`)
  }
  if (!theme.branding.sceneAriaLabel.trim() || !theme.branding.tutorialCompleteMessage.trim()) {
    throw new Error(`主题 ${theme.id} 缺少界面文案`)
  }

  const grid = new MapGrid(theme.world.mapGrid)
  validateEnvironment(theme)
  validateCamera(theme)
  validateSaveMigrations(theme)
  validateScene(theme, grid)
  validateThemeExtensionDefinitions(theme.id, theme.scene, theme.extensions ?? [])
  if (!grid.isBuildable(theme.world.entrance)) throw new Error(`主题 ${theme.id} 的入口不可建造`)

  const supportedModelKeys = new Set(theme.models.facilityModelKeys)
  const definitions = theme.facilities.definitions
  for (const [definitionId, definition] of Object.entries(definitions)) {
    if (definition.id !== definitionId) {
      throw new Error(`主题 ${theme.id} 的设施键 ${definitionId} 与定义 id 不一致`)
    }
    validateFacilityDefinition(definition)
    if (!definition.modelKey.trim()) throw new Error(`设施 ${definitionId} 缺少模型键`)
    if (!supportedModelKeys.has(definition.modelKey)) {
      throw new Error(`设施 ${definitionId} 引用了未注册模型 ${definition.modelKey}`)
    }
  }

  const menuFacilityIds = new Set<string>()
  const categoryIds = new Set<string>()
  for (const category of theme.facilities.categories) {
    if (
      !category.id.trim() ||
      categoryIds.has(category.id) ||
      !category.label.trim() ||
      !category.icon.trim() ||
      !Number.isFinite(category.order)
    ) {
      throw new Error(`主题 ${theme.id} 的设施分类配置无效`)
    }
    categoryIds.add(category.id)
  }
  for (const item of theme.facilities.menuItems) {
    if (!definitions[item.definitionId]) {
      throw new Error(`主题 ${theme.id} 的建造菜单引用了未知设施 ${item.definitionId}`)
    }
    if (
      menuFacilityIds.has(item.definitionId) ||
      !item.icon.trim() ||
      !Number.isFinite(item.order)
    ) {
      throw new Error(`主题 ${theme.id} 的建造菜单配置无效`)
    }
    menuFacilityIds.add(item.definitionId)
    const menuCategory = theme.facilities.presentations[item.definitionId]?.menuCategory
    if (
      !categoryIds.has(definitions[item.definitionId]!.category) ||
      (menuCategory && !categoryIds.has(menuCategory))
    ) {
      throw new Error(`主题 ${theme.id} 的设施 ${item.definitionId} 引用了未知分类`)
    }
  }

  validateMissionDefinitions(theme.missions.definitions)
  for (const definitionId of theme.missions.referencedFacilityIds) {
    if (!definitions[definitionId]) {
      throw new Error(`主题 ${theme.id} 的任务引用了未知设施 ${definitionId}`)
    }
  }
  const missionFacilityIds = new Set(
    theme.missions.definitions.flatMap((mission) => [
      ...(mission.reward.unlockFacilityIds ?? []),
      ...mission.objectives.flatMap(({ metric }) => {
        const match = /^facility:(?:built|connected|used):(.+)$/.exec(metric)
        return match?.[1] ? [match[1]] : []
      }),
    ]),
  )
  for (const definitionId of missionFacilityIds) {
    if (!definitions[definitionId]) {
      throw new Error(`主题 ${theme.id} 的任务引用了未知设施 ${definitionId}`)
    }
  }

  for (const [eventType, event] of Object.entries(theme.events)) {
    if (event.id !== eventType)
      throw new Error(`主题 ${theme.id} 的事件键 ${eventType} 与定义 id 不一致`)
    if (!event.name.trim() || !event.activeLabel.trim()) {
      throw new Error(`主题 ${theme.id} 的事件 ${eventType} 缺少文案`)
    }
    if (
      !Number.isFinite(event.effects.visitorTargetBonus ?? 0) ||
      !Number.isFinite(event.effects.walkingSpeedMultiplier ?? 1) ||
      (event.effects.walkingSpeedMultiplier ?? 1) <= 0
    ) {
      throw new Error(`主题 ${theme.id} 的事件 ${eventType} 效果无效`)
    }
  }

  validateInitialState(theme, grid)
  validateContent(theme)
}

function validateContent(theme: ThemePack): void {
  if (!theme.content) return
  const zoneIds = new Set<string>()
  const decorationModelKeys = new Set(theme.models.decorationModelKeys ?? [])
  for (const extension of theme.extensions ?? []) {
    if (
      extension.kind === 'animal-population' &&
      extension.habitatDecorationId &&
      !theme.content.decorations[extension.habitatDecorationId]
    ) {
      throw new Error(
        `主题 ${theme.id} 的动物群 ${extension.id} 引用了未知栖息地装饰 ${extension.habitatDecorationId}`,
      )
    }
  }
  for (const zone of theme.content.zonePacks) {
    if (!zone.id.trim() || !zone.name.trim() || zoneIds.has(zone.id))
      throw new Error(`主题 ${theme.id} 的主题区配置无效`)
    if (zone.scope !== 'universal' && zone.scope !== theme.id)
      throw new Error(`主题区 ${zone.id} 的作用域无效`)
    if (
      !Number.isInteger(zone.zoneDetection.minCount) ||
      zone.zoneDetection.minCount < 1 ||
      ![4, 8].includes(zone.zoneDetection.adjacency)
    )
      throw new Error(`主题区 ${zone.id} 的成区参数无效`)
    zoneIds.add(zone.id)
  }
  for (const [id, definition] of Object.entries(theme.content.decorations)) {
    if (id !== definition.id) throw new Error(`装饰键 ${id} 与定义 id 不一致`)
    validateDecorationDefinition(definition)
    if (!decorationModelKeys.has(definition.modelKey))
      throw new Error(`装饰 ${id} 引用了未注册模型 ${definition.modelKey}`)
    if (definition.zonePackId && !zoneIds.has(definition.zonePackId))
      throw new Error(`装饰 ${id} 引用了未知主题区`)
  }
  for (const zone of theme.content.zonePacks) {
    for (const id of zone.decorations)
      if (!theme.content.decorations[id]) throw new Error(`主题区 ${zone.id} 引用了未知装饰 ${id}`)
    for (const id of zone.facilitySkins)
      if (!theme.content.facilitySkins[id])
        throw new Error(`主题区 ${zone.id} 引用了未知皮肤 ${id}`)
  }
  for (const [id, skin] of Object.entries(theme.content.facilitySkins)) {
    if (
      skin.id !== id ||
      (skin.zonePackId ? !zoneIds.has(skin.zonePackId) : skin.activation !== 'manual') ||
      !theme.facilities.definitions[skin.baseFacilityType] ||
      !theme.models.facilityModelKeys.includes(skin.modelKey)
    )
      throw new Error(`设施皮肤 ${id} 配置无效`)
  }
}

function validateSaveMigrations(theme: ThemePack): void {
  const fromVersions = new Set<number>()
  for (const migration of theme.saveMigrations ?? []) {
    if (
      !Number.isInteger(migration.fromVersion) ||
      !Number.isInteger(migration.toVersion) ||
      migration.fromVersion < 1 ||
      migration.toVersion <= migration.fromVersion ||
      migration.toVersion > theme.version ||
      fromVersions.has(migration.fromVersion)
    ) {
      throw new Error(`主题 ${theme.id} 的存档迁移链无效`)
    }
    fromVersions.add(migration.fromVersion)
  }
}

function validateEnvironment(theme: ThemePack): void {
  const { environment } = theme.world
  for (const [name, value] of Object.entries(environment)) {
    // `horizon` 是唯一的非数值项，单独校验；其余全是标量。
    if (name === 'horizon') continue
    if (!Number.isFinite(value)) throw new Error(`主题 ${theme.id} 的环境参数 ${name} 无效`)
  }
  if (environment.fogNear < 0 || environment.fogFar <= environment.fogNear) {
    throw new Error(`主题 ${theme.id} 的雾效范围无效`)
  }
  const { horizon } = environment
  if (horizon !== undefined) {
    if (!Number.isInteger(horizon.color) || horizon.color < 0 || horizon.color > 0xffffff) {
      throw new Error(`主题 ${theme.id} 的地平线底板颜色无效`)
    }
    if (horizon.y !== undefined && !Number.isFinite(horizon.y)) {
      throw new Error(`主题 ${theme.id} 的地平线底板高度无效`)
    }
  }
}

function validateCamera(theme: ThemePack): void {
  const { camera } = theme.world
  if (
    camera.boundary <= 0 ||
    camera.viewHeight <= 0 ||
    camera.minZoom <= 0 ||
    camera.maxZoom < camera.minZoom ||
    camera.minPolarAngleDegrees < 0 ||
    camera.maxPolarAngleDegrees > 90 ||
    camera.maxPolarAngleDegrees <= camera.minPolarAngleDegrees ||
    [...camera.initialPosition, ...camera.initialTarget].some((value) => !Number.isFinite(value)) ||
    (camera.initialZoom !== undefined &&
      (camera.initialZoom < camera.minZoom || camera.initialZoom > camera.maxZoom))
  ) {
    throw new Error(`主题 ${theme.id} 的相机参数无效`)
  }
}

function validateInitialState(theme: ThemePack, grid: MapGrid): void {
  const { initialState } = theme
  if (!Number.isInteger(initialState.layoutVersion) || initialState.layoutVersion < 1) {
    throw new Error(`主题 ${theme.id} 的初始布局版本无效`)
  }
  if (!Number.isFinite(initialState.coins) || initialState.coins < 0) {
    throw new Error(`主题 ${theme.id} 的初始金币无效`)
  }
  if (
    !Number.isFinite(initialState.cleanliness) ||
    initialState.cleanliness < 0 ||
    initialState.cleanliness > 100
  ) {
    throw new Error(`主题 ${theme.id} 的初始清洁度无效`)
  }

  const occupancy = new MapOccupancy(grid)
  const facilityIds = new Set<string>()
  const facilityEntrances = new Map<string, string>()
  let occupiedBuildableCells = 0
  for (const facility of initialState.facilities) {
    if (facilityIds.has(facility.id)) throw new Error(`主题 ${theme.id} 的预置设施 id 重复`)
    facilityIds.add(facility.id)
    const definition = theme.facilities.definitions[facility.definitionId]
    if (!definition)
      throw new Error(`预置设施 ${facility.id} 引用了未知设施 ${facility.definitionId}`)
    if (typeof facility.movable !== 'boolean' || typeof facility.demolishable !== 'boolean') {
      throw new Error(`预置设施 ${facility.id} 缺少移动或拆除策略`)
    }
    const instance = createFacilityInstance(
      facility.id,
      definition,
      facility.gridPosition,
      facility.rotation,
    )
    occupancy.occupyFacility(instance, definition)
    occupiedBuildableCells += getFacilityOccupiedCells(instance, definition).length
    const entrance = getFacilityEntranceCoordinate(instance, definition)
    facilityEntrances.set(facility.id, `${entrance.x}:${entrance.y}`)
  }
  for (const decoration of initialState.decorations ?? []) {
    const definition = theme.content?.decorations[decoration.definitionId]
    if (!definition) throw new Error(`预置装饰 ${decoration.id} 引用了未知装饰`)
    occupancy.occupyDecoration(decoration, definition)
    occupiedBuildableCells += definition.footprint.width * definition.footprint.height
  }

  const roadKeys = new Set<string>()
  for (const road of initialState.roads) {
    const key = `${road.x}:${road.y}`
    if (roadKeys.has(key)) throw new Error(`主题 ${theme.id} 的初始道路坐标重复: ${key}`)
    roadKeys.add(key)
    const placement = occupancy.checkPlacement([road])
    if (!placement.valid) throw new Error(`主题 ${theme.id} 的初始道路无效: ${key}`)
    occupancy.occupy(`initial-road:${key}`, [road], 'road')
  }
  const entranceKey = `${theme.world.entrance.x}:${theme.world.entrance.y}`
  if (!roadKeys.has(entranceKey)) throw new Error(`主题 ${theme.id} 的初始道路必须包含入口`)
  validateRoadConnectivity(theme.id, entranceKey, roadKeys)

  const sceneTargetIds = new Set([
    ...theme.scene.landmarks.map(({ id }) => id),
    ...theme.scene.ambientElements.map(({ id }) => id),
    ...initialState.facilities.map(({ id }) => id),
  ])
  if (!sceneTargetIds.has(initialState.cameraFocusTargetId)) {
    throw new Error(`主题 ${theme.id} 的初始镜头引用了未知目标`)
  }
  if (!sceneTargetIds.has(initialState.guide.targetId)) {
    throw new Error(`主题 ${theme.id} 的引导引用了未知目标`)
  }
  const guideRoadKey = `${initialState.guide.approachRoad.x}:${initialState.guide.approachRoad.y}`
  if (!roadKeys.has(guideRoadKey)) throw new Error(`主题 ${theme.id} 的引导点没有初始道路`)
  const guideSceneTarget = [...theme.scene.landmarks, ...theme.scene.ambientElements].find(
    ({ id }) => id === initialState.guide.targetId,
  )
  if (
    guideSceneTarget?.interactionAnchor &&
    `${guideSceneTarget.interactionAnchor.x}:${guideSceneTarget.interactionAnchor.y}` !==
      guideRoadKey
  ) {
    throw new Error(`主题 ${theme.id} 的引导目标与引导道路不一致`)
  }
  const facilityEntrance = facilityEntrances.get(initialState.guide.targetId)
  if (facilityEntrance && facilityEntrance !== guideRoadKey) {
    throw new Error(`主题 ${theme.id} 的预置引导设施入口与引导道路不一致`)
  }

  if (
    !Number.isFinite(initialState.minimumBuildableRatio) ||
    initialState.minimumBuildableRatio <= 0 ||
    initialState.minimumBuildableRatio > 1
  ) {
    throw new Error(`主题 ${theme.id} 的建设留白比例无效`)
  }
  const totalBuildableCells = grid.countBuildableCells()
  const remainingBuildableCells = totalBuildableCells - occupiedBuildableCells - roadKeys.size
  if (remainingBuildableCells / totalBuildableCells < initialState.minimumBuildableRatio) {
    throw new Error(`主题 ${theme.id} 的玩家建设留白不足`)
  }
}

function validateScene(theme: ThemePack, grid: MapGrid): void {
  if (theme.scene.landmarks.length === 0) throw new Error(`主题 ${theme.id} 至少需要一个地标`)
  if (theme.scene.ambientElements.length === 0) throw new Error(`主题 ${theme.id} 缺少基础环境元素`)

  const sceneIds = new Set<string>()
  for (const item of [...theme.scene.landmarks, ...theme.scene.ambientElements]) {
    if (!item.id.trim() || !item.name.trim()) throw new Error(`主题 ${theme.id} 的场景元素无效`)
    if (sceneIds.has(item.id)) throw new Error(`主题 ${theme.id} 的场景元素 id 重复`)
    sceneIds.add(item.id)
    if (item.interactionAnchor && !grid.isBuildable(item.interactionAnchor)) {
      throw new Error(`主题 ${theme.id} 的场景交互锚点不可达: ${item.id}`)
    }
  }

  const protectedZoneIds = new Set<string>()
  for (const zone of theme.scene.protectedZones) {
    if (!zone.id.trim() || zone.cells.length === 0) throw new Error(`主题 ${theme.id} 的保护区无效`)
    if (protectedZoneIds.has(zone.id)) throw new Error(`主题 ${theme.id} 的保护区 id 重复`)
    protectedZoneIds.add(zone.id)
    const cellKeys = new Set<string>()
    for (const cell of zone.cells) {
      if (!grid.isInBounds(cell) || grid.getTerrain(cell) !== 'protected') {
        throw new Error(`主题 ${theme.id} 的保护区没有映射为保护地形`)
      }
      const key = `${cell.x}:${cell.y}`
      if (cellKeys.has(key)) throw new Error(`主题 ${theme.id} 的保护区坐标重复`)
      cellKeys.add(key)
    }
  }
  // 地标的语义（scene.landmarks）与摆放（world.landmarks）分居两处，靠 id 关联；
  // 这里强制两边一一对应，否则"漏配一个坐标"会静默退化成地标不显示或锚点缺失。
  const placementIds = new Set<string>()
  for (const placement of theme.world.landmarks) {
    if (placementIds.has(placement.id)) {
      throw new Error(`主题 ${theme.id} 的地标摆放 id 重复: ${placement.id}`)
    }
    placementIds.add(placement.id)
    if (
      placement.position.some((value) => !Number.isFinite(value)) ||
      (placement.rotationY !== undefined && !Number.isFinite(placement.rotationY)) ||
      (placement.scale !== undefined && !(placement.scale > 0))
    ) {
      throw new Error(`主题 ${theme.id} 的地标摆放 ${placement.id} 配置无效`)
    }
  }
  for (const landmark of theme.scene.landmarks) {
    if (
      !placementIds.has(landmark.id) ||
      (landmark.protectedZoneId && !protectedZoneIds.has(landmark.protectedZoneId))
    ) {
      throw new Error(`主题 ${theme.id} 的地标 ${landmark.id} 配置无效`)
    }
  }
  for (const placement of theme.world.landmarks) {
    if (!theme.scene.landmarks.some(({ id }) => id === placement.id)) {
      throw new Error(`主题 ${theme.id} 的地标摆放 ${placement.id} 没有对应的地标定义`)
    }
  }
}

function validateRoadConnectivity(
  themeId: string,
  entranceKey: string,
  roadKeys: Set<string>,
): void {
  const visited = new Set([entranceKey])
  const pending = [entranceKey]
  while (pending.length > 0) {
    const current = pending.shift()!
    const [xText, yText] = current.split(':')
    const x = Number(xText)
    const y = Number(yText)
    for (const neighbor of [`${x + 1}:${y}`, `${x - 1}:${y}`, `${x}:${y + 1}`, `${x}:${y - 1}`]) {
      if (!roadKeys.has(neighbor) || visited.has(neighbor)) continue
      visited.add(neighbor)
      pending.push(neighbor)
    }
  }
  if (visited.size !== roadKeys.size) throw new Error(`主题 ${themeId} 的初始道路必须与入口连通`)
}
