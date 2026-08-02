import * as THREE from 'three'

import type { WindLevel } from '../../domain/weather/Weather'

const WIND_DRIFT: Record<WindLevel, number> = { calm: 0.15, breezy: 0.6, gusty: 1.3 }

export class SnowParticles {
  private readonly mesh: THREE.InstancedMesh
  private readonly fallSpeeds: Float32Array
  private readonly swayPhases: Float32Array
  private readonly dummy = new THREE.Object3D()
  private elapsedSeconds = 0
  private centerX = 0
  private centerZ = 0

  constructor(
    private readonly scene: THREE.Scene,
    private readonly groundY: number,
    private readonly radius = 65,
    private readonly maxFlakes = 220,
  ) {
    const geometry = new THREE.SphereGeometry(0.09, 6, 5)
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
    })
    this.mesh = new THREE.InstancedMesh(geometry, material, maxFlakes)
    this.mesh.visible = false
    this.fallSpeeds = new Float32Array(maxFlakes)
    this.swayPhases = new Float32Array(maxFlakes)
    for (let index = 0; index < maxFlakes; index += 1) {
      this.resetFlake(index)
    }
    scene.add(this.mesh)
  }

  private resetFlake(index: number): void {
    const x = this.centerX + (Math.random() * 2 - 1) * this.radius
    const z = this.centerZ + (Math.random() * 2 - 1) * this.radius
    const y = this.groundY + 8 + Math.random() * 18
    this.dummy.position.set(x, y, z)
    this.dummy.updateMatrix()
    this.mesh.setMatrixAt(index, this.dummy.matrix)
    this.fallSpeeds[index] = 1.2 + Math.random() * 1.1
    this.swayPhases[index] = Math.random() * Math.PI * 2
  }

  /** See `RainParticles.setCenter` — same smooth-recenter rationale. */
  setCenter(x: number, z: number): void {
    this.centerX = x
    this.centerZ = z
  }

  update(deltaSeconds: number, active: boolean, windLevel: WindLevel): void {
    this.mesh.visible = active
    if (!active) return
    this.elapsedSeconds += deltaSeconds
    const drift = WIND_DRIFT[windLevel]
    for (let index = 0; index < this.maxFlakes; index += 1) {
      this.mesh.getMatrixAt(index, this.dummy.matrix)
      this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale)
      const fallSpeed = this.fallSpeeds[index] ?? 1
      const phase = this.swayPhases[index] ?? 0
      this.dummy.position.y -= fallSpeed * deltaSeconds
      this.dummy.position.x +=
        (Math.sin(this.elapsedSeconds * 0.8 + phase) * 0.3 + drift) * deltaSeconds
      this.dummy.position.z += Math.cos(this.elapsedSeconds * 0.6 + phase) * 0.3 * deltaSeconds
      if (this.dummy.position.y < this.groundY) {
        this.resetFlake(index)
        continue
      }
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(index, this.dummy.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}
