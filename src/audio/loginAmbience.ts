/**
 * 登录页的海浪声：用 WebAudio 现场合成（棕噪声 + 慢速起伏的低通），不带音频文件。
 *
 * 浏览器要求声音必须由用户手势触发，所以默认静音；用户点「海浪声」才淡入，
 * 偏好记在 localStorage，下次进来在**第一次点击**时恢复。
 */
export const LOGIN_SOUND_PREF_KEY = 'wonder-park:login-sound'

export function loadSoundPref(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(LOGIN_SOUND_PREF_KEY) === 'on'
  } catch {
    return false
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
  /** 淡入/淡出海浪声。 */
  setEnabled(on: boolean): void
  dispose(): void
}

const FADE_SECONDS = 1.6
const LEVEL = 0.22

export function createLoginAmbience(): LoginAmbience | null {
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

  // 3 秒的棕噪声循环（随机游走积分，低频为主，像远处的海）。
  const length = context.sampleRate * 3
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  let last = 0
  for (let i = 0; i < length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02
    data[i] = last * 3.5
  }
  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = true

  const lowpass = context.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 520

  // 「浪」：用很慢的振荡器抬压音量与截止频率，一涌一退，周期约 9 秒。
  const swell = context.createGain()
  swell.gain.value = 0.55
  const lfo = context.createOscillator()
  lfo.frequency.value = 0.11
  const lfoDepth = context.createGain()
  lfoDepth.gain.value = 0.38
  lfo.connect(lfoDepth).connect(swell.gain)
  const cutoffDepth = context.createGain()
  cutoffDepth.gain.value = 260
  lfo.connect(cutoffDepth).connect(lowpass.frequency)

  const master = context.createGain()
  master.gain.value = 0
  source.connect(lowpass).connect(swell).connect(master).connect(context.destination)
  source.start()
  lfo.start()

  let disposed = false
  return {
    setEnabled(on) {
      if (disposed) return
      if (on && context.state === 'suspended') void context.resume()
      const now = context.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(on ? LEVEL : 0, now + FADE_SECONDS)
    },
    dispose() {
      if (disposed) return
      disposed = true
      const now = context.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(0, now + 0.5)
      window.setTimeout(() => {
        try {
          source.stop()
          lfo.stop()
        } catch {
          // 已停止。
        }
        void context.close()
      }, 600)
    },
  }
}
