# Web Audio 空间声景底座参考（TypeScript）

```ts
import * as THREE from 'three'

export interface SpatialVoiceParams {
  gain: number
  pan: number
  lowpassHz: number
  wetSend: number
}

const tmpRight = new THREE.Vector3()
const tmpDir = new THREE.Vector3()

/** 计算声源相对当前相机的距离衰减、空气高频滚降与立体声声像。 */
export function computeSpatialHearing(
  camera: THREE.Camera,
  sourcePos: THREE.Vector3 | null,
  reach = 6,
): SpatialVoiceParams {
  if (!sourcePos) {
    return { gain: 1, pan: 0, lowpassHz: 16000, wetSend: 0.12 }
  }
  const distance = camera.position.distanceTo(sourcePos)
  tmpRight.setFromMatrixColumn(camera.matrixWorld, 0)
  tmpDir.copy(sourcePos).sub(camera.position).normalize()

  const gain = reach / (reach + Math.max(0, distance - reach) * 1.15)
  const pan =
    THREE.MathUtils.clamp(tmpRight.dot(tmpDir), -0.9, 0.9) *
    THREE.MathUtils.clamp(distance / 3, 0.2, 1)

  return {
    gain,
    pan,
    lowpassHz: 17000 / (1 + distance / 17),
    wetSend: 0.12 + THREE.MathUtils.clamp(distance / 55, 0, 1) * 0.7,
  }
}

/** 生成首尾等功率交叉淡化的无缝循环噪声缓冲。 */
export function createLoopingNoiseBuffer(
  ctx: AudioContext,
  kind: 'white' | 'pink' | 'brown',
  seconds = 9,
): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds)
  const fade = Math.floor(ctx.sampleRate * 0.4)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)

  for (let ch = 0; ch < 2; ch += 1) {
    const raw = new Float32Array(length + fade)
    let a = 0
    let b = 0
    let c = 0
    let brown = 0

    for (let i = 0; i < raw.length; i += 1) {
      const w = Math.random() * 2 - 1
      if (kind === 'pink') {
        a = 0.997 * a + w * 0.029
        b = 0.985 * b + w * 0.032
        c = 0.95 * c + w * 0.048
        raw[i] = (a + b + c + w * 0.018) * 0.9
      } else if (kind === 'brown') {
        brown = (brown + 0.021 * w) / 1.021
        raw[i] = brown * 3.4
      } else {
        raw[i] = w * 0.5
      }
    }

    const out = buffer.getChannelData(ch)
    out.set(raw.subarray(0, length))
    for (let i = 0; i < fade; i += 1) {
      const k = i / fade
      out[i] = raw[i]! * Math.sqrt(k) + raw[length + i]! * Math.sqrt(1 - k)
    }
  }

  return buffer
}
```
