import { ParkCameraController } from '../camera/ParkCameraController'
import { FACILITY_DEFINITIONS, type AvailableFacilityDefinitionId } from '../data/facilities'
import { ParkBuildSystem, type BuildFailureReason } from '../domain/build/ParkBuildSystem'
import { createDefaultMapGrid } from '../domain/world/createDefaultMapGrid'
import { MapOccupancy } from '../domain/world/MapOccupancy'
import { BuildPreviewController, type BuildPreviewSnapshot } from '../input/BuildPreviewController'
import { PlacedFacilityRenderer } from '../rendering/facilities/PlacedFacilityRenderer'
import { SceneManager } from '../rendering/SceneManager'
import { useGameStore } from '../store/gameStore'
import { EventBus } from './EventBus'
import { GameClock, type GameSpeed } from './GameClock'
import type { GameEvents } from './gameEvents'
import { GameLoop } from './GameLoop'

export class Game {
  private readonly clock = new GameClock()
  private readonly events = new EventBus<GameEvents>()
  private readonly mapGrid = createDefaultMapGrid()
  private readonly mapOccupancy = new MapOccupancy(this.mapGrid)
  private readonly parkBuildSystem = new ParkBuildSystem(this.mapOccupancy, FACILITY_DEFINITIONS)
  private readonly sceneManager: SceneManager
  private readonly cameraController: ParkCameraController
  private readonly buildPreviewController: BuildPreviewController
  private readonly placedFacilityRenderer: PlacedFacilityRenderer
  private readonly loop: GameLoop
  private pointerDownPosition: { x: number; y: number } | null = null
  private hiddenMovingFacilityId: string | null = null
  private elapsedSinceDebugUpdate = 0
  private frameCountSinceDebugUpdate = 0
  private disposed = false

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.sceneManager = new SceneManager(canvas, this.mapGrid)
    this.cameraController = new ParkCameraController(canvas)
    this.placedFacilityRenderer = new PlacedFacilityRenderer(
      this.sceneManager.scene,
      this.mapGrid,
      FACILITY_DEFINITIONS,
    )
    this.buildPreviewController = new BuildPreviewController(
      canvas,
      this.cameraController.camera,
      this.mapGrid,
      this.mapOccupancy,
      this.sceneManager.scene,
      this.handleBuildPreviewChange,
    )
    this.loop = new GameLoop(this.clock, {
      fixedUpdate: () => this.fixedUpdate(),
      render: (_alpha, realDeltaSeconds) => this.render(realDeltaSeconds),
    })

    window.addEventListener('resize', this.resize)
    canvas.addEventListener('pointerdown', this.handlePointerDown)
    canvas.addEventListener('click', this.handleCanvasClick)
    this.resize()
    this.publishClock()
    this.publishParkBuildState()
    useGameStore.getState().setGridInfo(this.mapGrid.cellSize, this.mapGrid.countBuildableCells())
  }

  start(): void {
    this.loop.start()
    this.events.emit('game:started', undefined)
  }

  setPaused(paused: boolean): void {
    this.clock.setPaused(paused)
    this.publishClock()
  }

  setSpeed(speed: GameSpeed): void {
    this.clock.setSpeed(speed)
    this.publishClock()
  }

  resetCamera(): void {
    this.cameraController.reset()
  }

  setGridVisible(visible: boolean): void {
    this.sceneManager.setGridVisible(visible)
    useGameStore.getState().setGridVisible(visible)
  }

  startBuilding(definitionId: AvailableFacilityDefinitionId): void {
    this.cancelBuilding()
    this.selectFacility(null)
    this.buildPreviewController.start(FACILITY_DEFINITIONS[definitionId])
    this.setActionMessage('移动鼠标选择位置，点击公园完成建造。')
  }

  rotateBuildPreview(): void {
    this.buildPreviewController.rotate()
  }

  cancelBuilding(): void {
    this.buildPreviewController.cancel()
    this.setActionMessage(null)
  }

  undoLastBuild(): void {
    const result = this.parkBuildSystem.undoLastBuild()
    if (!result.success) {
      this.setActionMessage('当前没有可以撤销的建造。')
      return
    }

    if (useGameStore.getState().selectedFacilityId === result.value.facilityId) {
      this.selectFacility(null)
    }
    this.syncPlacedFacilities()
    this.setActionMessage(`已撤销建造，返还 ${result.value.refund} 金币。`)
  }

  selectFacility(facilityId: string | null): void {
    this.placedFacilityRenderer.setSelected(facilityId)
    useGameStore.getState().setSelectedFacility(facilityId)
  }

  startMovingFacility(facilityId: string): void {
    const facility = this.parkBuildSystem.getFacility(facilityId)
    if (!facility) return
    const definition = FACILITY_DEFINITIONS[facility.definitionId as AvailableFacilityDefinitionId]
    if (!definition) return

    this.cancelBuilding()
    this.hiddenMovingFacilityId = facilityId
    this.placedFacilityRenderer.setVisible(facilityId, false)
    this.buildPreviewController.start(definition, {
      movingFacilityId: facilityId,
      rotation: facility.rotation,
    })
    this.setActionMessage('选择新位置并点击确认；取消后设施会回到原位。')
  }

  demolishFacility(facilityId: string): void {
    if (this.hiddenMovingFacilityId === facilityId) this.cancelBuilding()

    const result = this.parkBuildSystem.demolish(facilityId)
    if (!result.success) {
      this.setActionMessage('设施已经不存在，无法拆除。')
      return
    }

    this.selectFacility(null)
    this.syncPlacedFacilities()
    this.setActionMessage(`设施已拆除，返还 ${result.value.refund} 金币。`)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    this.loop.stop()
    window.removeEventListener('resize', this.resize)
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown)
    this.canvas.removeEventListener('click', this.handleCanvasClick)
    this.buildPreviewController.dispose()
    this.placedFacilityRenderer.dispose()
    this.cameraController.dispose()
    this.sceneManager.dispose()
    this.events.emit('game:stopped', undefined)
    this.events.clear()
  }

  private fixedUpdate(): void {
    this.sceneManager.update(this.clock.getSnapshot().elapsedGameSeconds)
  }

  private render(realDeltaSeconds: number): void {
    this.cameraController.update()
    this.sceneManager.render(this.cameraController.camera)
    this.updateDebugState(realDeltaSeconds)
  }

  private readonly resize = (): void => {
    const width = Math.max(this.canvas.clientWidth, 1)
    const height = Math.max(this.canvas.clientHeight, 1)
    const pixelRatio = Math.min(window.devicePixelRatio, 2)

    this.sceneManager.resize(width, height, pixelRatio)
    this.cameraController.resize(width, height)
    this.events.emit('game:resized', { width, height, pixelRatio })
  }

  private publishClock(): void {
    const snapshot = this.clock.getSnapshot()
    useGameStore.getState().setClock(snapshot)
    this.events.emit('clock:changed', snapshot)
  }

  private readonly handleBuildPreviewChange = (snapshot: BuildPreviewSnapshot): void => {
    const isBuilding = snapshot.activeDefinitionId !== null
    this.sceneManager.setGridVisible(isBuilding)
    useGameStore.getState().setGridVisible(isBuilding)
    useGameStore.getState().setBuildPreview(snapshot)

    if (snapshot.activeDefinitionId === null && this.hiddenMovingFacilityId) {
      this.placedFacilityRenderer.setVisible(this.hiddenMovingFacilityId, true)
      this.hiddenMovingFacilityId = null
    }
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointerDownPosition = { x: event.clientX, y: event.clientY }
  }

  private readonly handleCanvasClick = (event: MouseEvent): void => {
    if (this.pointerDownPosition) {
      const movedDistance = Math.hypot(
        event.clientX - this.pointerDownPosition.x,
        event.clientY - this.pointerDownPosition.y,
      )
      this.pointerDownPosition = null
      if (movedDistance > 6) return
    }

    const preview = this.buildPreviewController.getSnapshot()
    if (preview.activeDefinitionId) {
      this.confirmBuildPreview(preview)
      return
    }

    const facilityId = this.placedFacilityRenderer.pickFacility(
      event,
      this.cameraController.camera,
      this.canvas,
    )
    this.selectFacility(facilityId)
    if (facilityId) this.setActionMessage('已选择设施，可以移动、旋转或拆除。')
  }

  private confirmBuildPreview(preview: BuildPreviewSnapshot): void {
    if (!preview.isValid || !preview.anchor || !preview.activeDefinitionId) {
      this.setActionMessage(this.getBuildFailureMessage(preview.failureReason ?? 'not-buildable'))
      return
    }

    const result = preview.movingFacilityId
      ? this.parkBuildSystem.move(preview.movingFacilityId, preview.anchor, preview.rotation)
      : this.parkBuildSystem.place(preview.activeDefinitionId, preview.anchor, preview.rotation)

    if (!result.success) {
      this.setActionMessage(this.getBuildFailureMessage(result.reason))
      this.buildPreviewController.refresh()
      return
    }

    this.syncPlacedFacilities()
    if (preview.movingFacilityId) {
      const movedId = preview.movingFacilityId
      this.buildPreviewController.cancel()
      this.selectFacility(movedId)
      this.setActionMessage('设施已移动到新位置。')
    } else {
      this.setActionMessage('建造成功！继续移动鼠标可以连续建造。')
      this.buildPreviewController.refresh()
    }
  }

  private syncPlacedFacilities(): void {
    const snapshot = this.parkBuildSystem.getSnapshot()
    this.placedFacilityRenderer.sync(snapshot.facilities)
    useGameStore.getState().setParkBuildState(snapshot.coins, snapshot.facilities, snapshot.canUndo)
  }

  private publishParkBuildState(): void {
    this.syncPlacedFacilities()
  }

  private setActionMessage(message: string | null): void {
    useGameStore.getState().setActionMessage(message)
  }

  private getBuildFailureMessage(reason: BuildFailureReason): string {
    const messages: Record<BuildFailureReason, string> = {
      'out-of-bounds': '设施超出了地图边界。',
      'not-buildable': '这里不是可建造区域。',
      occupied: '这里已经有其他设施。',
      'insufficient-funds': '金币不足，无法建造这个设施。',
      'facility-not-found': '设施已经不存在。',
      'definition-not-found': '找不到设施配置。',
    }
    return messages[reason]
  }

  private updateDebugState(realDeltaSeconds: number): void {
    this.elapsedSinceDebugUpdate += realDeltaSeconds
    this.frameCountSinceDebugUpdate += 1

    if (this.elapsedSinceDebugUpdate < 0.5) return

    const position = this.cameraController.getPosition()
    useGameStore.getState().setDebug({
      fps: Math.round(this.frameCountSinceDebugUpdate / this.elapsedSinceDebugUpdate),
      camera: { x: position.x, y: position.y, z: position.z },
    })
    useGameStore.getState().setClock(this.clock.getSnapshot())
    this.elapsedSinceDebugUpdate = 0
    this.frameCountSinceDebugUpdate = 0
  }
}
