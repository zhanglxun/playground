/**
 * 登录页的海洋声景：纯 Web Audio API 实时程序化合成（无外部音频文件）。
 *
 * 构成：
 * 1. 总控总线：动态压缩器 + 3.2 秒开阔海面卷积混响；
 * 2. 连续海浪底床：首尾等功率淡化的三色循环噪声 + 低频涌动 LFO + 左右海岸涌洗；
 * 3. 离散拍岸碎浪：3 层错峰噪声包络（低通涌起 → 带通浪峰翻卷 → 高通白沫嘶响）；
 * 4. 远处银鸥鸣叫：双振荡器 + 喉部颤音 LFO + 双共振峰带通 + 立体声与海面混响。
 *
 * 默认开启。浏览器要求声音必须由用户手势触发，所以进页面时先尝试播放，
 * 被拦下就在第一次点击或按键时开始；用户关闭后记在 localStorage。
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

export type NoiseColor = 'white' | 'pink' | 'brown'

const FADE_IN_SECONDS = 1.8
const FADE_OUT_SECONDS = 0.4
const FADE_IN_TAU = 0.55
const FADE_OUT_TAU = 0.12
const TARGET_MASTER_GAIN = 0.85
const REVERB_SECONDS = 3.2
const LOOP_CROSSFADE_SECONDS = 0.4

/**
 * 生成首尾等功率交叉淡化（sqrt(k) / sqrt(1-k)）的无缝循环噪声声道。
 */
export function generateSeamlessNoiseChannel(
  kind: NoiseColor,
  length: number,
  fadeSamples: number,
  rng: () => number = Math.random,
): Float32Array {
  const safeLen = Math.max(1, Math.floor(length))
  const safeFade = Math.min(safeLen, Math.max(0, Math.floor(fadeSamples)))
  const raw = new Float32Array(safeLen + safeFade)

  let a = 0
  let b = 0
  let c = 0
  let brown = 0

  for (let i = 0; i < raw.length; i += 1) {
    const w = rng() * 2 - 1
    if (kind === 'pink') {
      a = 0.997 * a + w * 0.029
      b = 0.985 * b + w * 0.032
      c = 0.95 * c + w * 0.048
      raw[i] = (a + b + c + w * 0.018) * 0.9
    } else if (kind === 'brown') {
      brown = (brown + 0.021 * w) / 1.021
      raw[i] = Math.max(-1, Math.min(1, brown * 3.4))
    } else {
      raw[i] = w * 0.5
    }
  }

  const out = new Float32Array(safeLen)
  out.set(raw.subarray(0, safeLen))
  for (let i = 0; i < safeFade; i += 1) {
    const k = i / safeFade
    out[i] = raw[i]! * Math.sqrt(k) + raw[safeLen + i]! * Math.sqrt(1 - k)
  }
  return out
}

/**
 * 生成开阔海面卷积混响脉冲响应（随时间提高低通平滑并按 (1-t)^3.2 衰减）。
 */
export function generateOpenWaterImpulseChannel(
  length: number,
  sampleRate: number,
  rng: () => number = Math.random,
): Float32Array {
  const safeLen = Math.max(1, Math.floor(length))
  const attackSamples = Math.max(1, Math.floor(sampleRate * 0.045))
  const out = new Float32Array(safeLen)
  let low = 0

  for (let i = 0; i < safeLen; i += 1) {
    const t = i / safeLen
    low += (rng() * 2 - 1 - low) * (0.5 - 0.42 * t)
    const attack = i < attackSamples ? i / attackSamples : 1
    out[i] = low * Math.pow(1 - t, 3.2) * attack
  }
  return out
}

/**
 * 生成柔和的沙滩海浪包络曲线：
 * - 上升段（0 → crestRatio）：S 型正弦幂曲线，温柔涌起；
 * - 退潮段（crestRatio → 1）：圆润漫长回落，自然归零。
 */
export function generateBeachWaveCurve(
  samples: number,
  peak: number,
  crestRatio = 0.36,
): Float32Array {
  const safeLen = Math.max(2, Math.floor(samples))
  const safeCrest = Math.max(0.05, Math.min(0.95, crestRatio))
  const curve = new Float32Array(safeLen)

  for (let i = 0; i < safeLen; i += 1) {
    const t = i / (safeLen - 1)
    if (t <= safeCrest) {
      const p = t / safeCrest
      curve[i] = peak * Math.pow(Math.sin(p * Math.PI * 0.5), 1.45)
    } else {
      const p = (t - safeCrest) / (1 - safeCrest)
      curve[i] = peak * Math.pow(Math.cos(p * Math.PI * 0.5), 1.9)
    }
  }

  curve[0] = 0
  curve[safeLen - 1] = 0
  return curve
}

function createLoopingNoiseBuffer(
  context: AudioContext,
  kind: NoiseColor,
  seconds: number,
): AudioBuffer {
  const sr = context.sampleRate
  const length = Math.max(1, Math.floor(sr * seconds))
  const fadeSamples = Math.floor(sr * LOOP_CROSSFADE_SECONDS)
  const buffer = context.createBuffer(2, length, sr)
  for (let ch = 0; ch < 2; ch += 1) {
    buffer.getChannelData(ch).set(generateSeamlessNoiseChannel(kind, length, fadeSamples))
  }
  return buffer
}

function createOpenWaterReverbBuffer(context: AudioContext): AudioBuffer {
  const sr = context.sampleRate
  const length = Math.max(1, Math.floor(sr * REVERB_SECONDS))
  const buffer = context.createBuffer(2, length, sr)
  for (let ch = 0; ch < 2; ch += 1) {
    buffer.getChannelData(ch).set(generateOpenWaterImpulseChannel(length, sr))
  }
  return buffer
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

  const master = context.createGain()
  master.gain.value = 0

  // 动态压缩总线（不支持时安全直连）
  let busOutput: AudioNode = master
  if (typeof context.createDynamicsCompressor === 'function') {
    const compressor = context.createDynamicsCompressor()
    compressor.threshold.value = -16
    compressor.ratio.value = 3.5
    compressor.attack.value = 0.008
    compressor.release.value = 0.3
    master.connect(compressor)
    busOutput = compressor
  }
  busOutput.connect(context.destination)

  // 开阔海面卷积混响总线
  let echoSend: GainNode | null = null
  if (typeof context.createConvolver === 'function') {
    const convolver = context.createConvolver()
    convolver.buffer = createOpenWaterReverbBuffer(context)
    const echo = context.createGain()
    echo.gain.value = 0.48
    echo.connect(convolver)
    convolver.connect(master)
    echoSend = echo
  }

  const noiseBuffers: Record<'pink' | 'brown', AudioBuffer> = {
    pink: createLoopingNoiseBuffer(context, 'pink', 9),
    brown: createLoopingNoiseBuffer(context, 'brown', 11),
  }

  const activeLoopSources: Array<{ stop: () => void }> = []
  let disposed = false
  let enabled = false
  let waveTimer: number | null = null
  let gullTimer: number | null = null
  let firstWaveScheduled = false
  let firstGullScheduled = false

  const connectPanned = (node: AudioNode, panValue: number, dest: AudioNode): AudioNode => {
    if (typeof context.createStereoPanner === 'function') {
      const panner = context.createStereoPanner()
      panner.pan.value = Math.max(-0.9, Math.min(0.9, panValue))
      node.connect(panner)
      panner.connect(dest)
      return panner
    }
    node.connect(dest)
    return node
  }

  const createBed = (
    kind: 'pink' | 'brown',
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    gainValue: number,
    panValue: number,
    playbackRate: number,
  ): BiquadFilterNode => {
    const src = context.createBufferSource()
    src.buffer = noiseBuffers[kind]
    src.loop = true
    src.playbackRate.value = playbackRate

    const filter = context.createBiquadFilter()
    filter.type = filterType
    filter.frequency.value = freq
    filter.Q.value = q

    const gain = context.createGain()
    gain.gain.value = gainValue

    src.connect(filter)
    filter.connect(gain)
    connectPanned(gain, panValue, master)

    src.start(0, Math.random() * 7)
    activeLoopSources.push(src)
    return filter
  }

  // 极轻的远海地平线底床（为拍岸轻浪留出充足呼吸与静音反差）
  const roarFilter = createBed('brown', 'lowpass', 140, 0.5, 0.065, 0, 0.8)
  createBed('pink', 'bandpass', 280, 0.45, 0.012, 0, 0.92)

  // 用极慢的 LFO 呼吸调节远海低通，保持自然流动感
  if (typeof context.createOscillator === 'function') {
    const swellLfo = context.createOscillator()
    swellLfo.type = 'sine'
    swellLfo.frequency.value = 0.06
    const swellDepth = context.createGain()
    swellDepth.gain.value = 20
    swellLfo.connect(swellDepth)
    swellDepth.connect(roarFilter.frequency)
    swellLfo.start()
    activeLoopSources.push(swellLfo)
  }

  const createVoiceInput = (
    level: number,
    panValue: number,
    airCutoff: number,
    wetSend: number,
  ): GainNode => {
    const input = context.createGain()
    input.gain.value = level
    const airLowpass = context.createBiquadFilter()
    airLowpass.type = 'lowpass'
    airLowpass.frequency.value = airCutoff
    input.connect(airLowpass)
    const outNode = connectPanned(airLowpass, panValue, master)
    if (echoSend) {
      const send = context.createGain()
      send.gain.value = wetSend
      outNode.connect(send)
      send.connect(echoSend)
    }
    return input
  }

  const scheduleEnvelope = (
    into: AudioNode,
    peak: number,
    attack: number,
    release: number,
    when: number,
  ): GainNode => {
    const env = context.createGain()
    env.gain.setValueAtTime(0.0001, when)
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, when + attack + release)
    env.connect(into)
    return env
  }

  const scheduleSmoothCurve = (
    into: AudioNode,
    peak: number,
    duration: number,
    crestRatio: number,
    when: number,
  ): GainNode => {
    const env = context.createGain()
    env.gain.value = 0
    const curve = generateBeachWaveCurve(64, peak, crestRatio)
    if (typeof env.gain.setValueCurveAtTime === 'function') {
      env.gain.setValueCurveAtTime(curve, when, duration)
    } else {
      const crestAt = when + duration * crestRatio
      env.gain.setValueAtTime(0, when)
      env.gain.linearRampToValueAtTime(peak, crestAt)
      env.gain.linearRampToValueAtTime(0, when + duration)
    }
    env.connect(into)
    return env
  }

  const triggerBeachLayer = (opts: {
    into: AudioNode
    kind: 'pink' | 'brown'
    filterType: BiquadFilterType
    freqStart: number
    freqPeak: number
    freqEnd: number
    q: number
    peak: number
    duration: number
    crestRatio: number
    when: number
    ceilingHz?: number
  }): void => {
    const src = context.createBufferSource()
    src.buffer = noiseBuffers[opts.kind]
    src.loop = true

    const filter = context.createBiquadFilter()
    filter.type = opts.filterType
    filter.frequency.setValueAtTime(opts.freqStart, opts.when)
    filter.frequency.linearRampToValueAtTime(
      opts.freqPeak,
      opts.when + opts.duration * opts.crestRatio,
    )
    filter.frequency.linearRampToValueAtTime(opts.freqEnd, opts.when + opts.duration)
    filter.Q.value = opts.q

    src.connect(filter)
    let tail: AudioNode = filter
    if (opts.ceilingHz !== undefined) {
      const ceiling = context.createBiquadFilter()
      ceiling.type = 'lowpass'
      ceiling.frequency.value = opts.ceilingHz
      ceiling.Q.value = 0.5
      filter.connect(ceiling)
      tail = ceiling
    }

    tail.connect(
      scheduleSmoothCurve(opts.into, opts.peak, opts.duration, opts.crestRatio, opts.when),
    )
    src.start(opts.when, Math.random() * 6)
    src.stop(opts.when + opts.duration + 0.08)
  }

  let waveSetIndex = 0
  // 沙滩轻浪：涌起 → 湿沙铺开 → 退潮回落，两翼沿海岸线斜向滚过
  const playWave = (): void => {
    if (disposed || !enabled || context.state !== 'running') return
    const now = context.currentTime
    // 大小浪自然交替的涌浪组起伏
    const setScale = (0.82 + 0.24 * Math.sin(waveSetIndex * 1.15)) * (0.9 + Math.random() * 0.2)
    waveSetIndex += 1
    const dir = Math.random() < 0.5 ? -1 : 1
    const baseDur = 4.8 + Math.random() * 0.8

    const triggerWing = (delay: number, pan: number, wingScale: number): void => {
      const start = now + delay
      const scale = setScale * wingScale
      const voice = createVoiceInput(scale, pan, 4200, 0.22)

      // 1. 柔和低频涌浪体（brown lowpass）
      triggerBeachLayer({
        into: voice,
        kind: 'brown',
        filterType: 'lowpass',
        freqStart: 110,
        freqPeak: 400 + Math.random() * 50,
        freqEnd: 120,
        q: 0.5,
        peak: 0.42,
        duration: baseDur,
        crestRatio: 0.36,
        when: start,
      })

      // 2. 漫沙泡沫铺开与退潮回落（pink bandpass + 柔化低通）
      triggerBeachLayer({
        into: voice,
        kind: 'pink',
        filterType: 'bandpass',
        freqStart: 360,
        freqPeak: 1050 + Math.random() * 200,
        freqEnd: 240,
        q: 0.45,
        peak: 0.24,
        duration: baseDur * 0.82,
        crestRatio: 0.3,
        when: start + 0.55 + Math.random() * 0.2,
        ceilingHz: 2400,
      })

      // 3. 湿沙细沫轻拂（pink 带限：1300-3200Hz，摒弃刺耳原始白噪）
      triggerBeachLayer({
        into: voice,
        kind: 'pink',
        filterType: 'highpass',
        freqStart: 1300,
        freqPeak: 1550,
        freqEnd: 1250,
        q: 0.5,
        peak: 0.04,
        duration: baseDur * 0.58,
        crestRatio: 0.26,
        when: start + 0.8 + Math.random() * 0.2,
        ceilingHz: 3200,
      })
    }

    // 主翼先到、副翼紧随铺开，形成海岸线滚动立体感
    triggerWing(0, dir * -0.36, 1)
    triggerWing(0.22 + Math.random() * 0.1, dir * 0.36, 0.82)
  }

  // 银鸥双共振峰颤音鸣叫（"kee-ow" 连叫 2-4 声）
  const playGull = (): void => {
    if (disposed || !enabled || context.state !== 'running') return
    if (typeof context.createOscillator !== 'function') return

    const pan = (Math.random() < 0.5 ? -1 : 1) * (0.32 + Math.random() * 0.46)
    const airCut = 3400 + Math.random() * 2800
    const wet = 0.42 + Math.random() * 0.16
    const voice = createVoiceInput(0.5 + Math.random() * 0.16, pan, airCut, wet)

    const calls = 2 + Math.floor(Math.random() * 3)
    const topFreq = 920 + Math.random() * 260
    let when = context.currentTime

    for (let i = 0; i < calls; i += 1) {
      const dur = (i === 0 ? 0.38 : 0.18) + Math.random() * 0.1
      const peak = 0.2 * (1 - i * 0.12)

      const formantA = context.createBiquadFilter()
      formantA.type = 'bandpass'
      formantA.frequency.value = 1350 + Math.random() * 150
      formantA.Q.value = 4

      const formantB = context.createBiquadFilter()
      formantB.type = 'bandpass'
      formantB.frequency.value = 2900
      formantB.Q.value = 6

      const env = scheduleEnvelope(voice, peak, 0.035, dur, when)
      formantA.connect(env)
      formantB.connect(env)

      const layers: ReadonlyArray<readonly [OscillatorType, number, number]> = [
        ['sawtooth', 1, 1],
        ['square', 2.01, 0.26],
      ]

      for (const [type, mult, level] of layers) {
        const osc = context.createOscillator()
        const oscGain = context.createGain()
        osc.type = type
        oscGain.gain.value = level

        osc.frequency.setValueAtTime(topFreq * 0.72 * mult, when)
        osc.frequency.linearRampToValueAtTime(
          topFreq * (1 - i * 0.035) * mult,
          when + dur * 0.28,
        )
        osc.frequency.exponentialRampToValueAtTime(topFreq * 0.58 * mult, when + dur)

        const vibrato = context.createOscillator()
        const vibGain = context.createGain()
        vibrato.frequency.value = 34 + Math.random() * 12
        vibGain.gain.value = topFreq * 0.045 * mult
        vibrato.connect(vibGain)
        vibGain.connect(osc.frequency)

        osc.connect(oscGain)
        oscGain.connect(formantA)
        oscGain.connect(formantB)

        osc.start(when)
        vibrato.start(when)
        osc.stop(when + dur + 0.08)
        vibrato.stop(when + dur + 0.08)
      }

      when += dur + 0.07 + Math.random() * 0.12
    }
  }

  const scheduleNextWave = (delayMs: number): void => {
    if (disposed) return
    waveTimer = window.setTimeout(() => {
      if (enabled && context.state === 'running') playWave()
      scheduleNextWave(6800 + Math.random() * 2000)
    }, delayMs)
  }

  const scheduleNextGull = (delayMs: number): void => {
    if (disposed) return
    gullTimer = window.setTimeout(() => {
      if (enabled && context.state === 'running') playGull()
      scheduleNextGull(8000 + Math.random() * 7000)
    }, delayMs)
  }

  const startEventLoopsIfRunning = (): void => {
    if (disposed || !enabled || context.state !== 'running') return
    if (!firstWaveScheduled) {
      firstWaveScheduled = true
      scheduleNextWave(300 + Math.random() * 300)
    }
    if (!firstGullScheduled) {
      firstGullScheduled = true
      scheduleNextGull(1800 + Math.random() * 1000)
    }
  }

  const applyMasterGain = (on: boolean): void => {
    const now = context.currentTime
    const target = on ? TARGET_MASTER_GAIN : 0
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
      if (waveTimer !== null) window.clearTimeout(waveTimer)
      if (gullTimer !== null) window.clearTimeout(gullTimer)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
      const now = context.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(0, now + 0.5)
      window.setTimeout(() => {
        for (const source of activeLoopSources) {
          try {
            source.stop()
          } catch {
            // 已停止。
          }
        }
        try {
          void context.close()
        } catch {
          // 已关闭。
        }
      }, 600)
    },
  }
}
