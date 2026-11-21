import dawnStill from '../assets/login/dawn.jpg'
import dayStill from '../assets/login/day.jpg'
import duskStill from '../assets/login/dusk.jpg'
import nightStill from '../assets/login/night.jpg'

export type LoginPhase = 'dawn' | 'day' | 'dusk' | 'night'

export interface LoginTimeOfDay {
  phase: LoginPhase
  /** 本地时间，0–24 的小时数（含小数），实时 3D 场景用它定天光。 */
  hour: number
  /** 登录页角落里那句「此刻」。 */
  label: string
  still: string
}

const PHASES: Record<LoginPhase, { label: string; still: string }> = {
  dawn: { label: '清晨 · 微光', still: dawnStill },
  day: { label: '白昼 · 微风', still: dayStill },
  dusk: { label: '傍晚 · 渐暗', still: duskStill },
  night: { label: '夜航 · 静谧', still: nightStill },
}

/** 本地时间 → 登录页的时段。边界与烘焙静帧的时段（6.6 / 13 / 17.2 / 21.5 点）一一对应。 */
export function resolveLoginPhase(hour: number): LoginPhase {
  const h = ((hour % 24) + 24) % 24
  if (h >= 5 && h < 8.5) return 'dawn'
  if (h >= 8.5 && h < 16.5) return 'day'
  if (h >= 16.5 && h < 19.5) return 'dusk'
  return 'night'
}

export function getLoginTimeOfDay(now: Date = new Date()): LoginTimeOfDay {
  const hour = now.getHours() + now.getMinutes() / 60
  const phase = resolveLoginPhase(hour)
  return { phase, hour, ...PHASES[phase] }
}

/** 是否值得启动实时 3D：低端设备、省流量、减少动效偏好都退回静帧。 */
export function shouldRunLiveScene(env: {
  reducedMotion: boolean
  saveData: boolean
  cores: number | undefined
  narrowCoarse: boolean
  hasWebGL: boolean
}): boolean {
  if (!env.hasWebGL || env.reducedMotion || env.saveData) return false
  if (env.narrowCoarse) return false
  if (env.cores !== undefined && env.cores < 4) return false
  return true
}
