/**
 * 合成音效（Web Audio，不用音频文件）：货轮汽笛、发射倒计时的嘀声、点火的低频轰鸣、升空的轰鸣。
 *
 * 为什么不用现成的音频素材压低音调：货轮汽笛原来是把「咬钩」那一声小木鱼压低音调，既不像汽笛、
 * 也响不起来（`HTMLAudioElement.volume` 最大 1，素材本身就轻）。这里直接合成，响度由
 * `AudioManager.playSynth` 给的总音量节点控制，叠一个压缩器把峰值压住、整体推高。
 *
 * 每个函数只负责把声音「排进」`ctx` 的时间轴，调用后立刻返回；`out` 是已经接好音量的输出节点。
 */
export type SynthEffect = (ctx: AudioContext, out: AudioNode) => void

function envelope(
  gain: GainNode,
  start: number,
  attack: number,
  hold: number,
  release: number,
  peak: number,
) {
  gain.gain.cancelScheduledValues(start)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(peak, start + attack)
  gain.gain.setValueAtTime(peak, start + attack + hold)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + hold + release)
}

/** 一声低沉的汽笛：两个相差一个小三度的锯齿波叠起来，过低通，慢起慢收。 */
function blast(
  ctx: AudioContext,
  out: AudioNode,
  start: number,
  seconds: number,
  pitch: number,
  peak: number,
) {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1100
  filter.Q.value = 0.8
  const gain = ctx.createGain()
  envelope(gain, start, 0.09, seconds, 0.35, peak)
  filter.connect(gain).connect(out)
  for (const [ratio, level] of [
    [1, 0.5],
    [1.2, 0.4],
    [0.5, 0.45],
    [2, 0.12],
  ] as const) {
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.value = pitch * ratio
    const mix = ctx.createGain()
    mix.gain.value = level
    osc.connect(mix).connect(filter)
    osc.start(start)
    osc.stop(start + 0.09 + seconds + 0.4)
  }
}

/** 货轮到了：三声长鸣。 */
export const horn: SynthEffect = (ctx, out) => {
  const t = ctx.currentTime + 0.02
  blast(ctx, out, t, 1.1, 110, 1)
  blast(ctx, out, t + 1.8, 1.1, 110, 1)
  blast(ctx, out, t + 3.6, 0.5, 110, 0.9)
}

/** 货轮走了：两声。 */
export const hornLeave: SynthEffect = (ctx, out) => {
  const t = ctx.currentTime + 0.02
  blast(ctx, out, t, 0.8, 98, 0.95)
  blast(ctx, out, t + 1.4, 0.8, 98, 0.95)
}

// ─── 海上发射台（规划 1.16.0 §4.4）────────────────────────────────────────────────────────
// 一次发射的声音时间轴（T-几 = 距离离座的秒数）：
//   T-20 警报（提示钟 + 两声扫频警笛）→ T-10 双音报时 → T-9…T-4 每秒「嘀」→ T-7 低频隆隆开始渐强
//   → T-3 点火爆燃（一记闷响 + 推力轰鸣爬升），T-3…T-1 更高更急的「嘀」→ T-0 升空：最响的宽带轰鸣
//   带噼啪声，十几秒里越来越闷、越来越远。

/** 一个带泛音、指数衰减的钟声音（提示钟、报时用）。 */
function bell(
  ctx: AudioContext,
  out: AudioNode,
  start: number,
  pitch: number,
  seconds: number,
  peak: number,
) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds)
  gain.connect(out)
  for (const [ratio, level, type] of [
    [1, 0.7, 'sine'],
    [2, 0.22, 'sine'],
    [3.01, 0.1, 'triangle'],
  ] as const) {
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.value = pitch * ratio
    const mix = ctx.createGain()
    mix.gain.value = level
    osc.connect(mix).connect(gain)
    osc.start(start)
    osc.stop(start + seconds + 0.05)
  }
}

/** 干脆的电子「嘀」：正弦 + 一点高八度，短包络。 */
function beep(
  ctx: AudioContext,
  out: AudioNode,
  start: number,
  pitch: number,
  seconds: number,
  peak: number,
) {
  const gain = ctx.createGain()
  envelope(gain, start, 0.004, seconds, 0.05, peak)
  gain.connect(out)
  for (const [ratio, level, type] of [
    [1, 0.8, 'sine'],
    [2, 0.18, 'triangle'],
  ] as const) {
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.value = pitch * ratio
    const mix = ctx.createGain()
    mix.gain.value = level
    osc.connect(mix).connect(gain)
    osc.start(start)
    osc.stop(start + seconds + 0.1)
  }
}

/** 噪声缓冲：`brown` 是积分过的红噪声（低沉的隆隆），否则是白噪声；`crackle` 撒上稀疏的尖脉冲（火箭的噼啪声）。 */
function noise(
  ctx: AudioContext,
  seconds: number,
  kind: 'white' | 'brown' = 'white',
  crackle = 0,
): AudioBufferSourceNode {
  const buffer = ctx.createBuffer(
    1,
    Math.max(1, Math.floor(ctx.sampleRate * seconds)),
    ctx.sampleRate,
  )
  const data = buffer.getChannelData(0)
  let last = 0
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1
    if (kind === 'brown') {
      last = (last + 0.02 * white) / 1.02
      data[i] = last * 3.5
    } else data[i] = white
    if (crackle > 0 && Math.random() < crackle)
      data[i] = (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 0.6)
  }
  const source = ctx.createBufferSource()
  source.buffer = buffer
  return source
}

/** 倒计时开始（T-20）：三音上行的提示钟，接两声上扬的扫频警笛「呜——呜——」。 */
export const launchWarning: SynthEffect = (ctx, out) => {
  const t = ctx.currentTime + 0.02
  ;[523.25, 659.25, 783.99].forEach((pitch, i) => bell(ctx, out, t + i * 0.22, pitch, 1.1, 0.45))
  for (let i = 0; i < 2; i++) {
    const start = t + 0.95 + i * 1.45
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 2000
    filter.Q.value = 1.2
    const gain = ctx.createGain()
    envelope(gain, start, 0.06, 0.95, 0.3, 0.5)
    filter.connect(gain).connect(out)
    for (const [type, detune] of [
      ['square', 0],
      ['sawtooth', 7],
    ] as const) {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.detune.value = detune
      osc.frequency.setValueAtTime(360, start)
      osc.frequency.exponentialRampToValueAtTime(740, start + 0.85)
      osc.frequency.setValueAtTime(740, start + 1.05)
      const mix = ctx.createGain()
      mix.gain.value = 0.5
      osc.connect(mix).connect(filter)
      osc.start(start)
      osc.stop(start + 1.4)
    }
  }
}

/** 整十秒报时（T-10）：「叮——咚」两声钟，和每秒的「嘀」明显不同。 */
export const launchMark: SynthEffect = (ctx, out) => {
  const t = ctx.currentTime + 0.01
  bell(ctx, out, t, 880, 0.9, 0.55)
  bell(ctx, out, t + 0.28, 659.25, 1.2, 0.55)
}

/** 最后十秒的每一秒（T-9…T-4）：干脆的「嘀」。 */
export const launchTick: SynthEffect = (ctx, out) => {
  beep(ctx, out, ctx.currentTime + 0.01, 1040, 0.07, 0.65)
}

/** 最后三秒（T-3、T-2、T-1）：更高、更急的两连「嘀嘀」（点火的轰鸣里也听得见）。 */
export const launchTickFinal: SynthEffect = (ctx, out) => {
  const t = ctx.currentTime + 0.01
  beep(ctx, out, t, 1480, 0.06, 0.8)
  beep(ctx, out, t + 0.13, 1480, 0.06, 0.7)
}

/** 点火前的低频隆隆（T-7 起）：红噪声过低通、截止频率和音量一起慢慢往上推，接到点火。 */
export const launchRumble: SynthEffect = (ctx, out) => {
  const start = ctx.currentTime + 0.02
  const lead = 4.2
  const source = noise(ctx, lead + 1.6, 'brown')
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(70, start)
  filter.frequency.exponentialRampToValueAtTime(260, start + lead)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(0.85, start + lead)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + lead + 1.4)
  source.connect(filter).connect(gain).connect(out)
  source.start(start)
  source.stop(start + lead + 1.6)
  // 很低的正弦：音高随压力一点点升高，像管路里在加压。
  const sub = ctx.createOscillator()
  sub.type = 'sine'
  sub.frequency.setValueAtTime(34, start)
  sub.frequency.linearRampToValueAtTime(48, start + lead)
  const subGain = ctx.createGain()
  subGain.gain.setValueAtTime(0.0001, start)
  subGain.gain.exponentialRampToValueAtTime(0.6, start + lead)
  subGain.gain.exponentialRampToValueAtTime(0.0001, start + lead + 1.2)
  sub.connect(subGain).connect(out)
  sub.start(start)
  sub.stop(start + lead + 1.4)
  // 排气的嘶嘶声（高通噪声，很轻）。
  const hiss = noise(ctx, lead + 0.8)
  const high = ctx.createBiquadFilter()
  high.type = 'highpass'
  high.frequency.value = 3500
  const hissGain = ctx.createGain()
  envelope(hissGain, start, 1.2, lead - 1.4, 0.6, 0.08)
  hiss.connect(high).connect(hissGain).connect(out)
  hiss.start(start)
  hiss.stop(start + lead + 0.8)
}

/** 点火（T-3）：一记闷响（低频正弦急速下滑 + 宽带噪声爆一下），随后推力轰鸣三秒里一路爬升，交给升空。 */
export const launchIgnite: SynthEffect = (ctx, out) => {
  const start = ctx.currentTime + 0.02
  const thump = ctx.createOscillator()
  thump.type = 'sine'
  thump.frequency.setValueAtTime(130, start)
  thump.frequency.exponentialRampToValueAtTime(36, start + 0.35)
  const thumpGain = ctx.createGain()
  thumpGain.gain.setValueAtTime(0.0001, start)
  thumpGain.gain.exponentialRampToValueAtTime(1, start + 0.012)
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9)
  thump.connect(thumpGain).connect(out)
  thump.start(start)
  thump.stop(start + 1)
  const burst = noise(ctx, 1)
  const burstFilter = ctx.createBiquadFilter()
  burstFilter.type = 'lowpass'
  burstFilter.frequency.setValueAtTime(4000, start)
  burstFilter.frequency.exponentialRampToValueAtTime(500, start + 0.5)
  const burstGain = ctx.createGain()
  burstGain.gain.setValueAtTime(0.0001, start)
  burstGain.gain.exponentialRampToValueAtTime(0.9, start + 0.01)
  burstGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.7)
  burst.connect(burstFilter).connect(burstGain).connect(out)
  burst.start(start)
  burst.stop(start + 1)
  // 推力轰鸣：红噪声 + 白噪声，截止频率 250 → 1100 Hz、音量一路往上，到离座（3 秒后）交给升空的轰鸣。
  const roar = noise(ctx, 4.4, 'brown')
  const hiss = noise(ctx, 4.4, 'white', 0.0006)
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(250, start + 0.1)
  filter.frequency.exponentialRampToValueAtTime(1100, start + 3)
  const hissMix = ctx.createGain()
  hissMix.gain.value = 0.18
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(0.35, start + 0.25)
  gain.gain.exponentialRampToValueAtTime(0.9, start + 3)
  gain.gain.setValueAtTime(0.9, start + 3.2)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 4.3)
  roar.connect(filter)
  hiss.connect(hissMix).connect(filter)
  filter.connect(gain).connect(out)
  roar.start(start)
  hiss.start(start)
  roar.stop(start + 4.4)
  hiss.stop(start + 4.4)
}

/**
 * 升空（T-0）：最响的一阵——红噪声的隆隆 + 带噼啪脉冲的宽带噪声 + 低频锯齿，音量带一点慢抖动（7 Hz），
 * 低通的截止频率 2.6 kHz → 200 Hz 慢慢收，十几秒里越来越闷、越来越远。
 */
export const launchLiftoff: SynthEffect = (ctx, out) => {
  const start = ctx.currentTime + 0.02
  const seconds = 16
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(2600, start)
  filter.frequency.exponentialRampToValueAtTime(900, start + 5)
  filter.frequency.exponentialRampToValueAtTime(200, start + seconds - 1)
  filter.Q.value = 0.5
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(1, start + 0.35)
  gain.gain.setValueAtTime(1, start + 3)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds)
  // 慢抖动：轰鸣不是一条平线，一阵一阵地涌。
  const wobble = ctx.createGain()
  wobble.gain.value = 0.85
  const lfo = ctx.createOscillator()
  lfo.type = 'sine'
  lfo.frequency.value = 7
  const depth = ctx.createGain()
  depth.gain.value = 0.15
  lfo.connect(depth).connect(wobble.gain)
  lfo.start(start)
  lfo.stop(start + seconds)
  filter.connect(wobble).connect(gain).connect(out)
  const roar = noise(ctx, seconds, 'brown')
  roar.connect(filter)
  roar.start(start)
  const crackle = noise(ctx, seconds, 'white', 0.002)
  const crackleMix = ctx.createGain()
  crackleMix.gain.value = 0.32
  crackle.connect(crackleMix).connect(filter)
  crackle.start(start)
  const sub = ctx.createOscillator()
  sub.type = 'sawtooth'
  sub.frequency.setValueAtTime(62, start)
  sub.frequency.exponentialRampToValueAtTime(34, start + 12)
  const lowpass = ctx.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 180
  const subGain = ctx.createGain()
  envelope(subGain, start, 0.3, 3, 10, 0.8)
  sub.connect(lowpass).connect(subGain).connect(out)
  sub.start(start)
  sub.stop(start + 14)
}
