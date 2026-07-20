import { ParkCameraController } from '../camera/ParkCameraController'
import { createDefaultMapGrid } from '../domain/world/createDefaultMapGrid'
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
  private readonly sceneManager: SceneManager
  private readonly cameraController: ParkCameraController
  private readonly loop: GameLoop
  private elapsedSinceDebugUpdate = 0
  private frameCountSinceDebugUpdate = 0
  private disposed = false

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.sceneManager = new SceneManager(canvas, this.mapGrid)
    this.cameraController = new ParkCameraController(canvas)
    this.loop = new GameLoop(this.clock, {
      fixedUpdate: () => this.fixedUpdate(),
      render: (_alpha, realDeltaSeconds) => this.render(realDeltaSeconds),
    })

    window.addEventListener('resize', this.resize)
    this.resize()
    this.publishClock()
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

  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    this.loop.stop()
    window.removeEventListener('resize', this.resize)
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
