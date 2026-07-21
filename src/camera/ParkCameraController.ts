import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { WORLD_CONFIG } from '../config/worldConfig'

const VIEW_HEIGHT = 76

export interface ParkCameraInteractionCallbacks {
  onMove?: () => void
  onZoom?: () => void
}

export class ParkCameraController {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400)
  private readonly controls: OrbitControls
  private readyForInteraction = false
  private lastZoom = 1
  private lastPosition = new THREE.Vector3()

  constructor(
    domElement: HTMLElement,
    private readonly interaction: ParkCameraInteractionCallbacks = {},
  ) {
    this.camera.position.set(74, 70, 74)
    this.camera.zoom = 1

    this.controls = new OrbitControls(this.camera, domElement)
    this.controls.target.set(0, 0, 0)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = true
    this.controls.screenSpacePanning = false
    this.controls.minPolarAngle = THREE.MathUtils.degToRad(28)
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(80)
    this.controls.minZoom = 0.7
    this.controls.maxZoom = 4.5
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

  update(): void {
    this.controls.update()
  }

  resize(width: number, height: number): void {
    const aspect = width / Math.max(height, 1)
    this.camera.left = (-VIEW_HEIGHT * aspect) / 2
    this.camera.right = (VIEW_HEIGHT * aspect) / 2
    this.camera.top = VIEW_HEIGHT / 2
    this.camera.bottom = -VIEW_HEIGHT / 2
    this.camera.updateProjectionMatrix()
  }

  reset(): void {
    this.camera.position.set(74, 70, 74)
    this.camera.zoom = 1
    this.camera.updateProjectionMatrix()
    this.controls.target.set(0, 0, 0)
    this.controls.update()
  }

  getPosition(): THREE.Vector3 {
    return this.camera.position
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
    const { cameraBoundary } = WORLD_CONFIG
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
