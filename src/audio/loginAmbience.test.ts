import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  LOGIN_SOUND_PREF_KEY,
  createLoginAmbience,
  generateBeachWaveCurve,
  generateOpenWaterImpulseChannel,
  generateSeamlessNoiseChannel,
  loadSoundPref,
  saveSoundPref,
} from './loginAmbience'

describe('登录页海浪声偏好', () => {
  const store = () => {
    const data: Record<string, string> = {}
    return {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => void (data[k] = v),
      data,
    }
  }

  it('默认开启；关闭后记住，再开启也记住', () => {
    const s = store()
    expect(loadSoundPref(s)).toBe(true)
    saveSoundPref(s, false)
    expect(s.data[LOGIN_SOUND_PREF_KEY]).toBe('off')
    expect(loadSoundPref(s)).toBe(false)
    saveSoundPref(s, true)
    expect(loadSoundPref(s)).toBe(true)
  })

  it('存储抛错时不崩', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    expect(loadSoundPref(broken)).toBe(true)
    expect(() => saveSoundPref(broken, true)).not.toThrow()
  })
})

describe('程序化海浪与空间混响波形合成', () => {
  it('generateSeamlessNoiseChannel 为白/粉/布朗噪声生成有限且无首尾突变的循环声道', () => {
    const sampleRate = 8000
    const length = sampleRate * 2
    const fadeSamples = Math.floor(sampleRate * 0.4)

    for (const kind of ['white', 'pink', 'brown'] as const) {
      const pcm = generateSeamlessNoiseChannel(kind, length, fadeSamples)
      expect(pcm.length).toBe(length)

      let energy = 0
      for (let i = 0; i < pcm.length; i += 1) {
        const sample = pcm[i]!
        expect(Number.isFinite(sample)).toBe(true)
        energy += sample * sample
      }
      expect(energy / pcm.length).toBeGreaterThan(0.001)
      // 淡化起点处由尾端余音主导，首尾拼接边界差值处于正常步进范围
      expect(Math.abs(pcm[0]! - pcm[pcm.length - 1]!)).toBeLessThan(1.2)
    }
  })

  it('generateOpenWaterImpulseChannel 生成前强后衰的 3.2 秒脉冲响应', () => {
    const sampleRate = 8000
    const length = Math.floor(sampleRate * 3.2)
    const ir = generateOpenWaterImpulseChannel(length, sampleRate)
    expect(ir.length).toBe(length)

    let headEnergy = 0
    let tailEnergy = 0
    const windowSize = 1000
    for (let i = 0; i < windowSize; i += 1) {
      headEnergy += ir[i + 400]! * ir[i + 400]!
      tailEnergy += ir[length - 1 - i]! * ir[length - 1 - i]!
    }
    expect(headEnergy).toBeGreaterThan(tailEnergy * 100)
    expect(Math.abs(ir[length - 1]!)).toBeLessThan(0.001)
  })

  it('generateBeachWaveCurve 生成起止归零、峰值位于 crestRatio 且平滑过渡的沙滩浪包络', () => {
    const curve = generateBeachWaveCurve(65, 0.42, 0.35)
    expect(curve.length).toBe(65)
    expect(curve[0]).toBe(0)
    expect(curve[curve.length - 1]).toBe(0)

    let peakIndex = 0
    let peakValue = -1
    let maxStep = 0
    for (let i = 0; i < curve.length; i += 1) {
      const val = curve[i]!
      expect(val).toBeGreaterThanOrEqual(0)
      expect(val).toBeLessThanOrEqual(0.42 + 1e-6)
      if (val > peakValue) {
        peakValue = val
        peakIndex = i
      }
      if (i > 0) maxStep = Math.max(maxStep, Math.abs(val - curve[i - 1]!))
    }

    const expectedIndex = Math.round(0.35 * (curve.length - 1))
    expect(Math.abs(peakIndex - expectedIndex)).toBeLessThanOrEqual(2)
    expect(peakValue).toBeGreaterThan(0.4)
    expect(maxStep).toBeLessThan(0.05)
  })
})

describe('createLoginAmbience 生命周期与后台挂起', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('正确初始化总控总线、响应开关淡入淡出、切后台挂起及销毁释放', () => {
    vi.useFakeTimers()

    const makeParam = (initial = 0) => ({
      value: initial,
      setValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
      setValueCurveAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
    })

    const connectSpy = vi.fn((target: unknown) => target)
    const stopSpy = vi.fn()
    const closeSpy = vi.fn(async () => undefined)
    const createOscillatorSpy = vi.fn(() => ({
      type: 'sine',
      frequency: makeParam(440),
      connect: connectSpy,
      start: vi.fn(),
      stop: vi.fn(),
    }))
    let mockContextRef!: { state: AudioContextState; onstatechange: (() => void) | null }
    const suspendSpy = vi.fn(async () => {
      mockContextRef.state = 'suspended'
    })
    const resumeSpy = vi.fn(async () => {
      mockContextRef.state = 'running'
      mockContextRef.onstatechange?.()
    })

    class MockAudioContext {
      state: AudioContextState = 'running'
      sampleRate = 8000
      currentTime = 0
      destination = {}
      onstatechange: (() => void) | null = null

      suspend = suspendSpy
      resume = resumeSpy
      close = closeSpy

      createGain = vi.fn(() => ({
        gain: makeParam(0),
        connect: connectSpy,
      }))
      createBuffer = vi.fn((channels: number, length: number) => {
        const data = Array.from({ length: channels }, () => new Float32Array(length))
        return {
          getChannelData: (ch: number) => data[ch]!,
        }
      })
      createBufferSource = vi.fn(() => ({
        buffer: null,
        loop: false,
        playbackRate: makeParam(1),
        connect: connectSpy,
        start: vi.fn(),
        stop: stopSpy,
      }))
      createBiquadFilter = vi.fn(() => ({
        type: 'lowpass',
        frequency: makeParam(350),
        Q: makeParam(1),
        connect: connectSpy,
      }))
      createOscillator = createOscillatorSpy
      createDynamicsCompressor = vi.fn(() => ({
        threshold: makeParam(-24),
        ratio: makeParam(12),
        attack: makeParam(0.003),
        release: makeParam(0.25),
        connect: connectSpy,
      }))
      createConvolver = vi.fn(() => ({
        buffer: null,
        connect: connectSpy,
      }))
      createStereoPanner = vi.fn(() => ({
        pan: makeParam(0),
        connect: connectSpy,
      }))
    }

    class TrackedMockAudioContext extends MockAudioContext {}
    const AudioContextFactory = function (this: unknown) {
      const instance = new TrackedMockAudioContext()
      mockContextRef = instance
      return instance
    }

    const listeners = new Map<string, Set<() => void>>()
    const mockDocument = {
      hidden: false,
      addEventListener: vi.fn((type: string, fn: () => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set())
        listeners.get(type)!.add(fn)
      }),
      removeEventListener: vi.fn((type: string, fn: () => void) => {
        listeners.get(type)?.delete(fn)
      }),
    }

    vi.stubGlobal('window', {
      AudioContext: AudioContextFactory,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    })
    vi.stubGlobal('document', mockDocument)

    const onRunning = vi.fn()
    const ambience = createLoginAmbience(onRunning)
    expect(ambience).not.toBeNull()

    expect(ambience!.setEnabled(true)).toBe(true)

    // 模拟推进时间，触发首波海浪与海鸥事件调度而不抛错
    vi.advanceTimersByTime(4500)
    expect(createOscillatorSpy).toHaveBeenCalled()

    // 切后台自动 suspend，回到前台自动 resume
    mockDocument.hidden = true
    listeners.get('visibilitychange')?.forEach((fn) => fn())
    expect(suspendSpy).toHaveBeenCalledTimes(1)

    mockContextRef.state = 'suspended'
    mockDocument.hidden = false
    listeners.get('visibilitychange')?.forEach((fn) => fn())
    expect(resumeSpy).toHaveBeenCalledTimes(1)

    ambience!.setEnabled(false)
    ambience!.dispose()
    vi.advanceTimersByTime(700)

    expect(stopSpy).toHaveBeenCalled()
    expect(closeSpy).toHaveBeenCalledTimes(1)
    expect(mockDocument.removeEventListener).toHaveBeenCalledTimes(1)
  })

  it('初始被浏览器挂起时，点击解锁触发异步 resume 后正常淡入并调度首浪与海鸥', async () => {
    vi.useFakeTimers()

    const masterTargetSpy = vi.fn()
    const makeParam = (initial = 0, targetSpy = vi.fn()) => ({
      value: initial,
      setValueAtTime: vi.fn(),
      setTargetAtTime: targetSpy,
      setValueCurveAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
    })

    const connectSpy = vi.fn((target: unknown) => target)
    const oscSpy = vi.fn(() => ({
      type: 'sine',
      frequency: makeParam(440),
      connect: connectSpy,
      start: vi.fn(),
      stop: vi.fn(),
    }))
    let gainIndex = 0
    let ref!: { state: AudioContextState; onstatechange: (() => void) | null }
    const resumeSpy = vi.fn(async () => {
      await Promise.resolve()
      ref.state = 'running'
      ref.onstatechange?.()
    })

    class SuspendedAudioContext {
      state: AudioContextState = 'suspended'
      sampleRate = 8000
      currentTime = 0
      destination = {}
      onstatechange: (() => void) | null = null
      suspend = vi.fn(async () => undefined)
      resume = resumeSpy
      close = vi.fn(async () => undefined)
      createGain = vi.fn(() => {
        gainIndex += 1
        return {
          gain: makeParam(0, gainIndex === 1 ? masterTargetSpy : vi.fn()),
          connect: connectSpy,
        }
      })
      createBuffer = vi.fn((channels: number, length: number) => {
        const data = Array.from({ length: channels }, () => new Float32Array(length))
        return { getChannelData: (ch: number) => data[ch]! }
      })
      createBufferSource = vi.fn(() => ({
        buffer: null,
        loop: false,
        playbackRate: makeParam(1),
        connect: connectSpy,
        start: vi.fn(),
        stop: vi.fn(),
      }))
      createBiquadFilter = vi.fn(() => ({
        type: 'lowpass',
        frequency: makeParam(350),
        Q: makeParam(1),
        connect: connectSpy,
      }))
      createOscillator = oscSpy
      createDynamicsCompressor = vi.fn(() => ({
        threshold: makeParam(-24),
        ratio: makeParam(12),
        attack: makeParam(0.003),
        release: makeParam(0.25),
        connect: connectSpy,
      }))
      createConvolver = vi.fn(() => ({ buffer: null, connect: connectSpy }))
      createStereoPanner = vi.fn(() => ({ pan: makeParam(0), connect: connectSpy }))
    }

    class TrackedSuspendedContext extends SuspendedAudioContext {}
    const Factory = function (this: unknown) {
      const instance = new TrackedSuspendedContext()
      ref = instance
      return instance
    }

    vi.stubGlobal('window', {
      AudioContext: Factory,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    })
    vi.stubGlobal('document', {
      hidden: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })

    const onRunning = vi.fn()
    const ambience = createLoginAmbience(onRunning)!
    expect(ambience.setEnabled(true)).toBe(false)
    expect(resumeSpy).toHaveBeenCalledTimes(1)

    await Promise.resolve()
    await Promise.resolve()
    expect(onRunning).toHaveBeenCalled()
    expect(masterTargetSpy).toHaveBeenCalledWith(0.85, 0, 0.55)

    const oscCallsBeforeGull = oscSpy.mock.calls.length
    vi.advanceTimersByTime(3000)
    expect(oscSpy.mock.calls.length).toBeGreaterThan(oscCallsBeforeGull)

    ambience.dispose()
    vi.advanceTimersByTime(700)
  })
})
