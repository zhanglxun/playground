import { biquad, makeSeamless, rng } from './defenseSounds'
import type { VoiceSpec } from './defenseSounds'

// 登录页和崖岛共用音源对象，按采样率复用同一份 PCM 缓存。
export const cliffGull = { level: -30, ideal: '远处银鸥长鸣，偶有较轻的短声应答。', method: '变调谐波叠加气声，尾音下滑并逐渐增强颤音。', layers: [{ kind: 'gull', gain: 1 }] } satisfies VoiceSpec & { level: number; ideal: string; method: string }
export const cliffSurf = { pcm: renderCliffSurf }
export const SURF_DB = -25

export function noiseBed(sr: number, seconds: number, filter: 'lowpass' | 'highpass' | 'bandpass', freq: number, seed: number): Float32Array {
  const rand = rng(seed)
  const x = new Float32Array(Math.round(sr * seconds))
  for (let i = 0; i < x.length; i++) x[i] = rand() * 2 - 1
  return biquad(x, sr, filter, freq)
}
export function mixNorm(parts: readonly (readonly [Float32Array, number])[], sr: number): Float32Array {
  const len = Math.min(...parts.map(([p]) => p.length))
  const out = new Float32Array(len)
  for (const [p, g] of parts) {
    let peak = 1e-9
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(p[i]!))
    for (let i = 0; i < len; i++) out[i] = out[i]! + (p[i]! / peak) * g
  }
  const seamless = makeSeamless(out, sr, 0.4)
  let peak = 1e-9
  for (const v of seamless) peak = Math.max(peak, Math.abs(v))
  for (let i = 0; i < seamless.length; i++) seamless[i] = seamless[i]! / peak
  return seamless
}

function renderCliffSurf(sr: number): Float32Array {
  const seconds = 24.4
  const bed = noiseBed(sr, seconds, 'lowpass', 360, 1)
  const swell = noiseBed(sr, seconds, 'lowpass', 570, 2)
  const wash = noiseBed(sr, seconds, 'bandpass', 1050, 3)
  const foam = biquad(noiseBed(sr, seconds, 'bandpass', 2850, 4), sr, 'lowpass', 4800)
  // 每组浪先涌起，再碎裂，最后回流。循环两端都落在远海底声上。
  const pulse = (t: number, rise: number, tail: number) => {
    if (t < 0 || t > rise + tail) return 0
    const u = t < rise ? t / rise : 1 - (t - rise) / tail
    return u * u * (3 - 2 * u)
  }
  const waves = [[0.45, 0.81], [5.7, 1], [12.6, 0.68], [17.4, 0.94]] as const
  let index = 0
  for (let i = 0; i < bed.length; i++) {
    const time = i / sr
    if (time >= (waves[index + 1]?.[0] ?? Infinity)) index++
    const [start, size] = waves[index]!
    const t = time - start
    const retreat = 0.36 * pulse(t - 2.9, 1, 1.35)
    const spray = pulse(t - 1.6, 0.45, 2.7) + 0.52 * pulse(t - 2.2, 0.32, 2.4)
    swell[i] = swell[i]! * (0.22 + size * pulse(t, 1.65, 3.6))
    wash[i] = wash[i]! * (0.13 + size * (pulse(t - 0.9, 1.06, 3.29) + retreat))
    foam[i] = foam[i]! * size * spray
  }
  return mixNorm([[bed, 0.38], [swell, 0.8], [wash, 0.62], [foam, 0.32]], sr)
}
