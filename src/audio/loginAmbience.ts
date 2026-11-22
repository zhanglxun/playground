/**
 * 登录页的海浪声：用 WebAudio 现场合成（棕噪声 + 慢速起伏的低通），不带音频文件。
 *
 * 配方沿用崖岛要塞的「岛周海浪」：暗噪床 + 随慢速起伏的低通涌浪 + 浪峰处一点点泡沫，
 * 12.4 秒首尾交叉淡化的无缝循环；另加远处偶尔两声的海鸥。
 *
 * 默认开启。浏览器要求声音必须由用户手势触发，所以进页面时先尝试播放，
 * 被拦下就在**第一次点击或按键**时开始；用户点「海浪声」关掉后记在 localStorage，之后默认静音。
 */
export const LOGIN_SOUND_PREF_KEY = 'wonder-park:login-sound'

export function loadSoundPref(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(LOGIN_SOUND_PREF_KEY) !== 'off'
  } catch {
    return true
  }
}

export function saveSoundPref(storage: Pick<Storage, 'setItem'>, on: boolean): void {
  try {
    storage.setItem(LOGIN_SOUND_PREF_KEY, on ? 'on' : 'off')
  } catch {
    // 存储不可用：本次会话内有效即可。
  }
}

export interface LoginAmbience {
  /** 淡入/淡出海浪声（含海鸥）。返回当前音频上下文是否已在运行（被浏览器拦下时为 false）。 */
  setEnabled(on: boolean): boolean
  dispose(): void
}

const FADE_SECONDS = 2.4
const LEVEL = 0.55
const LOOP_SECONDS = 12.4
const CROSSFADE_SECONDS = 0.6

/** 简单的确定性随机数，保证每次合成的浪声一致。 */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 一阶滤波后的白噪声；`pole` 越接近 1 越低沉。 */
function filteredNoise(
  length: number,
  seed: number,
  mode: 'low' | 'high',
  pole: number,
): Float32Array {
  const rand = rng(seed)
  const out = new Float32Array(length)
  let low = 0
  for (let i = 0; i < length; i++) {
    const white = rand() * 2 - 1
    low = low * pole + white * (1 - pole)
    out[i] = mode === 'low' ? low : white - low
  }
  return out
}

/** 合成 12.4 秒无缝的岛周海浪：床 + 涌浪 + 浪峰泡沫。 */
export function synthesizeSurf(sampleRate: number): Float32Array<ArrayBuffer> {
  const loop = Math.round(sampleRate * LOOP_SECONDS)
  const fade = Math.round(sampleRate * CROSSFADE_SECONDS)
  const total = loop + fade
  // 起伏周期取 12.4 秒的整数分之一，首尾包络自然衔接。
  const rates = [1, 2, 3].map((k) => k / LOOP_SECONDS)
  const phases = [0.3, 1.9, 4.1]
  const bed = filteredNoise(total, 1, 'low', 0.985)
  const swellBody = filteredNoise(total, 2, 'low', 0.93)
  const foam = filteredNoise(total, 3, 'high', 0.7)
  const mixed = new Float32Array(total)
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate
    let v = 0
    for (let k = 0; k < rates.length; k++)
      v += Math.sin(2 * Math.PI * rates[k]! * t + phases[k]!) * (k === 0 ? 1 : 0.6)
    const env = 0.5 + 0.5 * (v / 2.2)
    mixed[i] =
      bed[i]! * 5 * 0.35 +
      swellBody[i]! * 4 * Math.pow(env, 2) * 0.8 +
      foam[i]! * 0.5 * Math.pow(env, 4) * 0.22
  }
  // 末尾 fade 段与开头交叉淡化，消除循环接缝。
  const out = new Float32Array(loop)
  for (let i = 0; i < loop; i++) {
    if (i < fade) {
      const u = i / fade
      out[i] =
        mixed[i]! * Math.sin((u * Math.PI) / 2) + mixed[loop + i]! * Math.cos((u * Math.PI) / 2)
    } else out[i] = mixed[i]!
  }
  let peak = 1e-9
  for (const v of out) peak = Math.max(peak, Math.abs(v))
  for (let i = 0; i < loop; i++) out[i] = out[i]! / peak
  return out
}

/** `onRunning`：音频上下文真正开始运行（可能晚于创建——浏览器要等用户手势）时调用。 */
export function createLoginAmbience(onRunning?: () => void): LoginAmbience | null {
  const Ctor =
    typeof window !== 'undefined'
      ? (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined
  if (!Ctor) return null
  let context: AudioContext
  try {
    context = new Ctor()
  } catch {
    return null
  }

  context.onstatechange = () => {
    if (context.state === 'running') onRunning?.()
  }
  const surf = synthesizeSurf(context.sampleRate)
  const buffer = context.createBuffer(1, surf.length, context.sampleRate)
  buffer.copyToChannel(surf, 0)
  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = true

  const master = context.createGain()
  master.gain.value = 0
  source.connect(master).connect(context.destination)
  source.start()

  // 远处的海鸥：8–16 秒一次，两声，很轻，左右随机。
  let gullTimer: number | null = null
  let enabled = false
  const gull = (): void => {
    const now = context.currentTime
    const pan = context.createStereoPanner?.()
    if (pan) pan.pan.value = Math.random() * 1.2 - 0.6
    const out = context.createGain()
    out.gain.value = 0.5
    const chain: AudioNode[] = pan ? [out, pan] : [out]
    chain.reduce((a, b) => (a.connect(b), b)).connect(master)
    const pitch = 0.9 + Math.random() * 0.25
    for (const at of [0, 0.38]) {
      const osc = context.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(2300 * pitch, now + at)
      osc.frequency.exponentialRampToValueAtTime(1450 * pitch, now + at + 0.3)
      const vibrato = context.createOscillator()
      vibrato.frequency.value = 28
      const vibratoDepth = context.createGain()
      vibratoDepth.gain.value = 60
      vibrato.connect(vibratoDepth).connect(osc.frequency)
      const band = context.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = 1800
      band.Q.value = 2
      const env = context.createGain()
      env.gain.setValueAtTime(0, now + at)
      env.gain.linearRampToValueAtTime(1, now + at + 0.04)
      env.gain.exponentialRampToValueAtTime(0.001, now + at + 0.32)
      osc.connect(band).connect(env).connect(out)
      osc.start(now + at)
      vibrato.start(now + at)
      osc.stop(now + at + 0.36)
      vibrato.stop(now + at + 0.36)
    }
  }
  const scheduleGull = (): void => {
    gullTimer = window.setTimeout(
      () => {
        if (enabled && context.state === 'running') gull()
        scheduleGull()
      },
      8000 + Math.random() * 8000,
    )
  }
  scheduleGull()

  let disposed = false
  return {
    setEnabled(on) {
      if (disposed) return false
      enabled = on
      if (on && context.state === 'suspended') void context.resume().catch(() => undefined)
      const now = context.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(on ? LEVEL : 0, now + FADE_SECONDS)
      return context.state === 'running'
    },
    dispose() {
      if (disposed) return
      disposed = true
      enabled = false
      if (gullTimer !== null) window.clearTimeout(gullTimer)
      const now = context.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(0, now + 0.5)
      window.setTimeout(() => {
        try {
          source.stop()
        } catch {
          // 已停止。
        }
        void context.close()
      }, 600)
    },
  }
}
