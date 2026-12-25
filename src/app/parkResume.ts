const RESUME_KEY = 'wonder-park:resume-travel'

export interface ParkResume {
  themeId: string
  guest: boolean
}

type ResumeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * 乐园代码没取到时，「重试」要靠刷新页面：Chrome 会把失败的模块记住，同一页里再 `import()`
 * 永远失败；游戏刚发新版时，旧页面要的文件也已经不在了。刷新前记下要去哪、是不是游客，
 * 回来直接落在那座岛的档案页，不用重走登录页。只在本标签页有效，用一次就清。
 */
export function saveParkResume(storage: ResumeStorage, resume: ParkResume): void {
  try {
    storage.setItem(RESUME_KEY, JSON.stringify(resume))
  } catch {
    // 存不下就算了：刷新后从登录页或书架重新开始。
  }
}

export function readParkResume(storage: ResumeStorage): ParkResume | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(RESUME_KEY) ?? 'null')
    if (typeof value !== 'object' || value === null) return null
    const { themeId, guest } = value as Partial<ParkResume>
    return typeof themeId === 'string' && typeof guest === 'boolean' ? { themeId, guest } : null
  } catch {
    return null
  }
}

export function clearParkResume(storage: ResumeStorage): void {
  try {
    storage.removeItem(RESUME_KEY)
  } catch {
    // 同上。
  }
}
