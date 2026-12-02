import type { SynthEffect } from '../../audio/synthEffects'
import {
  biquad,
  hashString,
  loopEffect,
  makeSeamless,
  playVoice,
  rng,
  VOICE_VARIANTS,
  type LoopHandle,
  type LoopSource,
} from '../cliffFortress/defense/audio/defenseSounds'
import { LOOPS, UI_VOICES } from '../cliffFortress/defense/audio/defenseVoices'
import { HIGH_TIDE, LOW_TIDE } from './tidalTerrain'

/**
 * 潮汐滩涂的声景（T7）：四条声音按潮位、昼夜、下雨实时混合。
 *
 * - **海浪**、**海鸥**：直接用崖岛海防已经听评定稿的那两条（登录页用的也是它们），不另做。
 * - **泥滩冒泡**（新）：退潮后泥里的水从蟹洞、孔隙往外渗，满滩细碎的噼啪声和小气泡。
 * - **芦苇风**（新）：盐沼的芦苇被风吹得沙沙响，很轻，一直都在。
 *
 * 新的两条 AI 听不了，必须由用户试听（见 `cliff-defense-audio-workflow` 的做法）；电平先按
 * 定稿那两条的档位往下压，宁轻勿重。
 *
 * 接线：世界每帧经 `tidalAudioBus` 送一份 `TidalSoundFrame`，`AudioControls` 创建并登记
 * 本模块（同崖岛海防的 `defenseAudioBus`）。
 */

export interface TidalSoundFrame {
  /** 当前潮位（米）。 */
  level: number
  /** 1 = 正在退潮，0 = 正在涨潮。 */
  falling: number
  /** 日照 0..1（`readWorldAmbient().daylight`）。 */
  daylight: number
  /** 雨 0..1。 */
  rain: number
}

export interface TidalSoundMix {
  /** 海浪音量 0..1 与低通（Hz）：退潮时水线退到远处，又小又闷。 */
  surf: number
  surfCutoff: number
  /** 泥滩冒泡 0..1：露出来的泥越多越响；退潮时比涨潮时更热闹。 */
  mud: number
  /** 芦苇风 0..1。 */
  reeds: number
  /** 海鸥平均几秒叫一次；夜里为 Infinity（不叫）。 */
  gullEvery: number
}

const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function tidalSoundMix(frame: TidalSoundFrame): TidalSoundMix {
  // 露出程度：0 = 满潮，1 = 最低潮。
  const exposed = Math.min(1, Math.max(0, (HIGH_TIDE - frame.level) / (HIGH_TIDE - LOW_TIDE)))
  const day = smooth(frame.daylight, 0.15, 0.45)
  return {
    surf: 0.4 + 0.6 * (1 - exposed),
    surfCutoff: 9000 - 6000 * exposed,
    mud: smooth(exposed, 0.3, 0.85) * (0.75 + 0.25 * frame.falling) * (1 - 0.6 * frame.rain),
    reeds: 0.55 + 0.25 * frame.rain,
    gullEvery: day > 0.05 ? (14 - 6 * exposed) / day : Infinity,
  }
}

/** 电平（默认音效音量下的目标峰值 dBFS），与 `defenseVoices` 同一口径。 */
const MUD_LEVEL = -24
const REED_LEVEL = -31

/**
 * 泥滩冒泡：10 秒无缝循环。
 *
 * 三层：密集的细小噼啪（每秒约 70 个、2～6 kHz 带通的 1～3 毫秒短促衰减，振幅按指数分布，
 * 大多数很轻、偶尔一个响）；稀疏的小气泡「啵」（正弦 350→900 Hz 上滑 25 毫秒，每秒约 2 个）；
 * 很轻的一层渗水声（1.6 kHz 带通噪声随慢速起伏）。
 */
export const MUD_LOOP: LoopSource = {
  pcm: (sr) => {
    const seconds = 10.4
    const n = Math.round(sr * seconds)
    const rand = rng(5150)
    const crackle = new Float32Array(n)
    for (let t = 0; t < seconds; t += -Math.log(1 - rand()) / 70) {
      const start = Math.floor(t * sr)
      const amp = Math.min(1, -Math.log(1 - rand()) * 0.25)
      const decay = sr * (0.0004 + rand() * 0.0008)
      for (let i = 0; i < decay * 6 && start + i < n; i++)
        crackle[start + i] = crackle[start + i]! + amp * (rand() * 2 - 1) * Math.exp(-i / decay)
    }
    biquad(crackle, sr, 'bandpass', 3800, 3800, 0.9)
    const bloops = new Float32Array(n)
    for (let t = 0.1; t < seconds - 0.1; t += 0.2 + rand() * 0.6) {
      const start = Math.floor(t * sr)
      const length = Math.floor(sr * (0.018 + rand() * 0.014))
      const f0 = 320 + rand() * 120,
        f1 = f0 * (2.2 + rand() * 0.6)
      const amp = 0.3 + rand() * 0.7
      let phase = 0
      for (let i = 0; i < length && start + i < n; i++) {
        const k = i / length
        phase += (2 * Math.PI * (f0 + (f1 - f0) * k)) / sr
        bloops[start + i] = amp * Math.sin(phase) * Math.sin(Math.PI * k) * (1 - k)
      }
    }
    const seep = new Float32Array(n)
    for (let i = 0; i < n; i++) seep[i] = rand() * 2 - 1
    biquad(seep, sr, 'bandpass', 1600, 1600, 1.2)
    const out = new Float32Array(n)
    const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9)
    const [pc, pb, ps] = [peak(crackle), peak(bloops), peak(seep)]
    for (let i = 0; i < n; i++) {
      const swell = 0.6 + 0.4 * Math.sin((2 * Math.PI * i) / (sr * 5.2))
      out[i] = (crackle[i]! / pc) * 0.8 + (bloops[i]! / pb) * 0.35 + (seep[i]! / ps) * 0.08 * swell
    }
    return normalise(makeSeamless(out, sr, 0.3))
  },
}

/**
 * 芦苇风：12 秒无缝循环。两层噪声——2.5～5 kHz 的沙沙声随阵风（4～9 秒一阵）起伏，
 * 下面垫一层很轻的 400 Hz 低通风声。
 */
export const REED_LOOP: LoopSource = {
  pcm: (sr) => {
    const seconds = 12.3
    const n = Math.round(sr * seconds)
    const rand = rng(7373)
    const rustle = new Float32Array(n)
    const bed = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      rustle[i] = rand() * 2 - 1
      bed[i] = rand() * 2 - 1
    }
    biquad(rustle, sr, 'bandpass', 3600, 3600, 0.6)
    biquad(bed, sr, 'lowpass', 400)
    const phases = [rand(), rand(), rand()].map((p) => p * Math.PI * 2)
    const out = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const t = i / sr
      const gust =
        0.5 +
        0.5 *
          ((Math.sin((2 * Math.PI * t) / 4.1 + phases[0]!) +
            Math.sin((2 * Math.PI * t) / 6.15 + phases[1]!) +
            Math.sin((2 * Math.PI * t) / 12.3 + phases[2]!)) /
            3)
      out[i] = rustle[i]! * (0.2 + 0.8 * gust * gust) + bed[i]! * 0.5 * (0.5 + 0.5 * gust)
    }
    return normalise(makeSeamless(out, sr, 0.4))
  },
}

function normalise(x: Float32Array): Float32Array {
  let peak = 1e-9
  for (const v of x) peak = Math.max(peak, Math.abs(v))
  for (let i = 0; i < x.length; i++) x[i] = x[i]! / peak
  return x
}

export interface TidalSoundHost {
  playSynth(effect: SynthEffect, gain?: number, options?: { compress?: boolean }): boolean
  /** 当前音效音量（关掉音效时为 0）。 */
  effectsLevel?(): number
}

export interface TidalSoundscape {
  /** `dt` 为真实秒数。 */
  update(frame: TidalSoundFrame, dt: number): void
  /** 离开滩涂：持续声淡出（下一次 `update` 会按需重新起）。 */
  silence(): void
  dispose(): void
}

interface Channel {
  handle: LoopHandle | null
  startVolume: number
  retry: number
}

const dbToAmplitude = (db: number) => Math.pow(10, db / 20)

export function createTidalSoundscape(host: TidalSoundHost): TidalSoundscape {
  const volume = () => (host.effectsLevel ? host.effectsLevel() : 0.5)
  const channels = new Map<string, Channel>()
  let gullTimer = 3
  let serial = 0
  let disposed = false
  let lastUpdate = 0
  const wall = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

  const setLoop = (
    name: string,
    source: LoopSource,
    db: number,
    level: number,
    cutoff: number,
    pan: number,
    dt: number,
  ) => {
    let ch = channels.get(name)
    if (!ch) channels.set(name, (ch = { handle: null, startVolume: 0, retry: 0 }))
    const v = volume()
    if (!ch.handle) {
      ch.retry -= dt
      if (ch.retry > 0 || level <= 0 || v <= 0) return
      ch.retry = 1
      const target = ch
      host.playSynth(
        loopEffect(`tidal:${name}`, source, (handle) => {
          target.handle = handle
          target.startVolume = v
        }),
        1,
        { compress: false },
      )
      if (!ch.handle) return
    }
    // 循环在起播那一刻按当时的音量建好；之后音量设置变了，按比例补回来。
    const amplitude = dbToAmplitude(db) * level * (v / 0.5)
    ch.handle.set(v > 0 ? amplitude / (ch.startVolume * 1.6) : 0, pan, 1, cutoff)
  }

  const stopLoops = () => {
    for (const ch of channels.values()) ch.handle?.stop(0.8)
    channels.clear()
  }

  // 世界停止送帧（暂停到菜单、切到别的主题）超过半秒：持续声先静音。
  const watchdog =
    typeof setInterval !== 'undefined'
      ? setInterval(() => {
          if (channels.size > 0 && wall() - lastUpdate > 500) stopLoops()
        }, 250)
      : null

  return {
    update(frame, dt) {
      if (disposed) return
      lastUpdate = wall()
      const elapsed = Number.isFinite(dt) ? Math.min(1, Math.max(0, dt)) : 0
      const mix = tidalSoundMix(frame)
      setLoop('surf', LOOPS.surf.source, LOOPS.surf.level, mix.surf, mix.surfCutoff, 0, elapsed)
      setLoop('mud', MUD_LOOP, MUD_LEVEL, mix.mud, 9000, 0, elapsed)
      setLoop('reeds', REED_LOOP, REED_LEVEL, mix.reeds, 9000, 0, elapsed)

      gullTimer -= elapsed
      if (gullTimer <= 0 && Number.isFinite(mix.gullEvery)) {
        const h = hashString(`tidal-gull:${serial++}`)
        const v = volume()
        if (v > 0)
          host.playSynth(
            playVoice(UI_VOICES.gull, {
              variant: h % VOICE_VARIANTS,
              rate: 0.94 + ((h >>> 8) % 1201) / 10000,
              pan: ((h >>> 4) % 1401) / 1000 - 0.7,
              // 远近不一：有的近处亮、有的远处闷。
              lowpass: 3500 + ((h >>> 12) % 6000),
            }),
            (dbToAmplitude(UI_VOICES.gull.level) / 0.8) * (0.6 + ((h >>> 16) % 41) / 100),
            { compress: false },
          )
        // 平均间隔 ±50% 的随机。
        gullTimer = mix.gullEvery * (0.5 + ((h >>> 20) % 1001) / 1000)
      } else if (!Number.isFinite(mix.gullEvery)) gullTimer = Math.max(gullTimer, 2)
    },
    silence() {
      stopLoops()
    },
    dispose() {
      disposed = true
      if (watchdog !== null) clearInterval(watchdog)
      stopLoops()
    },
  }
}
