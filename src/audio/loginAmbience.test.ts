import { describe, expect, it } from 'vitest'

import { LOGIN_SOUND_PREF_KEY, loadSoundPref, saveSoundPref } from './loginAmbience'

describe('登录页海浪声偏好', () => {
  const store = () => {
    const data: Record<string, string> = {}
    return {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => void (data[k] = v),
      data,
    }
  }
  it('默认静音；开启后记住，关闭后也记住', () => {
    const s = store()
    expect(loadSoundPref(s)).toBe(false)
    saveSoundPref(s, true)
    expect(s.data[LOGIN_SOUND_PREF_KEY]).toBe('on')
    expect(loadSoundPref(s)).toBe(true)
    saveSoundPref(s, false)
    expect(loadSoundPref(s)).toBe(false)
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
    expect(loadSoundPref(broken)).toBe(false)
    expect(() => saveSoundPref(broken, true)).not.toThrow()
  })
})
