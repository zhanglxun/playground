import { describe, expect, it } from 'vitest'

import { getLoginTimeOfDay, resolveLoginPhase, shouldRunLiveScene } from './loginTimeOfDay'

describe('登录页时段', () => {
  it('按本地小时划分晨/昼/昏/夜', () => {
    expect(resolveLoginPhase(6)).toBe('dawn')
    expect(resolveLoginPhase(13)).toBe('day')
    expect(resolveLoginPhase(17.5)).toBe('dusk')
    expect(resolveLoginPhase(22)).toBe('night')
    expect(resolveLoginPhase(2)).toBe('night')
  })

  it('小时数带分钟，并给出静帧与文案', () => {
    const result = getLoginTimeOfDay(new Date(2026, 10, 22, 13, 30))
    expect(result.phase).toBe('day')
    expect(result.hour).toBeCloseTo(13.5)
    expect(result.label).toContain('白昼')
    expect(result.still).toBeTruthy()
  })
})

describe('实时场景降级', () => {
  const ok = {
    reducedMotion: false,
    saveData: false,
    cores: 8,
    narrowCoarse: false,
    hasWebGL: true,
  }
  it('正常桌面环境启动', () => expect(shouldRunLiveScene(ok)).toBe(true))
  it.each([
    ['无 WebGL', { hasWebGL: false }],
    ['减少动效', { reducedMotion: true }],
    ['省流量', { saveData: true }],
    ['手机窄屏触控', { narrowCoarse: true }],
    ['核数过少', { cores: 2 }],
  ])('%s 时退回静帧', (_name, patch) => {
    expect(shouldRunLiveScene({ ...ok, ...patch })).toBe(false)
  })
})
