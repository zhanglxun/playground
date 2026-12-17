import { cliffGull, cliffSurf, SURF_DB } from '../themes/cliffFortress/defense/audio/cliffCoast'
import { loopPcm, voicePcm, VOICE_VARIANTS } from '../themes/cliffFortress/defense/audio/defenseSounds'

/** 登录页直接播放崖岛平静期海浪和远处海鸥，保留独立的声音偏好和淡入淡出。 */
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
  /** 淡入/淡出海浪与海鸥。返回当前音频上下文是否已在运行（被浏览器拦下时为 false）。 */
  setEnabled(on: boolean): boolean
  dispose(): void
}

const FADE_IN_SECONDS = 1.8
const FADE_OUT_SECONDS = 0.4
const FADE_IN_TAU = 0.55
const FADE_OUT_TAU = 0.12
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

  const master = context.createGain()
  master.gain.value = 0

  master.connect(context.destination)
  let disposed = false
  let enabled = false
  let gullTimer: number | null = null
  let surf: AudioBufferSourceNode | null = null
  let gullIndex = 0

  const play = (pcm: Float32Array, level: number, pan: number, loop: boolean) => {
    const buffer = context.createBuffer(1, pcm.length, context.sampleRate)
    buffer.getChannelData(0).set(pcm)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = loop
    const gain = context.createGain()
    gain.gain.value = level
    source.connect(gain)
    if (context.createStereoPanner) {
      const stereo = context.createStereoPanner()
      stereo.pan.value = pan
      gain.connect(stereo)
      stereo.connect(master)
    } else {
      gain.connect(master)
    }
    source.start()
    return source
  }

  const scheduleNextGull = (delayMs: number): void => {
    gullTimer = window.setTimeout(() => {
      if (disposed) return
      if (enabled && context.state === 'running') {
        const pcm = voicePcm(cliffGull, gullIndex % VOICE_VARIANTS, context.sampleRate)
        // 对应崖岛试听中约半音量的远处海鸥。
        const pan = 0.64 * Math.cos(Math.PI + gullIndex * 2.4)
        if (pcm) play(pcm, 0.5 * 10 ** (cliffGull.level / 20), pan, false)
        gullIndex++
      }
      scheduleNextGull(14000 + Math.random() * 13000)
    }, delayMs)
  }

  const startEventLoopsIfRunning = (): void => {
    if (disposed || !enabled || context.state !== 'running' || surf) return
    surf = play(loopPcm(cliffSurf, context.sampleRate), 10 ** (SURF_DB / 20), 0, true)
    scheduleNextGull(6000)
  }

  const applyMasterGain = (on: boolean): void => {
    const now = context.currentTime
    const target = on ? 1 : 0
    master.gain.cancelScheduledValues(now)
    if (typeof master.gain.setTargetAtTime === 'function') {
      master.gain.setTargetAtTime(target, now, on ? FADE_IN_TAU : FADE_OUT_TAU)
      return
    }
    master.gain.setValueAtTime(master.gain.value, now)
    master.gain.linearRampToValueAtTime(target, now + (on ? FADE_IN_SECONDS : FADE_OUT_SECONDS))
  }

  context.onstatechange = () => {
    if (disposed) return
    if (context.state === 'running') {
      onRunning?.()
      applyMasterGain(enabled)
      startEventLoopsIfRunning()
    }
  }

  const onVisibilityChange = (): void => {
    if (disposed) return
    if (typeof document !== 'undefined' && document.hidden) {
      if (context.state === 'running') void context.suspend().catch(() => undefined)
    } else if (enabled && context.state === 'suspended') {
      void context
        .resume()
        .then(() => {
          if (disposed || !enabled || context.state !== 'running') return
          onRunning?.()
          applyMasterGain(true)
          startEventLoopsIfRunning()
        })
        .catch(() => undefined)
    }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange)
  }

  return {
    setEnabled(on) {
      if (disposed) return false
      enabled = on
      if (on && context.state === 'suspended') {
        void context
          .resume()
          .then(() => {
            if (disposed || !enabled || context.state !== 'running') return
            onRunning?.()
            applyMasterGain(true)
            startEventLoopsIfRunning()
          })
          .catch(() => undefined)
      }
      applyMasterGain(on)
      startEventLoopsIfRunning()
      return context.state === 'running'
    },
    dispose() {
      if (disposed) return
      disposed = true
      enabled = false
      if (gullTimer !== null) window.clearTimeout(gullTimer)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
      const now = context.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(0, now + 0.5)
      window.setTimeout(() => {
        surf?.stop()
        surf = null
        try {
          void context.close()
        } catch {
          // 已关闭。
        }
      }, 600)
    },
  }
}
