import type { ThemePack } from '../themes/types'
import { loadThemePack } from '../themes/themeLoader'
import { createRetryableLoader } from '../themes/shared/retryableLoader'
import type { ParkScreen } from './ParkScreen'

export interface ParkBundle {
  ParkScreen: typeof ParkScreen
  theme: ThemePack
}

const loadParkScreen = createRetryableLoader(() => import('./ParkScreen').then((m) => m.ParkScreen))

/** 进乐园要用的代码：游戏本体 + 这一个主题。两份并行取，都到了才算好。 */
export async function loadParkBundle(themeId: string): Promise<ParkBundle> {
  const [screen, theme] = await Promise.all([loadParkScreen(), loadThemePack(themeId)])
  return { ParkScreen: screen, theme }
}

/** 提前取好，点进去就不用等。取不到也不打扰玩家，真正进入时会再试并给出提示。 */
export function prefetchParkCode(themeId?: string): void {
  // 断网时不预取：失败的模块会被浏览器记住，之后真要进也进不去。
  if (savesData() || !navigator.onLine) return
  void (themeId ? loadParkBundle(themeId) : loadParkScreen()).catch(() => undefined)
}

function savesData(): boolean {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } }
  return Boolean(nav.connection?.saveData)
}

export function describeParkLoadFailure(online: boolean): string {
  return online
    ? '可能是网络不稳，也可能是游戏刚刚更新了版本。点「重试」会刷新页面，再带你回到这里。你的存档都在，不受影响。'
    : '现在没有连上网络。连上之后点「重试」就能继续，你的存档都在，不受影响。'
}
