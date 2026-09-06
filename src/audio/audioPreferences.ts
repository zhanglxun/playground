import type { AudioPreferences } from './types'

export const AUDIO_PREFERENCES_STORAGE_KEY = 'theme-park:audio-preferences:v2'
const LEGACY_AUDIO_PREFERENCES_STORAGE_KEY = 'theme-park:audio-preferences:v1'

export const DEFAULT_AUDIO_PREFERENCES: Readonly<AudioPreferences> = {
  musicEnabled: true,
  effectsEnabled: true,
  musicVolume: 0.2,
  effectsVolume: 0.5,
}

function clampVolume(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback
}

export function normalizeAudioPreferences(value: unknown): AudioPreferences {
  if (!value || typeof value !== 'object') return { ...DEFAULT_AUDIO_PREFERENCES }

  const candidate = value as Partial<AudioPreferences>
  return {
    musicEnabled:
      typeof candidate.musicEnabled === 'boolean'
        ? candidate.musicEnabled
        : DEFAULT_AUDIO_PREFERENCES.musicEnabled,
    effectsEnabled:
      typeof candidate.effectsEnabled === 'boolean'
        ? candidate.effectsEnabled
        : DEFAULT_AUDIO_PREFERENCES.effectsEnabled,
    musicVolume: clampVolume(candidate.musicVolume, DEFAULT_AUDIO_PREFERENCES.musicVolume),
    effectsVolume: clampVolume(candidate.effectsVolume, DEFAULT_AUDIO_PREFERENCES.effectsVolume),
  }
}

export function loadAudioPreferences(storage: Storage): AudioPreferences {
  const stored = storage.getItem(AUDIO_PREFERENCES_STORAGE_KEY)
  if (stored) {
    try {
      return normalizeAudioPreferences(JSON.parse(stored))
    } catch {
      return { ...DEFAULT_AUDIO_PREFERENCES }
    }
  }

  const legacyStored = storage.getItem(LEGACY_AUDIO_PREFERENCES_STORAGE_KEY)
  if (!legacyStored) return { ...DEFAULT_AUDIO_PREFERENCES }

  try {
    const legacy = normalizeAudioPreferences(JSON.parse(legacyStored))
    const migrated = normalizeAudioPreferences({
      ...legacy,
      musicVolume: legacy.musicVolume - 0.05,
      effectsVolume: legacy.effectsVolume - 0.05,
    })
    saveAudioPreferences(storage, migrated)
    return migrated
  } catch {
    return { ...DEFAULT_AUDIO_PREFERENCES }
  }
}

export function saveAudioPreferences(storage: Storage, preferences: AudioPreferences): void {
  storage.setItem(
    AUDIO_PREFERENCES_STORAGE_KEY,
    JSON.stringify(normalizeAudioPreferences(preferences)),
  )
}
