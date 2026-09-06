import type { ThemeId } from '../themes'

export type AudioAssetKind = 'music' | 'ambience' | 'effect'

export interface AudioAssetDefinition {
  id: string
  kind: AudioAssetKind
  /** Vite `public/` 根目录下的绝对路径，例如 `/audio/themes/sydney/day.ogg`。 */
  src: string
  /** 单个音频在所属通道音量之外的相对增益，范围为 0~1。 */
  gain?: number
  loop?: boolean
}

export interface ThemeAudioScene {
  themeId: ThemeId
  music: {
    title: string
    day: string
    night?: string
    event?: string
  }
  ambience?: {
    day?: string
    night?: string
    rain?: string
  }
}

export interface AudioPreferences {
  musicEnabled: boolean
  effectsEnabled: boolean
  musicVolume: number
  effectsVolume: number
}
