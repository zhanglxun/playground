import { afterEach, describe, expect, it, vi } from 'vitest'

import { HIGH_TIDE, LOW_TIDE } from './tidalTerrain'
import {
  MUD_LOOP,
  REED_LOOP,
  createTidalSoundscape,
  tidalSoundMix,
  type TidalSoundFrame,
} from './tidalSoundscape'

const day = (level: number, extra: Partial<TidalSoundFrame> = {}): TidalSoundFrame => ({
  level,
  falling: 1,
  daylight: 0.8,
  rain: 0,
  ...extra,
})

describe('滩涂声景的混音', () => {
  it('满潮时海浪近而亮、泥滩安静；最低潮时海浪远而闷、泥滩冒泡最响', () => {
    const high = tidalSoundMix(day(HIGH_TIDE))
    const low = tidalSoundMix(day(LOW_TIDE))
    expect(high.surf).toBeCloseTo(1, 6)
    expect(high.mud).toBe(0)
    expect(low.surf).toBeLessThan(0.5)
    expect(low.surfCutoff).toBeLessThan(high.surfCutoff)
    expect(low.mud).toBeGreaterThan(0.95)
  })

  it('退潮时泥滩比涨潮时热闹；下雨把它压下去', () => {
    const ebb = tidalSoundMix(day(LOW_TIDE + 0.3, { falling: 1 }))
    const flood = tidalSoundMix(day(LOW_TIDE + 0.3, { falling: 0 }))
    const rain = tidalSoundMix(day(LOW_TIDE + 0.3, { falling: 1, rain: 1 }))
    expect(ebb.mud).toBeGreaterThan(flood.mud)
    expect(rain.mud).toBeLessThan(ebb.mud * 0.5)
  })

  it('海鸥白天叫、低潮叫得勤，夜里不叫', () => {
    expect(tidalSoundMix(day(LOW_TIDE)).gullEvery).toBeLessThan(
      tidalSoundMix(day(HIGH_TIDE)).gullEvery,
    )
    expect(tidalSoundMix(day(HIGH_TIDE)).gullEvery).toBeLessThan(30)
    expect(tidalSoundMix(day(HIGH_TIDE, { daylight: 0 })).gullEvery).toBe(Infinity)
  })
})

describe('新合成的两条循环', () => {
  const sr = 22050
  for (const [name, source] of [
    ['泥滩冒泡', MUD_LOOP],
    ['芦苇风', REED_LOOP],
  ] as const) {
    it(`${name}：10 秒以上、归一化、没有坏值、首尾接得上`, () => {
      if (!('pcm' in source)) throw new Error('应是程序合成')
      const pcm = source.pcm(sr)
      expect(pcm.length / sr).toBeGreaterThan(9.5)
      let peak = 0
      for (const v of pcm) {
        expect(Number.isFinite(v)).toBe(true)
        peak = Math.max(peak, Math.abs(v))
      }
      expect(peak).toBeCloseTo(1, 4)
      // 首尾样本的跳变不比循环内部常见的跳变大很多（不会"咔"一声）。
      const steps: number[] = []
      for (let i = 1; i < pcm.length; i += 7) steps.push(Math.abs(pcm[i]! - pcm[i - 1]!))
      steps.sort((a, b) => a - b)
      const p99 = steps[Math.floor(steps.length * 0.99)]!
      expect(Math.abs(pcm[0]! - pcm[pcm.length - 1]!)).toBeLessThanOrEqual(p99 * 1.5)
    })
  }
})

describe('声景运行', () => {
  afterEach(() => vi.useRealTimers())

  function host(level = 0.5) {
    const calls: number[] = []
    return {
      calls,
      playSynth: (_effect: unknown, gain = 1) => {
        calls.push(gain)
        return true
      },
      effectsLevel: () => level,
    }
  }

  it('满潮只起海浪和芦苇两条持续声；低潮再加泥滩', () => {
    const h = host()
    const scape = createTidalSoundscape(h)
    scape.update(day(HIGH_TIDE), 0.016)
    // 两条循环各请求一次（假宿主不回调，所以不会重复，直到 1 秒重试）。
    expect(h.calls.length).toBe(2)
    scape.dispose()
    const h2 = host()
    const low = createTidalSoundscape(h2)
    low.update(day(LOW_TIDE), 0.016)
    expect(h2.calls.length).toBe(3)
    low.dispose()
  })

  it('白天一分钟里叫几次海鸥，夜里一次都不叫；关掉音效就什么都不放', () => {
    const count = (frame: TidalSoundFrame, level = 0.5) => {
      const h = host(level)
      const scape = createTidalSoundscape(h)
      // 先放掉持续声的那几次请求。
      scape.update(frame, 0)
      const before = h.calls.length
      for (let t = 0; t < 60; t += 0.1) scape.update(frame, 0.1)
      scape.dispose()
      // 持续声每秒重试一次（假宿主不回调）：只数海鸥那几次（增益和持续声的 1 不同）。
      return h.calls.slice(before).filter((g) => g !== 1).length
    }
    const dayCalls = count(day(LOW_TIDE))
    expect(dayCalls).toBeGreaterThanOrEqual(4)
    expect(dayCalls).toBeLessThanOrEqual(15)
    expect(count(day(LOW_TIDE, { daylight: 0 }))).toBe(0)
    expect(count(day(LOW_TIDE), 0)).toBe(0)
  })
})
