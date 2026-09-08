export {
  AUDIO_PREFERENCES_STORAGE_KEY,
  DEFAULT_AUDIO_PREFERENCES,
  loadAudioPreferences,
  normalizeAudioPreferences,
  saveAudioPreferences,
} from './audioPreferences'
export type {
  AudioAssetDefinition,
  AudioAssetKind,
  AudioPreferences,
  ThemeAudioScene,
} from './types'
export { AudioManager } from './AudioManager'
export type { AudioManagerSnapshot, AudioPlaybackStatus } from './AudioManager'
export {
  AUDIO_EFFECTS,
  getThemeMusicSource,
  getThemeMusicTitle,
  THEME_AUDIO_SCENES,
} from './themeAudioCatalog'
