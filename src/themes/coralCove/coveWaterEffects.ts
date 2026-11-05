import * as THREE from 'three'
import type { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { islandHeight, random } from './coveGeometry'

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

export interface CoveWaterEffectsOptions {
  /** Seabed sampler; foam is skipped where the bed breaks the surface. */
  heightAt?: (x: number, z: number) => number
  /** Boat model scale. Spacing and sizes scale with it; speeds are read in hull lengths. */
  scale?: number
  /**
   * 省面数的开关（珊瑚群岛，规划 1.14.0 N0b）。默认值逐帧复现原来的样子，别的主题不受影响：
   * - `foamSides`：尾浪碎片的边数，默认 7；
   * - `thinAfter`：白沫超过这个年龄（秒）后，每个采样只留 4 片（老白沫又小又散，少两片看不出）；
   * - `discsPerSample`：每个采样画几片，必须是偶数（左右对称），默认 6；
   * - `sprayDrops`：船头水花颗数，默认 64（其中前 40 个是船头两侧的浪脊）。
   */
  foamSides?: number
  thinAfter?: number
  discsPerSample?: number
  sprayDrops?: number
}

/** One batched bubble field for the wake and one for speed-driven bow spray. */
export function createCoveWaterEffects(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  {
    heightAt = islandHeight,
    scale: s = 1,
    foamSides = 7,
    thinAfter = Infinity,
    discsPerSample = 6,
    sprayDrops = 64,
  }: CoveWaterEffectsOptions = {},
) {
  const history = new CoveWakeHistory()
  const disk = ctx.geometry(new THREE.CircleGeometry(1, foamSides))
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
  const wake = new THREE.InstancedMesh(disk, material, 82 * discsPerSample + 40)
  const droplet = ctx.geometry(new THREE.IcosahedronGeometry(1, 0))
  const spray = new THREE.InstancedMesh(droplet, material, sprayDrops)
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
    update(time: number, worldPose: WakePose) {
      const pose = { ...worldPose, speed: worldPose.speed / s }
      history.update(time, pose)
      let index = 0
      for (const sample of history.samples) {
        const age = time - sample.time,
          life = Math.max(0, 1 - age / 6)
        const discs = age > thinAfter ? Math.min(4, discsPerSample) : discsPerSample
        for (let j = 0; j < discs; j++) {
          const side = j % 2 ? 1 : -1
          const seed = Math.floor(sample.time / 0.075) * 17 + j
          const width = s * (0.35 + age * 0.16 + random(seed) * (0.12 + age * 0.11))
          const behind = s * (sample.speed < 0 ? -1 : 1) * (1.05 + random(seed + 2) * 0.25)
          const x =
            sample.x - Math.sin(sample.heading) * behind + Math.cos(sample.heading) * width * side
          const z =
            sample.z - Math.cos(sample.heading) * behind - Math.sin(sample.heading) * width * side
          if (heightAt(x, z) > -0.03) continue
          const size =
            s *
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
      spray.count = Math.abs(pose.speed) < 0.18 ? 0 : sprayDrops
      // 浪脊占水花的 40/64；颗数少时按比例缩，成对（左右各一）。
      const crestCount = spray.count ? 2 * Math.round((sprayDrops * 40) / 64 / 2) : 0
      const direction = pose.speed < 0 ? -1 : 1
      for (let i = 0; i < crestCount; i++) {
        const side = i % 2 ? 1 : -1
        const u = Math.floor(i / 2) / (crestCount / 2 - 1)
        const pulse = 0.85 + 0.15 * Math.sin(time * 7 - u * 12 + side)
        const forward = s * direction * (1.58 - u * 2.15)
        const offset = s * side * (0.13 + Math.sin(u * Math.PI * 0.64) * (0.65 + intensity * 0.22))
        position.set(
          pose.x + Math.sin(pose.heading) * forward + Math.cos(pose.heading) * offset,
          0.065,
          pose.z + Math.cos(pose.heading) * forward - Math.sin(pose.heading) * offset,
        )
        const size = s * (0.075 + random(i + 20) * 0.065) * pulse * Math.sqrt(intensity)
        scale.set(size * 1.25, 1, size * 0.85)
        matrix.compose(position, rotation, scale)
        wake.setMatrixAt(index++, matrix)
      }
      wake.count = index
      for (let i = 0; i < spray.count; i++) {
        const phase = (time * (1.7 + random(i + 4) * 0.7) + random(i + 8)) % 1,
          side = i % 2 ? 1 : -1
        const forward = s * direction * (1.5 - phase * (0.9 + random(i + 3) * 0.7))
        const offset = s * side * (0.15 + phase * (0.55 + intensity * 0.45))
        position.set(
          pose.x + Math.sin(pose.heading) * forward + Math.cos(pose.heading) * offset,
          0.065 + s * Math.sin(phase * Math.PI) * (0.12 + random(i + 9) * 0.22) * intensity,
          pose.z + Math.cos(pose.heading) * forward - Math.sin(pose.heading) * offset,
        )
        const size =
          s * (0.045 + random(i) * 0.045) * Math.sin(Math.PI * phase) * Math.sqrt(intensity)
        scale.set(size * 1.15, size * 0.85, size)
        matrix.compose(position, rotation, scale)
        spray.setMatrixAt(i, matrix)
      }
      spray.instanceMatrix.needsUpdate = true
    },
  }
}
