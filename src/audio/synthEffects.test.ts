import { describe, expect, it } from 'vitest'
import * as synth from './synthEffects'

/**
 * 一个只记账的假 AudioContext：每个合成音效排进时间轴的节点、参数变化都记下来，检查
 * ①不抛错；②指数渐变的目标值都 > 0（真浏览器里 ≤ 0 会直接抛错）；③每个声源都 start 了且有限时长。
 */
function fakeContext() {
  const problems: string[] = []
  const sources: { started: boolean; stopAt: number | null; buffer: boolean }[] = []
  let latest = 0
  const param = (name: string) => ({
    value: 0,
    setValueAtTime(value: number, at: number) {
      if (!Number.isFinite(value) || !Number.isFinite(at))
        problems.push(`${name}: set ${value} @ ${at}`)
      latest = Math.max(latest, at)
    },
    exponentialRampToValueAtTime(value: number, at: number) {
      if (!(value > 0)) problems.push(`${name}: exponential ramp to ${value}`)
      latest = Math.max(latest, at)
    },
    linearRampToValueAtTime(value: number, at: number) {
      if (!Number.isFinite(value)) problems.push(`${name}: linear ramp to ${value}`)
      latest = Math.max(latest, at)
    },
    cancelScheduledValues() {},
  })
  const node = () => ({
    connect(next: unknown) {
      return next
    },
  })
  const source = (buffer: boolean) => {
    const entry = { started: false, stopAt: null as number | null, buffer }
    sources.push(entry)
    return {
      ...node(),
      start() {
        entry.started = true
      },
      stop(at: number) {
        entry.stopAt = at
      },
    }
  }
  const ctx = {
    currentTime: 10,
    sampleRate: 8000,
    createGain: () => ({ ...node(), gain: param('gain') }),
    createBiquadFilter: () => ({
      ...node(),
      type: '',
      frequency: param('frequency'),
      Q: param('Q'),
    }),
    createOscillator: () => ({
      ...source(false),
      type: '',
      frequency: param('frequency'),
      detune: param('detune'),
    }),
    createBufferSource: () => ({ ...source(true), buffer: null as unknown }),
    createBuffer: (_channels: number, length: number) => {
      const data = new Float32Array(length)
      return { duration: length / 8000, getChannelData: () => data }
    },
  }
  return { ctx: ctx as unknown as AudioContext, problems, sources, latest: () => latest }
}

describe('发射的合成音效（规划 1.16.0 §4.4）', () => {
  const effects = {
    launchWarning: synth.launchWarning,
    launchMark: synth.launchMark,
    launchTick: synth.launchTick,
    launchTickFinal: synth.launchTickFinal,
    launchRumble: synth.launchRumble,
    launchIgnite: synth.launchIgnite,
    launchLiftoff: synth.launchLiftoff,
  }

  for (const [name, effect] of Object.entries(effects))
    it(`${name} schedules a valid Web Audio graph`, () => {
      const fake = fakeContext()
      expect(() => effect(fake.ctx, {} as AudioNode)).not.toThrow()
      expect(fake.problems).toEqual([])
      expect(fake.sources.length).toBeGreaterThan(0)
      for (const one of fake.sources) expect(one.started).toBe(true)
      // 振荡器必须有停止时间（否则一直占着）；噪声缓冲放完自己停。
      for (const one of fake.sources) if (!one.buffer) expect(one.stopAt).not.toBeNull()
    })

  it('makes the countdown sounds short and the engine sounds long', () => {
    const length = (effect: synth.SynthEffect) => {
      const fake = fakeContext()
      effect(fake.ctx, {} as AudioNode)
      return fake.latest() - 10
    }
    expect(length(synth.launchTick)).toBeLessThan(0.3)
    expect(length(synth.launchTickFinal)).toBeLessThan(0.5)
    expect(length(synth.launchMark)).toBeLessThan(2)
    // 隆隆要一直响到点火（T-7 → T-3 之后）；点火要接到离座之后；升空要远去十几秒。
    expect(length(synth.launchRumble)).toBeGreaterThan(4)
    expect(length(synth.launchIgnite)).toBeGreaterThan(3)
    expect(length(synth.launchLiftoff)).toBeGreaterThan(12)
  })
})
