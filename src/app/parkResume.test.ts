import { describe, expect, it } from 'vitest'

import { clearParkResume, readParkResume, saveParkResume } from './parkResume'

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  }
}

describe('刷新后接着去那座岛', () => {
  it('记下、读回、用完清掉', () => {
    const storage = memoryStorage()
    saveParkResume(storage, { themeId: 'paris', guest: true })
    expect(readParkResume(storage)).toEqual({ themeId: 'paris', guest: true })
    clearParkResume(storage)
    expect(readParkResume(storage)).toBeNull()
  })

  it('内容坏了就当没有，不拦着打开首页', () => {
    const storage = memoryStorage()
    saveParkResume(storage, { themeId: 'paris', guest: true })
    const key = [...storage.values.keys()][0]!
    for (const broken of ['{', '1', '{"themeId":1,"guest":true}']) {
      storage.values.set(key, broken)
      expect(readParkResume(storage)).toBeNull()
    }
  })
})
