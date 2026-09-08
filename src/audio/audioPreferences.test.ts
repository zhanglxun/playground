import { describe, expect, it } from 'vitest'

import {
  AUDIO_PREFERENCES_STORAGE_KEY,
  DEFAULT_AUDIO_PREFERENCES,
  loadAudioPreferences,
  normalizeAudioPreferences,
  saveAudioPreferences,
} from './audioPreferences'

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

describe('audio preferences', () => {
  it('uses quiet defaults when no setting has been stored', () => {
    expect(loadAudioPreferences(createStorage())).toEqual(DEFAULT_AUDIO_PREFERENCES)
  })

  it('keeps valid switches and clamps channel volumes', () => {
    expect(
      normalizeAudioPreferences({
        musicEnabled: false,
        effectsEnabled: true,
        musicVolume: 2,
        effectsVolume: -0.2,
      }),
    ).toEqual({
      musicEnabled: false,
      effectsEnabled: true,
      musicVolume: 1,
      effectsVolume: 0,
    })
  })

  it('round-trips a normalized setting through storage', () => {
    const storage = createStorage()
    saveAudioPreferences(storage, {
      musicEnabled: true,
      effectsEnabled: false,
      musicVolume: 0.4,
      effectsVolume: 0.8,
    })

    expect(storage.getItem(AUDIO_PREFERENCES_STORAGE_KEY)).not.toBeNull()
    expect(loadAudioPreferences(storage)).toEqual({
      musicEnabled: true,
      effectsEnabled: false,
      musicVolume: 0.4,
      effectsVolume: 0.8,
    })
  })

  it('recovers from malformed persisted data', () => {
    const storage = createStorage()
    storage.setItem(AUDIO_PREFERENCES_STORAGE_KEY, '{broken')

    expect(loadAudioPreferences(storage)).toEqual(DEFAULT_AUDIO_PREFERENCES)
  })

  it('migrates v1 switches and lowers both saved channel volumes by five points', () => {
    const storage = createStorage()
    storage.setItem(
      'theme-park:audio-preferences:v1',
      JSON.stringify({
        musicEnabled: false,
        effectsEnabled: true,
        musicVolume: 0.25,
        effectsVolume: 0.55,
      }),
    )

    expect(loadAudioPreferences(storage)).toEqual({
      musicEnabled: false,
      effectsEnabled: true,
      musicVolume: 0.2,
      effectsVolume: 0.5,
    })
    expect(storage.getItem(AUDIO_PREFERENCES_STORAGE_KEY)).not.toBeNull()
  })
})
