import type { SkippedRestoreEntry } from './MapOccupancy'

const REASON_TEXT: Record<SkippedRestoreEntry['reason'], string> = {
  'not-buildable': '该地块不可建造',
  'needs-waterfront': '这里伸不出通往开阔水面的码头',
  'out-of-bounds': '超出地图范围',
  occupied: '位置被其他建筑占用',
  'definition-missing': '找不到它的定义',
  'duplicate-id': '存档里有重复的 id',
}

/**
 * 把跳过的实体写成一句给玩家看的话。
 *
 * 只列前三个：存档变脏时往往是一整片实体同时失效（比如一次地形调整压到一整块
 * 建筑），全列出来会刷屏，而玩家需要知道的是「哪一类、在哪里、为什么」。完整
 * 清单走 `console.warn`。
 */
export function describeSkippedRestore(entries: readonly SkippedRestoreEntry[]): string {
  const shown = entries.slice(0, 3).map((entry) => {
    const where = entry.coordinate ? ` (${entry.coordinate.x}, ${entry.coordinate.y})` : ''
    return `${entry.definitionId}${where} — ${REASON_TEXT[entry.reason]}`
  })
  const rest = entries.length - shown.length
  return shown.join('；') + (rest > 0 ? `；另有 ${rest} 项` : '')
}
