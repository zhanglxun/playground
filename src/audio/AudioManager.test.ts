import { describe, expect, it, vi } from 'vitest'

import { AudioManager } from './AudioManager'

class FakeAudio {
  src = ''
  loop = false
  preload = ''
  volume = 1
  currentTime = 0
  play = vi.fn(async () => undefined)
  pause = vi.fn()
  addEventListener = vi.fn()
}

function createStorage(): Storage {
  const entries = new Map<string, string>()
  return {
    get length() {
      return entries.size
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => entries.delete(key),
    setItem: (key, value) => entries.set(key, value),
  }
}

function createManager() {
  const elements: FakeAudio[] = []
  const frames: FrameRequestCallback[] = []
  const manager = new AudioManager({
    storage: createStorage(),
    createAudio: () => {
      const element = new FakeAudio()
      elements.push(element)
      return element
    },
    requestFrame: (callback) => {
      frames.push(callback)
      return frames.length
    },
    cancelFrame: vi.fn(),
    now: () => 0,
  })
  return { manager, elements, frames }
}

describe('AudioManager', () => {
  it('waits for a user gesture before starting theme music', async () => {
    const { manager, elements } = createManager()
    manager.setMusicSource('/audio/themes/sydney/day.mp3')

    expect(manager.getSnapshot().status).toBe('waiting')
    expect(elements).toHaveLength(0)

    await manager.activate()

    expect(elements).toHaveLength(1)
    expect(elements[0]?.play).toHaveBeenCalledOnce()
    expect(manager.getSnapshot()).toMatchObject({
      status: 'playing',
      currentMusicSource: '/audio/themes/sydney/day.mp3',
    })
  })

  it('mutes the active music channel and resumes it from the selected scene', async () => {
    const { manager, elements } = createManager()
    manager.setMusicSource('/audio/themes/paris/day.mp3')
    await manager.activate()

    manager.setPreferences({ musicEnabled: false })
    expect(elements[0]?.pause).toHaveBeenCalled()
    expect(manager.getSnapshot().status).toBe('muted')

    manager.setPreferences({ musicEnabled: true })
    await Promise.resolve()
    expect(elements).toHaveLength(2)
    expect(elements[1]?.play).toHaveBeenCalledOnce()
  })

  it('only plays effects after activation and respects the effects switch', async () => {
    const { manager, elements } = createManager()
    expect(manager.playEffect('/audio/effects/coin.mp3')).toBe(false)

    await manager.activate()
    expect(manager.playEffect('/audio/effects/coin.mp3')).toBe(true)
    expect(elements[0]?.play).toHaveBeenCalledOnce()

    manager.setPreferences({ effectsEnabled: false })
    expect(manager.playEffect('/audio/effects/coin.mp3')).toBe(false)
  })
})

it('switches loops without activating muted music and restores the latest theme', async () => {
  const { manager, elements } = createManager()
  manager.setMusicSource('/theme.mp3')
  await manager.activate()
  manager.setMusicSource('/parade.mp3')
  await Promise.resolve()
  expect(manager.getSnapshot().currentMusicSource).toBe('/parade.mp3')
  expect(elements[1]?.loop).toBe(true)
  manager.setPreferences({ musicEnabled: false })
  manager.setMusicSource('/theme.mp3')
  expect(elements).toHaveLength(2)
  manager.setMusicSource('/parade.mp3')
  expect(elements).toHaveLength(2)
  manager.setPreferences({ musicEnabled: true })
  await Promise.resolve()
  expect(manager.getSnapshot().currentMusicSource).toBe('/parade.mp3')
  manager.setMusicSource('/theme.mp3')
  await Promise.resolve()
  expect(manager.getSnapshot().currentMusicSource).toBe('/theme.mp3')
  manager.dispose()
})

it('does not resurrect a pending track after the user disables music', async () => {
  const { manager, elements } = createManager()
  await manager.activate()
  manager.setMusicSource('/parade.mp3')
  manager.setPreferences({ musicEnabled: false })
  await Promise.resolve()
  expect(manager.getSnapshot().status).toBe('muted')
  expect(elements[0]?.pause).toHaveBeenCalled()
  manager.dispose()
})

it('does not start a parade before activation or retry browser-blocked music automatically', async () => {
  const { manager, elements } = createManager()
  manager.setMusicSource('/parade.mp3')
  expect(elements).toHaveLength(0)
  await manager.activate()
  manager.setPreferences({ musicEnabled: false })
  elements[0]!.play.mockRejectedValue(new Error('blocked'))
  // A separate manager with denied browser playback exercises explicit retry semantics.
  const denied = new AudioManager({
    storage: createStorage(),
    createAudio: () => elements[0]!,
    requestFrame: () => 0,
    cancelFrame: () => {},
  })
  denied.setMusicSource('/theme.mp3')
  await denied.activate()
  expect(denied.getSnapshot().status).toBe('error')
  elements[0]!.play.mockClear()
  denied.setMusicSource('/parade.mp3')
  expect(elements[0]!.play).not.toHaveBeenCalled()
  manager.dispose()
  denied.dispose()
})

describe('AudioManager 合成音效', () => {
  it('plays synthesised effects through a Web Audio graph, only after activation and only with effects on', async () => {
    const nodes = {
      connect: vi.fn(function (this: unknown, next: unknown) {
        return next
      }),
    }
    const gainNode = { gain: { value: 0 }, ...nodes }
    const created: string[] = []
    class FakeContext {
      state = 'running'
      destination = {}
      currentTime = 0
      resume = vi.fn(async () => undefined)
      close = vi.fn(async () => undefined)
      createDynamicsCompressor() {
        created.push('compressor')
        return {
          threshold: { value: 0 },
          ratio: { value: 0 },
          knee: { value: 0 },
          attack: { value: 0 },
          release: { value: 0 },
          ...nodes,
        }
      }
      createWaveShaper() {
        created.push('shaper')
        return { curve: null, oversample: 'none', ...nodes }
      }
      createGain() {
        created.push('gain')
        return gainNode
      }
    }
    vi.stubGlobal('AudioContext', FakeContext)
    try {
      const { manager } = createManager()
      const effect = vi.fn()
      // 还没激活：不响。
      expect(manager.playSynth(effect)).toBe(false)
      await manager.activate()
      expect(manager.playSynth(effect, 0.5)).toBe(true)
      expect(effect).toHaveBeenCalledTimes(1)
      // 总音量节点 → 逐声压缩器 → 共享限幅器 + 软削波（只建一次）。
      expect(created).toEqual(['gain', 'compressor', 'compressor', 'shaper'])
      created.length = 0
      // 不压缩的通道：只有总音量节点，直接接共享限幅器。
      expect(manager.playSynth(effect, 0.5, { compress: false })).toBe(true)
      expect(created).toEqual(['gain'])
      // 总音量 = 效果音量 × gain × 1.6。
      expect(gainNode.gain.value).toBeCloseTo(
        manager.getSnapshot().preferences.effectsVolume * 0.5 * 1.6,
        5,
      )
      manager.setPreferences({ effectsEnabled: false })
      expect(manager.playSynth(effect)).toBe(false)
      expect(effect).toHaveBeenCalledTimes(2)
      expect(manager.effectsLevel()).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('does not throw and plays nothing in a browser without Web Audio', async () => {
    const { manager } = createManager()
    await manager.activate()
    vi.stubGlobal('AudioContext', undefined)
    try {
      expect(manager.playSynth(() => undefined)).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('softClipCurve', () => {
  it('is linear below -3 dBFS and never reaches full scale', async () => {
    const { softClipCurve } = await import('./AudioManager')
    const c = softClipCurve(2001)
    const at = (x: number) => c[Math.round(((x + 1) / 2) * 2000)]!
    expect(at(0.5)).toBeCloseTo(0.5, 3)
    expect(at(-0.7)).toBeCloseTo(-0.7, 3)
    expect(Math.max(...c.map(Math.abs))).toBeLessThan(0.95)
    for (let i = 1; i < c.length; i++) expect(c[i]!).toBeGreaterThanOrEqual(c[i - 1]!)
  })
})

describe('同一支曲子的不同版本', () => {
  it('同组从同一拍上接过去，不同组从头播', async () => {
    const { manager, elements } = createManager()
    manager.setMusicSource('/whale/sleep.mp3', 'whale-isle')
    await manager.activate()
    elements[0]!.currentTime = 41.5
    manager.setMusicSource('/whale/sail.mp3', 'whale-isle')
    await Promise.resolve()
    expect(manager.getSnapshot().currentMusicSource).toBe('/whale/sail.mp3')
    expect(elements[1]?.currentTime).toBe(41.5)

    manager.setMusicSource('/parade.mp3')
    await Promise.resolve()
    expect(elements[2]?.currentTime).toBe(0)
    manager.dispose()
  })
})
