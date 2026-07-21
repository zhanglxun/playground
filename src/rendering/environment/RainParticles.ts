import * as THREE from 'three'

import type { WindLevel } from '../../domain/weather/Weather'

const WIND_DRIFT: Record<WindLevel, number> = { calm: 0.4, breezy: 1.6, gusty: 3.2 }

export class RainParticles {
  private readonly mesh: THREE.InstancedMesh
  private readonly velocities: Float32Array
  private readonly dummy = new THREE.Object3D()

  constructor(
    private readonly scene: THREE.Scene,
    private readonly groundY: number,
    private readonly radius = 70,
    private readonly maxDrops = 260,
  ) {
    const geometry = new THREE.CylinderGeometry(0.02, 0.02, 0.6, 3)
    const material = new THREE.MeshBasicMaterial({
      color: 0xaecbe0,
      transparent: true,
      opacity: 0.55,
    })
    this.mesh = new THREE.InstancedMesh(geometry, material, maxDrops)
    this.mesh.visible = false
    this.velocities = new Float32Array(maxDrops)
    for (let index = 0; index < maxDrops; index += 1) {
      this.resetDrop(index)
    }
    scene.add(this.mesh)
  }

  private resetDrop(index: number): void {
    const x = (Math.random() * 2 - 1) * this.radius
    const z = (Math.random() * 2 - 1) * this.radius
    const y = this.groundY + 10 + Math.random() * 20
    this.dummy.position.set(x, y, z)
    this.dummy.updateMatrix()
    this.mesh.setMatrixAt(index, this.dummy.matrix)
    this.velocities[index] = 14 + Math.random() * 6
  }

  update(deltaSeconds: number, intensity: number, windLevel: WindLevel): void {
    this.mesh.visible = intensity > 0
    if (intensity <= 0) return
    const activeCount = Math.max(1, Math.floor(this.maxDrops * intensity))
    const drift = WIND_DRIFT[windLevel]
    for (let index = 0; index < activeCount; index += 1) {
      this.mesh.getMatrixAt(index, this.dummy.matrix)
      this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale)
      const velocity = this.velocities[index] ?? 0
      this.dummy.position.y -= velocity * deltaSeconds
      this.dummy.position.x += drift * deltaSeconds
      if (this.dummy.position.y < this.groundY) {
        this.resetDrop(index)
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
