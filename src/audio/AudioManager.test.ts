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

