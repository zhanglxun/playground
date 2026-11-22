import { describe, expect, it } from 'vitest'

import { LOGIN_SOUND_PREF_KEY, loadSoundPref, saveSoundPref, synthesizeSurf } from './loginAmbience'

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

describe('岛周海浪合成', () => {
  const pcm = synthesizeSurf(8000)
  it('12.4 秒、归一化、无 NaN', () => {
    expect(pcm.length).toBe(Math.round(8000 * 12.4))
    let peak = 0
    for (const v of pcm) {
      expect(Number.isFinite(v)).toBe(true)
      peak = Math.max(peak, Math.abs(v))
    }
    expect(peak).toBeCloseTo(1, 5)
  })
  it('循环接缝平滑：首尾样本差远小于整体幅度', () => {
    const jump = Math.abs(pcm[0]! - pcm[pcm.length - 1]!)
    expect(jump).toBeLessThan(0.3)
  })
})
