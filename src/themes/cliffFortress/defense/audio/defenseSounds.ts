import { GULL_SECONDS, renderCoastalGull } from '../../../../audio/coastalGull'
import type { SynthEffect } from '../../../../audio/synthEffects'

/**
 * 崖岛海防的声音引擎：一条声音 = 若干"层"。程序层（滤波噪声、拨弦、模态撞击、气泡、碎屑颗粒、
 * 振荡器）在 JS 里确定性地算成一段缓冲，按 (key, 变体) 缓存；录音层是解码后的 CC0 素材缓冲。
 * 两者在同一条 Web Audio 链里混合：→ 距离低通 → 声像 → AudioManager 给的总音量节点。
 *
 * 每层的 `gain` 就是这一层自身的峰值（层内先归一化），所以一条声音的峰值 ≤ 各层 gain 之和，
 * 电平可以按层预算，不会因为某个滤波器 Q 值大而意外爆掉。
 */

export type FilterType = 'lowpass' | 'highpass' | 'bandpass'

interface LayerBase {
  /** 相对声音起点的延迟（秒）。 */
  at?: number
  /** 这一层归一化后的峰值。 */
  gain: number
}
/** 滤波噪声：枪口气浪、火药爆燃、水花、破空、爆炸低频。 */
export interface NoiseLayer extends LayerBase {
  kind: 'noise'
  /** 起音（秒，线性）。 */
  attack?: number
  /** 衰减到 -60 dB 的时间（秒）。 */
  decay: number
  /** 起音后保持满幅的时间（秒）。 */
  hold?: number
  filter?: FilterType
  freq?: number
  /** 滤波频率在整个衰减过程里指数滑到这里。 */
  freqEnd?: number
  q?: number
  /** brown = 积分后的暗噪声（低频隆隆）。 */
  color?: 'white' | 'brown'
}
/** 振荡器：低频冲击（sub）、号角、提示音。 */
export interface ToneLayer extends LayerBase {
  kind: 'tone'
  wave?: 'sine' | 'triangle' | 'sawtooth' | 'square'
  freq: number
  freqEnd?: number
  attack?: number
  hold?: number
  decay: number
  /** 颤音：[速率 Hz, 深度（相对频率）]。 */
  vibrato?: readonly [number, number]
  filter?: FilterType
  cutoff?: number
  q?: number
}
/** Karplus–Strong 拨弦：弓弦、弩弦。 */
export interface PluckLayer extends LayerBase {
  kind: 'pluck'
  freq: number
  decay: number
  /** 激励亮度 0–1（越大越"脆"）。 */
  bright?: number
}
/** 模态撞击：木、石、金属被打中时的固有频率组。 */
export interface ModesLayer extends LayerBase {
  kind: 'modes'
  /** [频率 Hz, 衰减到 -60 dB 的秒数, 相对幅度]。 */
  modes: readonly (readonly [number, number, number])[]
  /** 撞击瞬间的噪声敲击长度（秒），0 表示无。 */
  strike?: number
}
/** 气泡（van den Doel 模型：频率随时间上扬的衰减正弦）：落水、沉没灌水。 */
export interface BubblesLayer extends LayerBase {
  kind: 'bubbles'
  count: number
  /** 气泡分布的时长（秒）。 */
  spread: number
  freq: readonly [number, number]
  /** 越大越集中在开头。 */
  front?: number
}
/** 颗粒：木屑、碎石、碎片落下的密集短促敲击；也用于棘轮、碎步。 */
export interface GrainsLayer extends LayerBase {
  kind: 'grains'
  count: number
  spread: number
  freq: readonly [number, number]
  /** 单个颗粒长度（秒）。 */
  length: number
  q?: number
  front?: number
  /** 规则间隔（秒）：给定时颗粒按节拍排布（棘轮、齿轮）。 */
  period?: number
}
/** 录音素材。 */
export interface SampleLayer extends LayerBase {
  kind: 'sample'
  /** 多个时按变体轮换。 */
  src: string | readonly string[]
  rate?: number
  filter?: FilterType
  freq?: number
  q?: number
  /** 从素材第几秒开始。 */
  offset?: number
  /** 只用前 N 秒（末尾 0.12 秒淡出）。 */
  length?: number
}
export type Layer =
  | (LayerBase & { kind: 'gull' })
  | NoiseLayer
  | ToneLayer
  | PluckLayer
  | ModesLayer
  | BubblesLayer
  | GrainsLayer
  | SampleLayer

export interface VoiceSpec {
  layers: readonly Layer[]
  /** 整条声音的峰值均衡：[中心 Hz, 增益 dB, Q]（多用于按听评意见压掉某段频率）。 */
  eq?: readonly (readonly [number, number, number])[]
}

/** 素材的大致时长（秒）：只用于给声音配时长与语音配额；以实际解码为准。 */
export const SAMPLE_SECONDS: Record<string, number> = {}

const T60 = 6.907755 // ln(1000)

export function layerSeconds(layer: Layer): number {
  const at = layer.at ?? 0
  switch (layer.kind) {
    case 'gull':
      return at + GULL_SECONDS
    case 'noise':
    case 'tone':
      return at + (layer.attack ?? 0.002) + (layer.hold ?? 0) + layer.decay
    case 'pluck':
      return at + layer.decay
    case 'modes':
      return at + Math.max(...layer.modes.map((m) => m[1]), layer.strike ?? 0)
    case 'bubbles':
      return at + layer.spread + 0.12
    case 'grains':
      return at + layer.spread + layer.length
    case 'sample': {
      const src = typeof layer.src === 'string' ? layer.src : layer.src[0]!
      const natural = (SAMPLE_SECONDS[src] ?? 1.5) / (layer.rate ?? 1)
      return at + Math.min(natural, layer.length ?? Infinity)
    }
  }
}
export function voiceSeconds(spec: VoiceSpec): number {
  return Math.max(0.05, ...spec.layers.map(layerSeconds))
}

// ---------------------------------------------------------------------------------------------
// 确定性随机数与滤波器（纯函数，便于单测）

export function rng(seed: number): () => number {
  let a = seed >>> 0 || 0x9e3779b9
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** RBJ 双二阶滤波，频率可在长度内指数滑动（每 32 个采样重算一次系数）。原地处理。 */
export function biquad(
  x: Float32Array,
  sr: number,
  type: FilterType,
  freq: number,
  freqEnd = freq,
  q = 0.707,
): Float32Array {
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    a1 = 0,
    a2 = 0,
    x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0
  const n = x.length
  const ratio = freqEnd / freq
  const design = (f: number) => {
    const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr
    const cos = Math.cos(w),
      alpha = Math.sin(w) / (2 * q)
    const a0 = 1 + alpha
    if (type === 'lowpass') {
      b0 = (1 - cos) / 2 / a0
      b1 = (1 - cos) / a0
      b2 = b0
    } else if (type === 'highpass') {
      b0 = (1 + cos) / 2 / a0
      b1 = -(1 + cos) / a0
      b2 = b0
    } else {
      b0 = alpha / a0
      b1 = 0
      b2 = -alpha / a0
    }
    a1 = (-2 * cos) / a0
    a2 = (1 - alpha) / a0
  }
  for (let i = 0; i < n; i++) {
    if ((i & 31) === 0) design(freq * Math.pow(ratio, i / Math.max(1, n - 1)))
    const v = x[i]!
    const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1
    x1 = v
    y2 = y1
    y1 = y
    x[i] = y
  }
  return x
}

function normalizeInto(out: Float32Array, part: Float32Array, offset: number, gain: number): void {
  let peak = 0
  for (let i = 0; i < part.length; i++) peak = Math.max(peak, Math.abs(part[i]!))
  if (peak < 1e-9) return
  const k = gain / peak
  const end = Math.min(out.length, offset + part.length)
  for (let i = offset; i < end; i++) out[i] = out[i]! + part[i - offset]! * k
}

function envelopeAt(t: number, attack: number, hold: number, decay: number): number {
  if (t < 0) return 0
  if (t < attack) return t / attack
  if (t < attack + hold) return 1
  return Math.exp((-T60 * (t - attack - hold)) / decay)
}

function renderLayer(layer: Exclude<Layer, SampleLayer>, sr: number, rand: () => number): Float32Array {
  const len = Math.max(1, Math.ceil((layerSeconds(layer) - (layer.at ?? 0)) * sr))
  const x = new Float32Array(len)
  switch (layer.kind) {
    case 'gull':
      return renderCoastalGull(sr, rand)
    case 'noise': {
      const attack = Math.max(0.0005, layer.attack ?? 0.002),
        hold = layer.hold ?? 0
      let brown = 0
      for (let i = 0; i < len; i++) {
        const w = rand() * 2 - 1
        let v = w
        if (layer.color === 'brown') {
          brown = brown * 0.985 + w * 0.15
          v = brown
        }
        x[i] = v * envelopeAt(i / sr, attack, hold, layer.decay)
      }
      if (layer.filter) biquad(x, sr, layer.filter, layer.freq ?? 1000, layer.freqEnd, layer.q)
      return x
    }
    case 'tone': {
      const attack = Math.max(0.0005, layer.attack ?? 0.002),
        hold = layer.hold ?? 0
      const f0 = layer.freq,
        ratio = (layer.freqEnd ?? f0) / f0
      const total = attack + hold + layer.decay
      let phase = rand()
      for (let i = 0; i < len; i++) {
        const t = i / sr
        let f = f0 * Math.pow(ratio, Math.min(1, t / total))
        if (layer.vibrato) f *= 1 + layer.vibrato[1] * Math.sin(2 * Math.PI * layer.vibrato[0] * t)
        phase = (phase + f / sr) % 1
        const wave = layer.wave ?? 'sine'
        const v =
          wave === 'sine'
            ? Math.sin(2 * Math.PI * phase)
            : wave === 'triangle'
              ? 1 - 4 * Math.abs(phase - 0.5)
              : wave === 'sawtooth'
                ? 2 * phase - 1
                : phase < 0.5
                  ? 1
                  : -1
        x[i] = v * envelopeAt(t, attack, hold, layer.decay)
      }
      if (layer.filter) biquad(x, sr, layer.filter, layer.cutoff ?? 1200, undefined, layer.q)
      return x
    }
    case 'pluck': {
      const period = Math.max(2, Math.round(sr / layer.freq))
      const line = new Float32Array(period)
      const bright = layer.bright ?? 0.6
      let lp = 0
      for (let i = 0; i < period; i++) {
        lp = lp + bright * (rand() * 2 - 1 - lp)
        line[i] = lp
      }
      // 每个周期的能量损失使整体在 decay 秒内衰减 60 dB。
      const loss = Math.exp(-T60 / (layer.decay * layer.freq))
      let prev = 0
      for (let i = 0; i < len; i++) {
        const j = i % period
        const cur = line[j]!
        const next = loss * 0.5 * (cur + prev)
        prev = cur
        line[j] = next
        x[i] = cur
      }
      return x
    }
    case 'modes': {
      for (const [f, decay, amp] of layer.modes) {
        const detune = 1 + (rand() - 0.5) * 0.04
        const w = (2 * Math.PI * f * detune) / sr
        const phase = rand() * Math.PI * 2
        const n = Math.min(len, Math.ceil(decay * sr))
        for (let i = 0; i < n; i++) x[i] = x[i]! + amp * Math.sin(w * i + phase) * Math.exp((-T60 * i) / (decay * sr))
      }
      if (layer.strike) {
        const n = Math.min(len, Math.ceil(layer.strike * sr))
        for (let i = 0; i < n; i++) x[i] = x[i]! + (rand() * 2 - 1) * 0.6 * Math.exp((-T60 * i) / n)
      }
      return x
    }
    case 'bubbles': {
      const [lo, hi] = layer.freq
      for (let b = 0; b < layer.count; b++) {
        const start = Math.pow(rand(), layer.front ?? 1.5) * layer.spread
        const f0 = lo * Math.pow(hi / lo, rand())
        // van den Doel：阻尼 d = 0.13 f + 0.0072 f^1.5；频率 f(t) = f0 (1 + ξ d t)，ξ ≈ 0.1。
        const damp = 0.13 * f0 + 0.0072 * Math.pow(f0, 1.5)
        const amp = Math.sqrt(lo / f0) * (0.5 + rand() * 0.5)
        const s0 = Math.floor(start * sr)
        const n = Math.min(len - s0, Math.ceil((T60 / damp) * sr))
        let phase = 0
        for (let i = 0; i < n; i++) {
          const t = i / sr
          phase += (2 * Math.PI * f0 * (1 + 0.1 * damp * t)) / sr
          x[s0 + i] = x[s0 + i]! + amp * Math.sin(phase) * Math.exp(-damp * t)
        }
      }
      return x
    }
    case 'grains': {
      const [lo, hi] = layer.freq
      const gl = Math.max(8, Math.ceil(layer.length * sr))
      const g = new Float32Array(gl)
      for (let k = 0; k < layer.count; k++) {
        const start = layer.period
          ? k * layer.period + (rand() - 0.5) * layer.period * 0.15
          : Math.pow(rand(), layer.front ?? 1) * layer.spread
        const s0 = Math.max(0, Math.floor(start * sr))
        if (s0 >= len) continue
        for (let i = 0; i < gl; i++) g[i] = (rand() * 2 - 1) * Math.exp((-T60 * i) / gl)
        biquad(g, sr, 'bandpass', lo * Math.pow(hi / lo, rand()), undefined, layer.q ?? 4)
        const amp = 0.4 + rand() * 0.6
        for (let i = 0; i < gl && s0 + i < len; i++) x[s0 + i] = x[s0 + i]! + g[i]! * amp
      }
      return x
    }
  }
}

/** 把一条声音的程序层算成单声道缓冲（录音层另行播放）。同一 seed 结果完全一样。 */
export function renderVoice(spec: VoiceSpec, sr: number, seed: number): Float32Array {
  const procedural = spec.layers.filter((l): l is Exclude<Layer, SampleLayer> => l.kind !== 'sample')
  const seconds = Math.max(0.01, ...procedural.map(layerSeconds))
  const out = new Float32Array(Math.ceil(seconds * sr))
  const rand = rng(seed)
  for (const layer of procedural) normalizeInto(out, renderLayer(layer, sr, rand), Math.round((layer.at ?? 0) * sr), layer.gain)
  return out
}

/** 循环素材的无缝化：尾部 `fade` 秒等功率交叉淡入到开头。 */
export function makeSeamless(x: Float32Array, sr: number, fade = 0.25): Float32Array {
  const xf = Math.min(Math.floor(fade * sr), Math.floor(x.length / 3))
  const len = x.length - xf
  const out = x.slice(0, len)
  for (let i = 0; i < xf; i++) {
    const t = i / xf
    out[i] = x[i]! * Math.sin((t * Math.PI) / 2) + x[len + i]! * Math.cos((t * Math.PI) / 2)
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Web Audio 播放

interface DecodedSample {
  buffer: AudioBuffer
  /** 跳过编码器延迟与录音前的静音。 */
  start: number
}
const sampleCache = new WeakMap<BaseAudioContext, Map<string, DecodedSample | 'loading' | 'failed'>>()
/** 程序层缓存：按声音定义对象 × 变体 × 采样率。 */
const renderCache = new WeakMap<VoiceSpec, Map<string, Float32Array>>()
export const VOICE_VARIANTS = 4

/** 取（必要时计算）一条声音某个变体的程序层；没有程序层时返回 null。 */
export function voicePcm(spec: VoiceSpec, variant: number, sr: number): Float32Array | null {
  if (!spec.layers.some((l) => l.kind !== 'sample')) return null
  let m = renderCache.get(spec)
  if (!m) renderCache.set(spec, (m = new Map()))
  const key = `${variant}@${sr}`
  let pcm = m.get(key)
  if (!pcm) m.set(key, (pcm = renderVoice(spec, sr, 0x5eed + variant * 7919)))
  return pcm
}

function samplesFor(ctx: BaseAudioContext) {
  let m = sampleCache.get(ctx)
  if (!m) sampleCache.set(ctx, (m = new Map()))
  return m
}

export function loadSample(ctx: BaseAudioContext, src: string): DecodedSample | undefined {
  const cache = samplesFor(ctx)
  const hit = cache.get(src)
  if (hit && hit !== 'loading' && hit !== 'failed') return hit
  if (hit) return undefined
  cache.set(src, 'loading')
  if (typeof fetch === 'undefined') {
    cache.set(src, 'failed')
    return undefined
  }
  void fetch(src)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => {
      const ch = buffer.getChannelData(0)
      let peak = 0
      for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]!))
      let first = 0
      while (first < ch.length && Math.abs(ch[first]!) < peak * 0.02) first++
      cache.set(src, { buffer, start: Math.max(0, first / buffer.sampleRate - 0.002) })
      SAMPLE_SECONDS[src] = buffer.duration
    })
    .catch(() => cache.set(src, 'failed'))
  return undefined
}

export interface VoicePlay {
  /** 变体（0…VOICE_VARIANTS-1）：同一条声音的几种随机细节，轮换避免机械重复。 */
  variant: number
  /** 整体变速（同时变调），≈0.96–1.04。 */
  rate: number
  pan: number
  /** 距离低通（Hz），远处更闷。 */
  lowpass: number
}

export function playVoice(spec: VoiceSpec, play: VoicePlay): SynthEffect {
  return (ctx, out) => {
    const start = ctx.currentTime + 0.005
    const sr = ctx.sampleRate
    const mix = ctx.createGain()
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = Math.min(play.lowpass, sr * 0.45)
    tone.Q.value = 0.5
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = Math.max(-1, Math.min(1, play.pan))
    const nodes: AudioNode[] = [mix, tone, stereo]
    let head: AudioNode = mix
    for (const [freq, db, q] of spec.eq ?? []) {
      const band = ctx.createBiquadFilter()
      band.type = 'peaking'
      band.frequency.value = freq
      band.gain.value = db
      band.Q.value = q
      head.connect(band)
      head = band
      nodes.push(band)
    }
    head.connect(tone).connect(stereo).connect(out)
    let last: AudioScheduledSourceNode | null = null
    let lastEnd = 0
    const track = (src: AudioScheduledSourceNode, end: number) => {
      if (end >= lastEnd) {
        last = src
        lastEnd = end
      }
    }

    const pcm = voicePcm(spec, play.variant % VOICE_VARIANTS, sr)
    if (pcm) {
      const buffer = ctx.createBuffer(1, pcm.length, sr)
      buffer.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0)
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.playbackRate.value = play.rate
      src.connect(mix)
      src.start(start)
      track(src, start + pcm.length / sr / play.rate)
    }
    for (const layer of spec.layers) {
      if (layer.kind !== 'sample') continue
      const name = typeof layer.src === 'string' ? layer.src : layer.src[play.variant % layer.src.length]!
      const sample = loadSample(ctx, name)
      if (!sample) continue
      const src = ctx.createBufferSource()
      src.buffer = sample.buffer
      const rate = (layer.rate ?? 1) * play.rate
      src.playbackRate.value = rate
      const g = ctx.createGain()
      const at = start + (layer.at ?? 0)
      const natural = (sample.buffer.duration - sample.start - (layer.offset ?? 0)) / rate
      const span = Math.min(natural, layer.length ?? Infinity)
      g.gain.setValueAtTime(layer.gain, at)
      if (layer.length !== undefined && layer.length < natural) {
        g.gain.setValueAtTime(layer.gain, at + Math.max(0, span - 0.12))
        g.gain.linearRampToValueAtTime(0, at + span)
      }
      let head: AudioNode = g
      if (layer.filter) {
        const f = ctx.createBiquadFilter()
        f.type = layer.filter
        f.frequency.value = layer.freq ?? 1000
        f.Q.value = layer.q ?? 0.707
        f.connect(g)
        head = f
        nodes.push(f)
      }
      g.connect(mix)
      src.connect(head)
      src.start(at, sample.start + (layer.offset ?? 0))
      src.stop(at + span + 0.01)
      nodes.push(g)
      track(src, at + span)
    }
    if (!last) {
      for (const n of nodes) n.disconnect()
      return
    }
    ;(last as AudioScheduledSourceNode).onended = () => {
      for (const n of nodes) n.disconnect()
    }
  }
}

export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

// ---------------------------------------------------------------------------------------------
// 持续声（移动、海浪）：一条循环缓冲，音量 / 变速 / 声像 / 亮度随帧平滑变化。

export interface LoopHandle {
  set(level: number, pan: number, rate: number, cutoff: number): void
  stop(fade?: number): void
}
export type LoopSource = { pcm: (sr: number) => Float32Array } | { src: string }

const loopCache = new WeakMap<LoopSource, Map<number, Float32Array>>()
/** 取（必要时计算）程序循环的缓冲。 */
export function loopPcm(source: LoopSource & { pcm: (sr: number) => Float32Array }, sr: number): Float32Array {
  let m = loopCache.get(source)
  if (!m) loopCache.set(source, (m = new Map()))
  let pcm = m.get(sr)
  if (!pcm) m.set(sr, (pcm = source.pcm(sr)))
  return pcm
}

export function loopEffect(
  key: string,
  source: LoopSource,
  onStart: (handle: LoopHandle) => void,
): SynthEffect {
  return (ctx, out) => {
    let buffer: AudioBuffer
    if ('src' in source) {
      const s = loadSample(ctx, source.src)
      if (!s) return
      buffer = s.buffer
    } else {
      const pcm = loopPcm(source, ctx.sampleRate)
      buffer = ctx.createBuffer(1, pcm.length, ctx.sampleRate)
      buffer.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0)
    }
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 8000
    const gain = ctx.createGain()
    gain.gain.value = 0
    const stereo = ctx.createStereoPanner()
    src.connect(filter).connect(gain).connect(stereo).connect(out)
    // 随机起点：两条同类循环不会同相。
    src.start(ctx.currentTime + 0.01, (hashString(key) % 1000) / 1000 * buffer.duration)
    let stopped = false
    src.onended = () => {
      src.disconnect()
      filter.disconnect()
      gain.disconnect()
      stereo.disconnect()
    }
    onStart({
      set(level, pan, rate, cutoff) {
        if (stopped) return
        const t = ctx.currentTime
        try {
          gain.gain.setTargetAtTime(Math.max(0, level), t, 0.18)
          stereo.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.25)
          src.playbackRate.setTargetAtTime(rate, t, 0.4)
          filter.frequency.setTargetAtTime(Math.min(cutoff, ctx.sampleRate * 0.45), t, 0.3)
        } catch {
          /* closed context */
        }
      },
      stop(fade = 0.3) {
        if (stopped) return
        stopped = true
        try {
          const t = ctx.currentTime
          gain.gain.setTargetAtTime(0, t, fade / 4)
          src.stop(t + fade)
        } catch {
          /* closed context */
        }
      },
    })
  }
}
