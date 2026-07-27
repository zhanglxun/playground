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

/**
 * A batched foliage field (one `InstancedMesh` holding every palm trunk, every
 * frond, …). Its own transform sits at the group origin and each plant's
 * position lives in an instance matrix, so it cannot be swayed by rotating the
 * object — see `update` for what happens instead.
 */
interface InstancedSwayTarget {
  mesh: THREE.InstancedMesh
  /** Untouched instance matrices; every frame's lean is composed onto these. */
  baseMatrices: THREE.Matrix4[]
  /** Ground point under each instance, i.e. the point it leans about. */
  pivots: THREE.Vector3[]
  /** Per-instance phase derived from position, so one plant's parts move together. */
  phases: number[]
}

export class WindSwayController {
  private readonly targets: THREE.Object3D[] = []
  private readonly instancedTargets: InstancedSwayTarget[] = []
  private elapsedSeconds = 0
  private bucketCursor = 0
  private readonly lean = new THREE.Matrix4()
  private readonly toPivot = new THREE.Matrix4()
  private readonly fromPivot = new THREE.Matrix4()
  private readonly swayed = new THREE.Matrix4()

  constructor(scene: THREE.Scene) {
    scene.traverse((object) => {
      if (!object.userData.isSwayGroup) return
      for (const child of object.children) {
        if (child instanceof THREE.InstancedMesh) this.registerInstancedTarget(child)
        else this.targets.push(child)
      }
    })
  }

  private registerInstancedTarget(mesh: THREE.InstancedMesh): void {
    const baseMatrices: THREE.Matrix4[] = []
    const pivots: THREE.Vector3[] = []
    const phases: number[] = []
    const translation = new THREE.Vector3()
    for (let instance = 0; instance < mesh.count; instance += 1) {
      const matrix = new THREE.Matrix4()
      mesh.getMatrixAt(instance, matrix)
      baseMatrices.push(matrix)
      translation.setFromMatrixPosition(matrix)
      pivots.push(new THREE.Vector3(translation.x, 0, translation.z))
      // Phase comes from where the instance stands, not from its index: the
      // trunk, fronds and fruit of one palm share a position and therefore lean
      // together, while palms metres apart drift out of step on their own.
      phases.push(translation.x * 0.35 + translation.z * 0.22)
    }
    this.instancedTargets.push({ mesh, baseMatrices, pivots, phases })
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

    // Batched fields are staggered per mesh rather than per instance: marking
    // `instanceMatrix` dirty re-uploads that mesh's whole buffer regardless of
    // how many instances actually changed, so splitting a mesh across ticks
    // would cost the same uploads while making the motion jerky.
    for (let index = bucket; index < this.instancedTargets.length; index += STAGGER_BUCKETS) {
      this.swayInstancedTarget(this.instancedTargets[index]!, amplitude)
    }
  }

  /**
   * Leans every instance about the ground point beneath it.
   *
   * Rotating the `InstancedMesh` itself would swing the entire batch around the
   * group origin, which for a field spread tens of metres across reads as the
   * whole thing heaving up and down rather than as plants bending in the wind.
   */
  private swayInstancedTarget(target: InstancedSwayTarget, amplitude: number): void {
    const { mesh, baseMatrices, pivots, phases } = target
    for (let instance = 0; instance < mesh.count; instance += 1) {
      const pivot = pivots[instance]!
      const angle = Math.sin(this.elapsedSeconds * 1.6 + phases[instance]!) * amplitude
      this.lean.makeRotationZ(angle)
      this.toPivot.makeTranslation(pivot.x, pivot.y, pivot.z)
      this.fromPivot.makeTranslation(-pivot.x, -pivot.y, -pivot.z)
      this.swayed
        .copy(this.toPivot)
        .multiply(this.lean)
        .multiply(this.fromPivot)
        .multiply(baseMatrices[instance]!)
      mesh.setMatrixAt(instance, this.swayed)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
}
