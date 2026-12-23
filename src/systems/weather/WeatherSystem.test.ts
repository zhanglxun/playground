import { describe, expect, it } from 'vitest'
import { dayFractionForLabel, TIME_OF_DAY_LABELS } from '../../domain/weather/dayCycle'
import { DEFAULT_WEATHER_SAVE_STATE } from '../../domain/weather/Weather'
import { longNightDayFraction, WeatherSystem } from './WeatherSystem'
import type { WeatherPalette } from '../../domain/weather/Weather'

const palette: WeatherPalette = {
  sky: {
    sunny: { day: 0xffffff, night: 0x000010 },
    cloudy: { day: 0xcccccc, night: 0x000010 },
    rain: { day: 0x888888, night: 0x000010 },
    fog: { day: 0xdddddd, night: 0x000010 },
  },
  twilightSky: { dawn: 0xc3b0c6, dusk: 0xd49a94 },
  fogRange: {
    sunny: { near: 0.2, far: 2.6 },
    cloudy: { near: 0.05, far: 1.8 },
    rain: { near: -0.1, far: 1.2 },
    fog: { near: -0.5, far: 0.75 },
  },
  sunIntensity: { sunny: 3, cloudy: 2, rain: 1.2, fog: 0.8 },
  weatherWeights: { sunny: 1, cloudy: 0, rain: 0, fog: 0 },
}

describe('WeatherSystem', () => {
  it('手动召唤彩虹并重新计时，到期后消失', () => {
    const system = new WeatherSystem(palette, () => 0.5)
    system.showRainbow()
    expect(system.getState().rainbowRemainingSeconds).toBe(40)
    system.update(30, 30)
    expect(system.getState().rainbowActive).toBe(true)
    system.showRainbow()
    expect(system.getState().rainbowRemainingSeconds).toBe(40)
    system.update(40, 70)
    expect(system.getState().rainbowActive).toBe(false)
    expect(system.getState().rainbowRemainingSeconds).toBe(0)
  })

  it('starts sunny/calm/spring and stays there without ticking', () => {
    const system = new WeatherSystem(palette, () => 0)
    const state = system.getState()
    expect(state.baseWeather).toBe('sunny')
    expect(state.windLevel).toBe('calm')
    expect(state.season).toBe('spring')
  })

  it('transitions to the only non-zero weighted weather once the timer elapses', () => {
    const rainOnlyPalette: WeatherPalette = {
      ...palette,
      weatherWeights: { sunny: 0, cloudy: 0, rain: 1, fog: 0 },
    }
    const system = new WeatherSystem(rainOnlyPalette, () => 0.5, {
      minWeatherDurationSeconds: 10,
      maxWeatherDurationSeconds: 10,
    })
    system.update(10, 10)
    expect(system.getState().baseWeather).toBe('rain')
    expect(system.getState().previousWeather).toBe('sunny')
  })

  it('advances transitionProgress smoothly after a weather change', () => {
    const rainOnlyPalette: WeatherPalette = {
      ...palette,
      weatherWeights: { sunny: 0, cloudy: 0, rain: 1, fog: 0 },
    }
    const system = new WeatherSystem(rainOnlyPalette, () => 0.5, {
      minWeatherDurationSeconds: 10,
      maxWeatherDurationSeconds: 10,
      transitionDurationSeconds: 4,
    })
    system.update(10, 10)
    system.update(2, 12)
    expect(system.getState().transitionProgress).toBeCloseTo(0.5)
  })

  it('advances season after seasonLengthDays worth of game time', () => {
    const system = new WeatherSystem(palette, () => 0, {
      dayLengthSeconds: 100,
      seasonLengthDays: 2,
    })
    system.update(199, 199)
    expect(system.getState().season).toBe('spring')
    system.update(2, 201)
    expect(system.getState().season).toBe('summer')
  })

  it('round-trips through getSnapshot/restore including a JSON hop', () => {
    const system = new WeatherSystem(palette, () => 0.5, {
      minWeatherDurationSeconds: 5,
      maxWeatherDurationSeconds: 5,
    })
    system.update(6, 6)
    const snapshot = JSON.parse(JSON.stringify(system.getSnapshot()))
    const restored = new WeatherSystem(palette, () => 0)
    restored.restore(snapshot)
    expect(restored.getSnapshot()).toEqual(system.getSnapshot())
  })

  it('rejects an unknown baseWeather on restore', () => {
    const system = new WeatherSystem(palette)
    expect(() =>
      system.restore({
        baseWeather: 'blizzard' as never,
        stateElapsedSeconds: 0,
        nextTransitionInSeconds: 10,
        windLevel: 'calm',
        seasonIndex: 0,
        seasonElapsedDays: 0,
      }),
    ).toThrow()
  })
})

describe('WeatherSystem.forceWeather 锁定与恢复', () => {
  const palette: WeatherPalette = {
    sky: {
      sunny: { day: 0xffffff, night: 0x000010 },
      cloudy: { day: 0xcccccc, night: 0x000010 },
      rain: { day: 0x888888, night: 0x000010 },
      fog: { day: 0xdddddd, night: 0x000010 },
    },
    twilightSky: { dawn: 0xc3b0c6, dusk: 0xd49a94 },
    fogRange: {
      sunny: { near: 0.2, far: 2.6 },
      cloudy: { near: 0.05, far: 1.8 },
      rain: { near: -0.1, far: 1.2 },
      fog: { near: -0.5, far: 0.75 },
    },
    sunIntensity: { sunny: 3, cloudy: 2, rain: 1.2, fog: 0.8 },
    weatherWeights: { sunny: 1, cloudy: 1, rain: 1, fog: 0 },
    windWeights: { calm: 1, breezy: 1, gusty: 1 },
  }

  it('立即应用强制天气/风力/季节', () => {
    const system = new WeatherSystem(palette, () => 0.5)
    system.forceWeather({ baseWeather: 'rain', windLevel: 'gusty', season: 'winter' }, 600)
    const state = system.getState()
    expect(state.baseWeather).toBe('rain')
    expect(state.windLevel).toBe('gusty')
    expect(state.season).toBe('winter')
    // 无过渡残留
    expect(state.transitionProgress).toBe(1)
  })

  it('锁定期内不发生随机天气过渡', () => {
    const system = new WeatherSystem(palette, () => 0.5)
    system.forceWeather({ baseWeather: 'rain' }, 600)
    // 推进远超默认过渡间隔（最长 240s），但仍在锁定期内
    for (let i = 0; i < 100; i += 1) system.update(5, i * 5)
    expect(system.getState().baseWeather).toBe('rain')
  })

  it('锁定到期后恢复随机模拟（允许天气改变）', () => {
    // 固定随机源使到期后的下一次过渡确定选中非 rain
    const randoms = [0.15] // chooseWeighted 用；0.15 落在 sunny/cloudy 范围
    const system = new WeatherSystem(palette, () => randoms[0]!)
    system.forceWeather({ baseWeather: 'rain' }, 30)
    // 先推进耗尽 30s 锁定
    system.update(30, 30)
    // 再推进足够长，触发到期后重排的随机过渡
    for (let i = 0; i < 60; i += 1) system.update(5, 30 + i * 5)
    // 到期后应已能过渡到非 rain
    expect(system.getState().baseWeather).not.toBe('rain')
  })
})

describe('昼夜钉选', () => {
  const dayLength = 240

  function systemAt(elapsedSeconds: number): WeatherSystem {
    const system = new WeatherSystem(palette, () => 0.5, { dayLengthSeconds: dayLength })
    system.update(0, elapsedSeconds)
    return system
  }

  it('默认跟随时钟', () => {
    const system = systemAt(dayLength * 0.5)
    const state = system.getState()
    expect(state.pinnedTimeOfDay).toBeNull()
    expect(state.dayFraction).toBeCloseTo(0.5, 6)
    expect(state.dayFraction).toBeCloseTo(state.clockDayFraction, 6)
  })

  it('钉住时段后，观感冻结但时钟照常走', () => {
    // 这是整个设计的核心：玩家钉住的是「看起来几点」，不是「几点」。
    const system = systemAt(dayLength * 0.5) // 正午
    system.setPinnedTimeOfDay('深夜')

    const pinned = system.getState()
    expect(pinned.pinnedTimeOfDay).toBe('深夜')
    expect(pinned.dayFraction).toBeCloseTo(dayFractionForLabel('深夜'), 6)
    expect(pinned.daylight).toBeLessThan(0.05)
    // 时钟不受影响，仍在正午。
    expect(pinned.clockDayFraction).toBeCloseTo(0.5, 6)

    // 时间继续走，观感纹丝不动，时钟照常推进。
    system.update(0, dayLength * 0.75)
    const later = system.getState()
    expect(later.dayFraction).toBeCloseTo(pinned.dayFraction, 6)
    expect(later.clockDayFraction).toBeCloseTo(0.75, 6)
  })

  it('取消钉选后重新跟随时钟', () => {
    const system = systemAt(dayLength * 0.25)
    system.setPinnedTimeOfDay('正午')
    expect(system.getState().dayFraction).toBeCloseTo(0.5, 6)
    system.setPinnedTimeOfDay(null)
    const state = system.getState()
    expect(state.pinnedTimeOfDay).toBeNull()
    expect(state.dayFraction).toBeCloseTo(0.25, 6)
  })

  it('八个时段都钉得住，且各自落在自己的档里', () => {
    for (const label of TIME_OF_DAY_LABELS) {
      const system = systemAt(0)
      system.setPinnedTimeOfDay(label)
      expect(system.getState().pinnedTimeOfDay, label).toBe(label)
    }
  })

  it('钉选进存档，并在读档后恢复', () => {
    const system = systemAt(0)
    system.setPinnedTimeOfDay('黄昏')
    const snapshot = system.getSnapshot()
    expect(snapshot.pinnedDayFraction).toBeCloseTo(dayFractionForLabel('黄昏'), 6)

    const restored = new WeatherSystem(palette, () => 0.5, { dayLengthSeconds: dayLength })
    restored.restore(snapshot)
    expect(restored.getState().pinnedTimeOfDay).toBe('黄昏')
  })

  it('老存档缺这个键时回落为跟随时钟，不抛错', () => {
    // 不 bump CURRENT_GAME_SAVE_VERSION 的前提就是这条成立。
    const restored = new WeatherSystem(palette, () => 0.5, { dayLengthSeconds: dayLength })
    const legacy = { ...DEFAULT_WEATHER_SAVE_STATE }
    delete (legacy as { pinnedDayFraction?: unknown }).pinnedDayFraction
    expect(() => restored.restore(legacy)).not.toThrow()
    expect(restored.getState().pinnedTimeOfDay).toBeNull()
  })
})

describe('观赏模式取景时刻', () => {
  it('覆盖钉选与时钟，只改渲染用进度，不进存档、不改钉选', () => {
    const system = new WeatherSystem(palette, () => 0.5)
    system.setPinnedTimeOfDay('正午')
    system.setViewingDayFraction(18 / 24)
    const state = system.getState()
    expect(state.dayFraction).toBeCloseTo(0.75)
    expect(state.pinnedTimeOfDay).toBe('正午')
    expect(system.getSnapshot().pinnedDayFraction).toBeCloseTo(dayFractionForLabel('正午'))
    system.setViewingDayFraction(null)
    expect(system.getState().dayFraction).toBeCloseTo(dayFractionForLabel('正午'))
  })

  it('越界值回卷到 0~1，非有限值等同于取消', () => {
    const system = new WeatherSystem(palette, () => 0.5)
    system.setViewingDayFraction(1.25)
    expect(system.getState().dayFraction).toBeCloseTo(0.25)
    system.setViewingDayFraction(Number.NaN)
    expect(system.getState().dayFraction).toBe(system.getState().clockDayFraction)
  })
})

describe('夜更长的一天', () => {
  it('曲线单调、首尾不动，下午天黑得更早', () => {
    expect(longNightDayFraction(0)).toBe(0)
    expect(longNightDayFraction(1)).toBe(1)
    let previous = 0
    for (let clock = 0.01; clock <= 1; clock += 0.01) {
      const value = longNightDayFraction(clock)
      expect(value).toBeGreaterThan(previous)
      previous = value
    }
    const system = new WeatherSystem(palette, () => 0.5, { dayLengthSeconds: 240 })
    system.update(0, 240 * (17 / 24))
    const usual = system.getState().daylight
    system.setLongNight(true)
    expect(system.getState().daylight).toBeLessThan(usual)
    // 时钟本身不受影响。
    expect(system.getState().clockDayFraction).toBeCloseTo(17 / 24, 6)
    system.setLongNight(false)
    expect(system.getState().daylight).toBeCloseTo(usual, 6)
  })
})
