/**
 * 登录页的海浪声：用 WebAudio 现场合成（棕噪声 + 慢速起伏的低通），不带音频文件。
 *
 * 直接复用崖岛要塞已评审定稿的两条声音（`defenseVoices.ts`，不复刻、不另调）：
 * 「海浪（平静期）」`LOOPS.surf`——12.4 秒无缝循环的轻柔涌浪；「远处海鸥」`UI_VOICES.gull`。
 * 崖岛要塞里海浪只有这一条，游戏里它压在 -25 dBFS 左右，所以听着轻柔；这里保持同样的
 * 浪与海鸥的相对音量，整体只略抬一点。音色合成代码按需懒加载，不进首屏包。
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
  /** 淡入/淡出海浪与海鸥。返回当前音频上下文是否已在运行（被浏览器拦下时为 false）。 */
  setEnabled(on: boolean): boolean
  dispose(): void
}

const FADE_SECONDS = 2
/** 海浪峰值约 -13 dBFS（游戏内是 -25 dBFS 且还有战斗声，这里单独播放，略抬）。 */
const SURF_GAIN = 0.22
/** 海鸥与海浪的相对关系照游戏：-26 vs -25 dB，再按「在远处、偏一侧」衰减。 */
const GULL_GAIN = SURF_GAIN * Math.pow(10, -1 / 20) * 0.55

/** 登录页用到的两条 PCM：与崖岛要塞游戏内完全相同的合成结果。 */
export async function loadLoginAmbiencePcm(
  sampleRate: number,
): Promise<{ surf: Float32Array; gulls: Float32Array[] }> {
  const [{ LOOPS, UI_VOICES }, { loopPcm, voicePcm, VOICE_VARIANTS }] = await Promise.all([
    import('../themes/cliffFortress/defense/audio/defenseVoices'),
    import('../themes/cliffFortress/defense/audio/defenseSounds'),
  ])
  const surfSource = LOOPS.surf.source
  if (!('pcm' in surfSource)) throw new Error('surf loop has no procedural source')
  const surf = loopPcm(surfSource, sampleRate)
  const gulls: Float32Array[] = []
  for (let v = 0; v < VOICE_VARIANTS; v++) {
    const pcm = voicePcm(UI_VOICES.gull, v, sampleRate)
    if (pcm) gulls.push(pcm)
  }
  return { surf, gulls }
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

  const master = context.createGain()
  master.gain.value = 0
  master.connect(context.destination)

  let disposed = false
  let enabled = false
  let surfSource: AudioBufferSourceNode | null = null
  let gullBuffers: AudioBuffer[] = []
  let gullTimer: number | null = null

  const toBuffer = (pcm: Float32Array): AudioBuffer => {
    const buffer = context.createBuffer(1, pcm.length, context.sampleRate)
    buffer.getChannelData(0).set(pcm)
    return buffer
  }

  void loadLoginAmbiencePcm(context.sampleRate)
    .then(({ surf, gulls }) => {
      if (disposed) return
      const source = context.createBufferSource()
      source.buffer = toBuffer(surf)
      source.loop = true
      const surfGain = context.createGain()
      surfGain.gain.value = SURF_GAIN
      source.connect(surfGain).connect(master)
      source.start()
      surfSource = source
      gullBuffers = gulls.map(toBuffer)
    })
    .catch(() => undefined)

  // 远处的海鸥：游戏里平静期 7–16 秒一次，这里同样节奏；左右随机、偏远。
  const playGull = (): void => {
    if (gullBuffers.length === 0) return
    const source = context.createBufferSource()
    source.buffer = gullBuffers[Math.floor(Math.random() * gullBuffers.length)]!
    source.playbackRate.value = 0.92 + Math.random() * 0.16
    const gain = context.createGain()
    gain.gain.value = GULL_GAIN
    const pan = context.createStereoPanner?.()
    if (pan) {
      pan.pan.value = (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.4)
      source.connect(gain).connect(pan).connect(master)
    } else source.connect(gain).connect(master)
    source.start()
  }
  const scheduleGull = (): void => {
    gullTimer = window.setTimeout(
      () => {
        if (enabled && context.state === 'running') playGull()
        scheduleGull()
      },
      7000 + Math.random() * 9000,
    )
  }
  scheduleGull()

  return {
    setEnabled(on) {
      if (disposed) return false
      enabled = on
      if (on && context.state === 'suspended') void context.resume().catch(() => undefined)
      const now = context.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(on ? 1 : 0, now + (on ? FADE_SECONDS : 0.4))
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
          surfSource?.stop()
        } catch {
          // 已停止。
        }
        void context.close()
      }, 600)
    },
  }
}
