import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import type { WorldCameraDefinition } from '../themes/types'
import { smoothFollowPosition } from './followSmoothing'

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
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400)
  private readonly controls: OrbitControls
  private readyForInteraction = false
  private lastZoom = 1
  private lastPosition = new THREE.Vector3()
  private followGetter: FollowTargetPositionGetter | null = null
  private readonly followSmoothedTarget = new THREE.Vector3()

  constructor(
    domElement: HTMLElement,
    private readonly config: Readonly<WorldCameraDefinition>,
    private readonly interaction: ParkCameraInteractionCallbacks = {},
  ) {
    this.camera.position.set(...config.initialPosition)
    this.camera.zoom = 1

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
    this.controls.mouseButtons.LEFT = THREE.MOUSE.PAN
    this.controls.mouseButtons.MIDDLE = THREE.MOUSE.ROTATE
    this.controls.mouseButtons.RIGHT = THREE.MOUSE.PAN
    this.controls.touches.ONE = THREE.TOUCH.PAN
    this.controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
    this.controls.addEventListener('change', this.clampTarget)
    this.controls.addEventListener('change', this.reportInteraction)
    this.controls.update()
    this.lastZoom = this.camera.zoom
    this.lastPosition.copy(this.camera.position)
    this.readyForInteraction = true
  }

  update(deltaSeconds = 0): void {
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
    this.stopFollow()
    this.camera.position.set(...this.config.initialPosition)
    this.camera.zoom = 1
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

  setInputEnabled(enabled: boolean): void {
    this.controls.enabled = enabled
  }

  dispose(): void {
    this.controls.removeEventListener('change', this.clampTarget)
    this.controls.removeEventListener('change', this.reportInteraction)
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
