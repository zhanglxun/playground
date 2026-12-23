import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import type { WorldCameraDefinition } from '../themes/types'
import { smoothFollowPosition } from './followSmoothing'
import { applyShot, createShotPath, type CameraShotPath } from './cameraShot'
import { restoreOrbitRadius } from './orbitRadius'

export interface ParkCameraInteractionCallbacks {
  onMove?: () => void
  onZoom?: () => void
  /** Called when a follow target's position getter starts returning null
   * (facility demolished, visitor left the park). See
   * docs/design/specs/相机跟随视角规范.md. */
  onFollowLost?: () => void
}

/** Returns the current world position of the follow target, or null once it
 * no longer exists. */
export type FollowTargetPositionGetter = () => THREE.Vector3 | null

export class ParkCameraController {
  // 大画幅海岛的初始机位距目标超过 400；固定远裁剪面会把整座岛切掉。
  // 与场景预览使用同一画幅比例，正式 Game 才能看到相同的地形与外海。
  readonly camera: THREE.OrthographicCamera
  private readonly controls: OrbitControls
  /**
   * 相机到目标的固定半径。正交相机沿视轴平移不改变成像，所以这个值只是个姿态基准，
   * 但它必须是**常量**——见 `clampTarget`。
   */
  private readonly orbitRadius: number
  private readyForInteraction = false
  private lastZoom = 1
  private lastPosition = new THREE.Vector3()
  private followGetter: FollowTargetPositionGetter | null = null
  private readonly followSmoothedTarget = new THREE.Vector3()
  private viewing = false
  /** 镜头演出：从此刻的机位缓动到指定机位；玩家一操作就放手。 */
  private shot: { path: CameraShotPath; elapsed: number; hold: number } | null = null

  constructor(
    domElement: HTMLElement,
    private readonly config: Readonly<WorldCameraDefinition>,
    private readonly interaction: ParkCameraInteractionCallbacks = {},
  ) {
    this.camera = new THREE.OrthographicCamera(
      -1,
      1,
      1,
      -1,
      0.1,
      Math.max(400, config.viewHeight * 4),
    )
    this.camera.position.set(...config.initialPosition)
    this.camera.zoom = config.initialZoom ?? 1
    this.orbitRadius = Math.max(
      1,
      this.camera.position.distanceTo(new THREE.Vector3(...config.initialTarget)),
    )

    this.controls = new OrbitControls(this.camera, domElement)
    this.controls.target.set(...config.initialTarget)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = true
    this.controls.screenSpacePanning = false
    this.controls.minPolarAngle = THREE.MathUtils.degToRad(config.minPolarAngleDegrees)
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(config.maxPolarAngleDegrees)
    this.controls.minZoom = config.minZoom
    this.controls.maxZoom = config.maxZoom
    this.controls.zoomToCursor = config.zoomToCursor ?? false
    this.applyControlScheme()
    this.controls.addEventListener('change', this.clampTarget)
    this.controls.addEventListener('change', this.reportInteraction)
    this.controls.addEventListener('start', this.releaseShot)
    this.controls.update()
    this.lastZoom = this.camera.zoom
    this.lastPosition.copy(this.camera.position)
    this.readyForInteraction = true
  }

  /**
   * 按当前缩放夹紧俯仰角，让视锥底边永远不沉到地平面以下。
   *
   * **为什么需要**：镜头是正交的，视锥是个**盒子**而不是棱锥。屏幕底边那条光线的起点
   * 是 `相机位置 − 半画幅 × 上方向`，它的高度是
   *
   *     y = R·cos(θ) − halfHeight·sin(θ)
   *
   * （θ 是极角，R 是相机到目标的距离）。一旦 y < 0，这条光线就从地平面**以下**出发、
   * 而且继续向下走——它永远碰不到任何水平面，画面下沿必然露出 `scene.background`。
   * 各主题原本都配 `maxPolarAngleDegrees: 80`，而按上式算出来的上限是 50°–68°，
   * 所以六个主题**全都**会露白，环礁最严重（半画幅 167，上限只有 50.5°）。
   *
   * 令 y ≥ 0 得 `θ ≤ atan(R / halfHeight)`。半画幅随缩放变化，所以这个上限必须每帧
   * 重算，不能写死在主题配置里——缩得越远，能压的角度越小。
   *
   * 与地平线底板（`HorizonBackdrop`）是**互补**关系，缺一不可：这里保证光线朝下打到
   * 地平面，底板保证那个落点上真的有东西——落点离目标 150 单位开外，早已超出各主题
   * 自己的地面范围。
   */
  private applyHorizonClamp(): void {
    const radius = this.camera.position.distanceTo(this.controls.target)
    const halfHeight = this.config.viewHeight / (2 * Math.max(this.camera.zoom, 0.01))
    const configuredMax = THREE.MathUtils.degToRad(this.config.maxPolarAngleDegrees)
    const horizonLimit = Math.atan2(radius, halfHeight)
    // 下限兜住 `minPolarAngle`：极端缩放下算出来的上限可能比最小俯仰还小，那样
    // OrbitControls 会拿到 max < min，镜头直接锁死。
    this.controls.maxPolarAngle = Math.max(
      this.controls.minPolarAngle,
      Math.min(configuredMax, horizonLimit),
    )
  }

  /**
   * 演一个镜头：保持当前朝向，只移动注视点、改缩放。跟随目标会先放下。
   * 玩家拖动、滚轮或点「重置视角」都会立刻中断它——演出不该抢走控制权。
   */
  playShot(shot: {
    target: readonly [number, number, number]
    zoom: number
    seconds: number
    hold: number
  }): void {
    this.stopFollow()
    this.shot = {
      path: createShotPath(this.camera, this.controls.target, {
        ...shot,
        zoom: THREE.MathUtils.clamp(shot.zoom, this.controls.minZoom, this.controls.maxZoom),
      }),
      hold: shot.hold,
      elapsed: 0,
    }
  }

  /** 提前收场：停在当前画面，镜头交还给玩家。 */
  endShot(): void {
    this.shot = null
  }

  isPlayingShot(): boolean {
    return this.shot !== null
  }

  private advanceShot(deltaSeconds: number): void {
    const shot = this.shot
    if (!shot) return
    shot.elapsed += deltaSeconds
    this.camera.zoom = applyShot(
      shot.path,
      shot.elapsed,
      this.camera.position,
      this.controls.target,
    )
    this.camera.updateProjectionMatrix()
    // 演出不是玩家动的镜头，别算进"移动过镜头"。
    this.lastZoom = this.camera.zoom
    this.lastPosition.copy(this.camera.position)
    if (shot.elapsed > shot.path.seconds + shot.hold) this.shot = null
  }

  private readonly releaseShot = (): void => {
    this.shot = null
  }

  update(deltaSeconds = 0): void {
    this.advanceShot(deltaSeconds)
    this.applyHorizonClamp()
    if (this.followGetter) {
      const desired = this.followGetter()
      if (!desired) {
        this.followGetter = null
        this.interaction.onFollowLost?.()
      } else {
        const previous = this.followSmoothedTarget.clone()
        this.followSmoothedTarget.copy(
          smoothFollowPosition(this.followSmoothedTarget, desired, deltaSeconds),
        )
        this.camera.position.add(this.followSmoothedTarget.clone().sub(previous))
        this.controls.target.copy(this.followSmoothedTarget)
      }
    }
    this.controls.update()
  }

  /**
   * Starts a damped follow of a moving world-space point (a visitor, a
   * ferris wheel cabin, a coaster train). Manual orbit/zoom stays active —
   * the camera keeps its current offset to the target as it moves. Returns
   * false without changing anything if the target has no position right
   * now. See docs/design/specs/相机跟随视角规范.md.
   */
  startFollow(getPosition: FollowTargetPositionGetter): boolean {
    const initial = getPosition()
    if (!initial) return false
    this.shot = null
    this.followGetter = getPosition
    // Ease from the camera's current look-at rather than snapping, so
    // switching targets (or entering follow for the first time) is smooth.
    this.followSmoothedTarget.copy(this.controls.target)
    return true
  }

  stopFollow(): void {
    this.followGetter = null
  }

  isFollowing(): boolean {
    return this.followGetter !== null
  }

  resize(width: number, height: number): void {
    const aspect = width / Math.max(height, 1)
    this.camera.left = (-this.config.viewHeight * aspect) / 2
    this.camera.right = (this.config.viewHeight * aspect) / 2
    this.camera.top = this.config.viewHeight / 2
    this.camera.bottom = -this.config.viewHeight / 2
    this.camera.updateProjectionMatrix()
  }

  reset(): void {
    this.shot = null
    this.stopFollow()
    this.camera.position.set(...this.config.initialPosition)
    this.camera.zoom = this.config.initialZoom ?? 1
    this.camera.updateProjectionMatrix()
    this.controls.target.set(...this.config.initialTarget)
    this.controls.update()
  }

  getPosition(): THREE.Vector3 {
    return this.camera.position
  }

  /** Ground point the camera is currently orbiting/panned to. A clone, since
   * callers (shadow/precipitation recentering) must not mutate live controls
   * state. */
  getTarget(): THREE.Vector3 {
    return this.controls.target.clone()
  }

  /**
   * 观赏模式：左键 / 单指改成环绕，右键仍是平移，并放宽一点最大缩放。
   * 仍是同一台正交相机——地平线夹紧、远景底板、雾都是按正交相机做的，换透视相机会让
   * 十几个主题的世界边缘一起露馅，见 `玩法深度与长线目标-评估方案.md` §5 的实施说明。
   */
  setViewingMode(viewing: boolean): void {
    if (this.viewing === viewing) return
    this.viewing = viewing
    this.applyControlScheme()
    this.controls.enabled = true
  }

  isViewing(): boolean {
    return this.viewing
  }

  private applyControlScheme(): void {
    const scheme = cameraControlScheme(this.viewing)
    this.controls.mouseButtons.LEFT = scheme.left
    this.controls.mouseButtons.MIDDLE = scheme.middle
    this.controls.mouseButtons.RIGHT = scheme.right
    this.controls.touches.ONE = scheme.oneFinger
    this.controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
    this.controls.maxZoom = this.config.maxZoom * scheme.maxZoomScale
    if (this.camera.zoom > this.controls.maxZoom) {
      this.camera.zoom = this.controls.maxZoom
      this.camera.updateProjectionMatrix()
    }
  }

  setInputEnabled(enabled: boolean): void {
    this.controls.enabled = enabled
  }

  dispose(): void {
    this.controls.removeEventListener('change', this.clampTarget)
    this.controls.removeEventListener('change', this.reportInteraction)
    this.controls.removeEventListener('start', this.releaseShot)
    this.controls.dispose()
  }

  private readonly clampTarget = (): void => {
    // While following, the target is driven every frame by the follow
    // logic in update() and may legitimately sit above ground level (a
    // drop-tower gondola, a ferris wheel cabin) — the ground-plane/boundary
    // clamp below is only correct for the free-roam camera.
    if (this.followGetter) return
    const cameraBoundary = this.config.boundary
    this.controls.target.x = THREE.MathUtils.clamp(
      this.controls.target.x,
      -cameraBoundary,
      cameraBoundary,
    )
    this.controls.target.y = 0
    this.controls.target.z = THREE.MathUtils.clamp(
      this.controls.target.z,
      -cameraBoundary,
      cameraBoundary,
    )
    // 半径塌缩会让镜头沉进地形，也会让 `applyHorizonClamp` 把俯仰锁死。见该函数注释。
    restoreOrbitRadius(this.camera.position, this.controls.target, this.orbitRadius)
  }

  private readonly reportInteraction = (): void => {
    if (!this.readyForInteraction) return
    if (Math.abs(this.camera.zoom - this.lastZoom) > 0.001) this.interaction.onZoom?.()
    if (this.camera.position.distanceToSquared(this.lastPosition) > 0.01)
      this.interaction.onMove?.()
    this.lastZoom = this.camera.zoom
    this.lastPosition.copy(this.camera.position)
  }
}

/** 建造（默认）与观赏两套操作映射。抽成纯函数便于测试。 */
export function cameraControlScheme(viewing: boolean): {
  left: THREE.MOUSE
  middle: THREE.MOUSE
  right: THREE.MOUSE
  oneFinger: THREE.TOUCH
  maxZoomScale: number
} {
  return viewing
    ? {
        left: THREE.MOUSE.ROTATE,
        middle: THREE.MOUSE.DOLLY,
        right: THREE.MOUSE.PAN,
        oneFinger: THREE.TOUCH.ROTATE,
        maxZoomScale: VIEWING_MAX_ZOOM_SCALE,
      }
    : {
        left: THREE.MOUSE.PAN,
        middle: THREE.MOUSE.ROTATE,
        right: THREE.MOUSE.PAN,
        oneFinger: THREE.TOUCH.PAN,
        maxZoomScale: 1,
      }
}

/** 观赏模式允许比建造时多拉近这么多倍，方便给单个设施取特写。 */
export const VIEWING_MAX_ZOOM_SCALE = 1.6
