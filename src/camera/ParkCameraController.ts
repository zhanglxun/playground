import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { WORLD_CONFIG } from '../config/worldConfig'

const VIEW_HEIGHT = 76

export class ParkCameraController {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400)
  private readonly controls: OrbitControls

  constructor(domElement: HTMLElement) {
    this.camera.position.set(74, 70, 74)
    this.camera.zoom = 1

    this.controls = new OrbitControls(this.camera, domElement)
    this.controls.target.set(0, 0, 0)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = true
    this.controls.screenSpacePanning = false
    this.controls.minPolarAngle = THREE.MathUtils.degToRad(28)
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(70)
    this.controls.minZoom = 0.7
    this.controls.maxZoom = 2.5
    this.controls.mouseButtons.LEFT = THREE.MOUSE.PAN
    this.controls.mouseButtons.MIDDLE = THREE.MOUSE.ROTATE
    this.controls.mouseButtons.RIGHT = THREE.MOUSE.PAN
    this.controls.touches.ONE = THREE.TOUCH.PAN
    this.controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
    this.controls.addEventListener('change', this.clampTarget)
    this.controls.update()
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

  dispose(): void {
    this.controls.removeEventListener('change', this.clampTarget)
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
}
