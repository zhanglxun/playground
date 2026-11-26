import { describe, expect, it } from 'vitest'

import { LOOPS, UI_VOICES } from '../themes/cliffFortress/defense/audio/defenseVoices'
import {
  LOGIN_SOUND_PREF_KEY,
  loadLoginAmbiencePcm,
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

describe('登录页环境声复用崖岛要塞定稿的声音', () => {
  it('海浪就是「海浪（平静期）」surf 循环，海鸥就是 UI_VOICES.gull', async () => {
    const { surf, gulls } = await loadLoginAmbiencePcm(8000)
    const source = LOOPS.surf.source
    if (!('pcm' in source)) throw new Error('surf 应为程序合成')
    expect(Array.from(surf.slice(0, 64))).toEqual(Array.from(source.pcm(8000).slice(0, 64)))
    expect(surf.length).toBe(Math.round(8000 * 12.4) - Math.floor(0.4 * 8000))
    expect(gulls.length).toBeGreaterThan(0)
    expect(UI_VOICES.gull.ideal).toContain('海鸥')
  })
})
