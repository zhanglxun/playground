import * as THREE from 'three'
import { CoveModelContext, islandHeight, random } from './coveGeometry'

export interface WakePose {
  x: number
  z: number
  heading: number
  speed: number
}
interface Sample extends WakePose {
  time: number
}

/** Fixed-rate, bounded world-space history: turns never rotate already emitted foam. */
export class CoveWakeHistory {
  readonly samples: Sample[] = []
  private previous: Sample | undefined
  private nextTime = 0
  reset(): void {
    this.samples.length = 0
    this.previous = undefined
    this.nextTime = 0
  }
  update(time: number, pose: WakePose): void {
    if (!Number.isFinite(time)) return
    if (this.previous && (time < this.previous.time || time - this.previous.time > 1)) this.reset()
    if (!this.previous) {
      this.previous = { ...pose, time }
      this.nextTime = time
    }
    const prev = this.previous
    while (this.nextTime <= time) {
      const fraction = time === prev.time ? 1 : (this.nextTime - prev.time) / (time - prev.time)
      const headingDelta = Math.atan2(
        Math.sin(pose.heading - prev.heading),
        Math.cos(pose.heading - prev.heading),
      )
      if (Math.abs(pose.speed) > 0.12)
        this.samples.push({
          x: THREE.MathUtils.lerp(prev.x, pose.x, fraction),
          z: THREE.MathUtils.lerp(prev.z, pose.z, fraction),
          heading: prev.heading + headingDelta * fraction,
          speed: pose.speed,
          time: this.nextTime,
        })
      this.nextTime += 0.075
    }
    this.previous = { ...pose, time }
    while (this.samples.length && (time - this.samples[0]!.time > 6 || this.samples.length > 82))
      this.samples.shift()
  }
}

/** One batched bubble field for the wake and one for speed-driven bow spray. */
export function createCoveWaterEffects(ctx: CoveModelContext, root: THREE.Group) {
  const history = new CoveWakeHistory()
  const disk = ctx.geometry(new THREE.CircleGeometry(1, 7))
  disk.rotateX(-Math.PI / 2)
  const material = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xeafaf2,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
  )
  const wake = new THREE.InstancedMesh(disk, material, 82 * 6)
  const spray = new THREE.InstancedMesh(ctx.round, material, 24)
  wake.name = 'World-space broken stern foam'
  spray.name = 'Speed-driven bow droplets'
  for (const mesh of [wake, spray]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.renderOrder = 5
    root.add(mesh)
  }
  const matrix = new THREE.Matrix4(),
    position = new THREE.Vector3(),
    scale = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  return {
    history,
    update(time: number, pose: WakePose) {
      history.update(time, pose)
      let index = 0
      for (const sample of history.samples) {
        const age = time - sample.time,
          life = Math.max(0, 1 - age / 6)
        for (let j = 0; j < 6; j++) {
          const side = j % 2 ? 1 : -1
          const seed = Math.floor(sample.time / 0.075) * 17 + j
          const width = 0.35 + age * 0.16 + random(seed) * (0.12 + age * 0.11)
          const behind = (sample.speed < 0 ? -1 : 1) * (1.05 + random(seed + 2) * 0.25)
          const x =
            sample.x - Math.sin(sample.heading) * behind + Math.cos(sample.heading) * width * side
          const z =
            sample.z - Math.cos(sample.heading) * behind - Math.sin(sample.heading) * width * side
          if (islandHeight(x, z) > -0.03) continue
          const size =
            (0.065 + random(seed + 3) * 0.1 + age * 0.055) *
            Math.sqrt(life) *
            Math.min(1, Math.abs(sample.speed) / 1.3)
          position.set(x, 0.055 + random(seed + 4) * 0.004, z)
          scale.set(size * (1 + random(seed + 5)), 1, size * 0.75)
          matrix.compose(position, rotation, scale)
          wake.setMatrixAt(index++, matrix)
        }
      }
      wake.count = index
      wake.instanceMatrix.needsUpdate = true
      const intensity = Math.min(1, Math.abs(pose.speed) / 3)
      spray.count = Math.abs(pose.speed) < 0.18 ? 0 : 24
      for (let i = 0; i < spray.count; i++) {
        const phase = (time * 2.7 + i / 24) % 1,
          side = i % 2 ? 1 : -1
        const forward = (pose.speed < 0 ? -1.3 : 1.55) - phase * 0.2
        const offset = side * (0.3 + phase * 0.5) * intensity
        position.set(
          pose.x + Math.sin(pose.heading) * forward + Math.cos(pose.heading) * offset,
          0.08 + Math.sin(phase * Math.PI) * 0.38 * intensity,
          pose.z + Math.cos(pose.heading) * forward - Math.sin(pose.heading) * offset,
        )
        const size = (0.06 + random(i) * 0.04) * (1 - phase * 0.7) * intensity
        scale.set(size * 1.4, size * 0.75, size * 1.5)
        matrix.compose(position, rotation, scale)
        spray.setMatrixAt(i, matrix)
      }
      spray.instanceMatrix.needsUpdate = true
    },
  }
}
