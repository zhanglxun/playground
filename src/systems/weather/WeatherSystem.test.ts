import { describe, expect, it } from 'vitest'
import { WeatherSystem } from './WeatherSystem'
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
    const system = new WeatherSystem(rainOnlyPalette, () => 0.5, { minWeatherDurationSeconds: 10, maxWeatherDurationSeconds: 10 })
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
    const system = new WeatherSystem(palette, () => 0.5, { minWeatherDurationSeconds: 5, maxWeatherDurationSeconds: 5 })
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
