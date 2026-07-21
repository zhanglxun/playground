import * as THREE from 'three'

import type { WindLevel } from '../../domain/weather/Weather'

const WIND_SWAY_AMPLITUDE: Record<WindLevel, number> = { calm: 0.01, breezy: 0.035, gusty: 0.07 }

export class WindSwayController {
  private readonly targets: THREE.Object3D[] = []
  private elapsedSeconds = 0

  constructor(scene: THREE.Scene) {
    scene.traverse((object) => {
      if (!object.userData.isSwayGroup) return
      this.targets.push(...object.children)
    })
  }

  update(deltaSeconds: number, windLevel: WindLevel): void {
    this.elapsedSeconds += deltaSeconds
    const amplitude = WIND_SWAY_AMPLITUDE[windLevel]
    this.targets.forEach((target, index) => {
      const phase = index * 0.37
      target.rotation.z = Math.sin(this.elapsedSeconds * 1.6 + phase) * amplitude
    })
  }
}
