import {
  loadAudioPreferences,
  normalizeAudioPreferences,
  saveAudioPreferences,
} from './audioPreferences'
import type { AudioPreferences } from './types'

export type AudioPlaybackStatus = 'idle' | 'waiting' | 'playing' | 'muted' | 'error'

export interface AudioManagerSnapshot {
  preferences: AudioPreferences
  status: AudioPlaybackStatus
  currentMusicSource: string | null
  errorMessage: string | null
}

type Listener = () => void

interface ManagedAudioElement {
  src: string
  loop: boolean
  preload: string
  volume: number
  currentTime: number
  playbackRate?: number
  preservesPitch?: boolean
  play(): Promise<void>
  pause(): void
  addEventListener(type: 'ended', listener: () => void, options?: { once?: boolean }): void
}

interface AudioManagerOptions {
  storage: Storage
  createAudio?: () => ManagedAudioElement
  requestFrame?: (callback: FrameRequestCallback) => number
  cancelFrame?: (handle: number) => void
  now?: () => number
}

const CROSSFADE_MS = 1_500
/** 同一首曲子换版本：淡得慢一些，听着像乐器进出，不像切歌。 */
const VARIANT_CROSSFADE_MS = 3_500

/**
 * 游戏音频的唯一浏览器出口。
 *
 * 游戏、HUD 和主题包只提交“播放什么”和“音量是多少”，不直接持有 Audio 元素，
 * 因而切主题和 React 重挂载时能在同一个地方完成淡化与资源释放。
 */
export class AudioManager {
  private readonly storage: Storage
  private readonly createAudio: () => ManagedAudioElement
  private readonly requestFrame: (callback: FrameRequestCallback) => number
  private readonly cancelFrame: (handle: number) => void
  private readonly now: () => number
  private readonly listeners = new Set<Listener>()
  private readonly effects = new Set<ManagedAudioElement>()
  private snapshot: AudioManagerSnapshot
  private targetMusicSource: string | null = null
  private targetGroup: string | null = null
  private currentGroup: string | null = null
  private currentMusic: ManagedAudioElement | null = null
  private fadingMusic: ManagedAudioElement | null = null
  private activated = false
  private synthContext: AudioContext | null = null
  private limiter: DynamicsCompressorNode | null = null
  private limiterContext: AudioContext | null = null
  private transitionId = 0
  private animationFrame: number | null = null

  constructor(options: AudioManagerOptions) {
    this.storage = options.storage
    this.createAudio = options.createAudio ?? (() => new Audio())
    this.requestFrame = options.requestFrame ?? ((callback) => requestAnimationFrame(callback))
    this.cancelFrame = options.cancelFrame ?? ((handle) => cancelAnimationFrame(handle))
    this.now = options.now ?? (() => performance.now())
    this.snapshot = {
      preferences: loadAudioPreferences(this.storage),
      status: 'idle',
      currentMusicSource: null,
      errorMessage: null,
    }
  }

  readonly subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  readonly getSnapshot = (): AudioManagerSnapshot => this.snapshot

  /**
   * `group`：同组的曲子是同一首的不同版本（同速同长），互相切换时从同一拍接上、慢慢淡过去；
   * 不同组照旧从头播。
   */
  setMusicSource(source: string | null, group: string | null = null): void {
    this.targetMusicSource = source
    this.targetGroup = group
    if (!source) {
      this.stopMusic()
      return
    }
    if (!this.snapshot.preferences.musicEnabled) {
      this.updateSnapshot({ status: 'muted', errorMessage: null })
      return
    }
    if (!this.activated) {
      this.updateSnapshot({ status: 'waiting', errorMessage: null })
      return
    }
    // Failed/blocked autoplay is retried only by an explicit activation.
    if (this.snapshot.status === 'error') return
    if (this.currentMusic?.src.endsWith(source) && this.snapshot.status === 'playing') return
    void this.transitionTo(source)
  }

  async activate(): Promise<boolean> {
    this.activated = true
    if (!this.snapshot.preferences.musicEnabled) {
      this.updateSnapshot({ status: 'muted', errorMessage: null })
      return true
    }
    if (!this.targetMusicSource) {
      this.updateSnapshot({ status: 'idle', errorMessage: null })
      return true
    }
    if (
      this.currentMusic?.src.endsWith(this.targetMusicSource) &&
      this.snapshot.status === 'playing'
    ) {
      return true
    }
    return this.transitionTo(this.targetMusicSource)
  }

  setPreferences(update: Partial<AudioPreferences>): void {
    const preferences = normalizeAudioPreferences({ ...this.snapshot.preferences, ...update })
    saveAudioPreferences(this.storage, preferences)
    this.updateSnapshot({ preferences })

    if (!preferences.musicEnabled) {
      this.pauseMusic()
      this.updateSnapshot({ status: 'muted', errorMessage: null })
    } else if (this.activated && this.targetMusicSource) {
      if (this.currentMusic && this.snapshot.status === 'playing') {
        this.currentMusic.volume = preferences.musicVolume
      } else {
        void this.transitionTo(this.targetMusicSource)
      }
    } else if (this.targetMusicSource) {
      this.updateSnapshot({ status: 'waiting', errorMessage: null })
    }
  }

  /** `rate` 是变速（同时变调），同一段素材用不同的 rate 和 gain 重复播放时不会听起来一模一样。 */
  playEffect(source: string, gain = 1, rate = 1): boolean {
    const { effectsEnabled, effectsVolume } = this.snapshot.preferences
    if (!this.activated || !effectsEnabled) return false

    const effect = this.createAudio()
    effect.src = source
    effect.loop = false
    effect.preload = 'auto'
    effect.volume = Math.min(1, Math.max(0, effectsVolume * gain))
    if (rate !== 1) {
      effect.playbackRate = rate
      effect.preservesPitch = false
    }
    this.effects.add(effect)
    effect.addEventListener('ended', () => this.effects.delete(effect), { once: true })
    void effect.play().catch(() => this.effects.delete(effect))
    return true
  }

  /**
   * 播一段合成音效（`synthEffects.ts`）。总音量 = 效果音量 × `gain`，经压缩器后输出（所以比
   * 音频素材那条路更容易做响）。没有激活、关了音效、浏览器没有 Web Audio 都返回 false，不抛错。
   */
  playSynth(
    effect: (ctx: AudioContext, out: AudioNode) => void,
    gain = 1,
    options: { compress?: boolean } = {},
  ): boolean {
    const { effectsEnabled, effectsVolume } = this.snapshot.preferences
    if (!this.activated || !effectsEnabled || typeof AudioContext === 'undefined') return false
    try {
      const ctx = (this.synthContext ??= new AudioContext())
      if (ctx.state === 'suspended') void ctx.resume()
      const master = ctx.createGain()
      master.gain.value = Math.max(0, effectsVolume * gain) * 1.6
      // `compress: false`：保留声音自身的动态（崖岛海防的战斗音效），只经过共享限幅器。
      if (options.compress === false) master.connect(this.synthLimiter(ctx))
      else {
        const compressor = ctx.createDynamicsCompressor()
        compressor.threshold.value = -14
        compressor.ratio.value = 6
        master.connect(compressor).connect(this.synthLimiter(ctx))
      }
      effect(ctx, master)
      return true
    } catch {
      return false
    }
  }

  /** 当前音效音量（关掉音效时为 0）。持续声（循环）据此跟随音量设置。 */
  readonly effectsLevel = (): number => {
    const { effectsEnabled, effectsVolume } = this.snapshot.preferences
    return effectsEnabled ? effectsVolume : 0
  }

  /**
   * 所有合成音的共享限幅器：多声同时出现时总和不超过约 -1 dBFS（逐声压缩器管不了叠加）。
   * 只在峰值接近满幅时动作，平常不改变声音。
   */
  private synthLimiter(ctx: AudioContext): AudioNode {
    if (this.limiter && this.limiterContext === ctx) return this.limiter
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -2
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.001
    limiter.release.value = 0.12
    // 压缩器起音再快也会漏过瞬态：其后接软削波，-3 dBFS 以下完全线性，以上平滑趋近满幅，永不硬削波。
    const shaper = ctx.createWaveShaper()
    shaper.curve = softClipCurve()
    shaper.oversample = '2x'
    limiter.connect(shaper).connect(ctx.destination)
    this.limiter = limiter
    this.limiterContext = ctx
    return limiter
  }

  stopMusic(): void {
    this.targetMusicSource = null
    this.transitionId += 1
    this.cancelCrossfade()
    this.pauseMusic()
    this.updateSnapshot({ status: 'idle', currentMusicSource: null, errorMessage: null })
  }

  dispose(): void {
    this.stopMusic()
    void this.synthContext?.close().catch(() => undefined)
    this.synthContext = null
    this.limiter = null
    for (const effect of this.effects) effect.pause()
    this.effects.clear()
  }

  private async transitionTo(source: string): Promise<boolean> {
    const transitionId = ++this.transitionId
    const group = this.targetGroup
    const incoming = this.createAudio()
    incoming.src = source
    incoming.loop = true
    incoming.preload = 'auto'
    incoming.volume = 0

    try {
      await incoming.play()
    } catch {
      incoming.pause()
      if (transitionId === this.transitionId) {
        this.updateSnapshot({
          status: 'error',
          errorMessage: '浏览器暂时无法播放音频，请再次点击播放。',
        })
      }
      return false
    }

    if (transitionId !== this.transitionId || source !== this.targetMusicSource) {
      incoming.pause()
      return false
    }

    const outgoing = this.currentMusic
    const aligned = outgoing !== null && group !== null && group === this.currentGroup
    if (aligned) incoming.currentTime = outgoing.currentTime
    this.currentGroup = group
    this.cancelCrossfade()
    this.fadingMusic = outgoing
    this.currentMusic = incoming
    this.updateSnapshot({ status: 'playing', currentMusicSource: source, errorMessage: null })
    this.crossfade(incoming, outgoing, aligned ? VARIANT_CROSSFADE_MS : CROSSFADE_MS)
    return true
  }

  private crossfade(
    incoming: ManagedAudioElement,
    outgoing: ManagedAudioElement | null,
    duration: number,
  ): void {
    const startedAt = this.now()
    const step = (): void => {
      const progress = Math.min(1, (this.now() - startedAt) / duration)
      const targetVolume = this.snapshot.preferences.musicVolume
      incoming.volume = targetVolume * progress
      if (outgoing) outgoing.volume = targetVolume * (1 - progress)

      if (progress < 1) {
        this.animationFrame = this.requestFrame(step)
        return
      }
      this.animationFrame = null
      outgoing?.pause()
      if (this.fadingMusic === outgoing) this.fadingMusic = null
    }

    this.animationFrame = this.requestFrame(step)
  }

  private pauseMusic(): void {
    // Invalidate play() promises still pending when the user switches music off.
    this.transitionId += 1
    this.cancelCrossfade()
    this.currentMusic?.pause()
    this.fadingMusic?.pause()
    this.currentMusic = null
    this.fadingMusic = null
  }

  private cancelCrossfade(): void {
    if (this.animationFrame !== null) this.cancelFrame(this.animationFrame)
    this.animationFrame = null
    this.fadingMusic?.pause()
    this.fadingMusic = null
  }

  private updateSnapshot(update: Partial<AudioManagerSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...update }
    for (const listener of this.listeners) listener()
  }
}

/**
 * 软削波曲线（WaveShaper 把曲线铺在输入 -1…1 上，超出的输入取端点值）：
 * |x| ≤ 0.7 原样输出，以上按 tanh 平滑压向 0.93，所以输出永不触及满幅。
 */
export function softClipCurve(points = 4097): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(points)
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1
    const a = Math.abs(x)
    curve[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3))
  }
  return curve
}
