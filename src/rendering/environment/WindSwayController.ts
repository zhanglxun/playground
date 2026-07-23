import * as THREE from 'three'

import type { WindLevel } from '../../domain/weather/Weather'

const WIND_SWAY_AMPLITUDE: Record<WindLevel, number> = { calm: 0.03, breezy: 0.12, gusty: 0.24 }

// Rewriting every sway target's rotation each tick forces three.js to
// recompute a world matrix for all of them every 50ms, which shows up as
// real CPU cost on GPU-unconstrained hardware even though the motion is a
// slow, subtle sway. Splitting targets into staggered buckets and only
// touching one bucket per tick cuts that cost roughly in proportion to the
// bucket count while still sampling each target's sine curve far above the
// rate needed for smooth-looking motion.
const STAGGER_BUCKETS = 3

export class WindSwayController {
  private readonly targets: THREE.Object3D[] = []
  private elapsedSeconds = 0
  private bucketCursor = 0

  constructor(scene: THREE.Scene) {
    scene.traverse((object) => {
      if (!object.userData.isSwayGroup) return
      this.targets.push(...object.children)
    })
  }

  update(deltaSeconds: number, windLevel: WindLevel): void {
    this.elapsedSeconds += deltaSeconds
    const amplitude = WIND_SWAY_AMPLITUDE[windLevel]
    const bucket = this.bucketCursor
    this.bucketCursor = (this.bucketCursor + 1) % STAGGER_BUCKETS
    for (let index = bucket; index < this.targets.length; index += STAGGER_BUCKETS) {
      const target = this.targets[index]!
      const phase = index * 0.37
      target.rotation.z = Math.sin(this.elapsedSeconds * 1.6 + phase) * amplitude
    }
  }
}
