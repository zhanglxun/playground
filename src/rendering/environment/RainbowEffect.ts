import * as THREE from 'three'

const RAINBOW_COLORS = [0xef4444, 0xf59e0b, 0xfacc15, 0x22c55e, 0x3b82f6, 0x8b5cf6]
const FADE_WINDOW_SECONDS = 6

export class RainbowEffect {
  private readonly group = new THREE.Group()
  private readonly meshes: THREE.Mesh[]

  constructor(
    private readonly scene: THREE.Scene,
    groundY: number,
  ) {
    this.meshes = RAINBOW_COLORS.map((color, index) => {
      const radius = 20 + index * 1.1
      const geometry = new THREE.TorusGeometry(radius, 0.4, 6, 48, Math.PI)
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0 })
      const mesh = new THREE.Mesh(geometry, material)
      this.group.add(mesh)
      return mesh
    })
    // TorusGeometry's arc already sweeps through the vertical XY plane (0 ->
    // +X, PI/2 -> +Y, PI -> -X), i.e. a proper rainbow shape with both feet
    // on the ground — no rotation needed to stand it up. Kept close enough
    // to the park (not out past the camera's ~38-unit ortho half-extent)
    // that the arc actually lands inside the visible frustum.
    this.group.position.set(0, groundY, -34)
    this.group.visible = false
    scene.add(this.group)
  }

  update(active: boolean, remainingSeconds: number, totalSeconds: number): void {
    this.group.visible = active
    if (!active) return
    const fadeIn = Math.min(1, (totalSeconds - remainingSeconds) / FADE_WINDOW_SECONDS)
    const fadeOut = Math.min(1, remainingSeconds / FADE_WINDOW_SECONDS)
    const opacity = 0.6 * Math.min(fadeIn, fadeOut)
    this.meshes.forEach((mesh) => {
      ;(mesh.material as THREE.MeshBasicMaterial).opacity = opacity
    })
  }

  dispose(): void {
    this.scene.remove(this.group)
    this.meshes.forEach((mesh) => {
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    })
  }
}
