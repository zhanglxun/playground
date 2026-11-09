import type { DefenseView } from '../themes/cliffFortress/defense/defenseController'

/** 金额变动提示停留（毫秒）：0.8 秒内淡出，期间的再次变动合并进同一个数字。 */
export const WALLET_DELTA_MS = 800

/** 把新的一笔进出账并进还没淡出的提示里。 */
export function mergeWalletDelta(pending: number, change: number): number {
  return pending + change
}

export function formatWalletDelta(delta: number): string {
  return delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`
}

/** 母船动向一行字（与底部卡片状态行同源）。 */
export function fleetLine(view: DefenseView): { text: string; urgent: boolean } {
  const gate = view.fleet.gate ?? view.targetGate ?? '登陆口'
  if (view.prep || view.commander === 'prep') return { text: '待命 · 点启航开始', urgent: false }
  switch (view.commander) {
    case 'cruise':
      return {
        text: `母船 → ${gate} · 距离 ${view.fleet.distance} · ${view.fleet.seconds} 秒后集结`,
        urgent: false,
      }
    case 'muster':
      return { text: `⚠ 集结中 · ${gate}`, urgent: true }
    case 'assault':
      return { text: `来袭 · 剩 ${view.enemiesLeft} 艘`, urgent: true }
    default:
      return { text: '撤退补给', urgent: false }
  }
}

/** 后勤概况一行字；没有任何后勤建筑与场上物件时返回 null（不占高度）。 */
export function logisticsSummary(l: DefenseView['logistics']): string | null {
  const parts: string[] = []
  if (l.depots > 0) parts.push(`补给站 ${l.depots} · +${Number(l.passivePerSec.toFixed(2))}/秒`)
  if (l.cars > 0 || l.boats > 0) parts.push(`车 ${l.cars} 艇 ${l.boats}`)
  if (l.packs > 0) parts.push(`补给包 ${l.packs}`)
  if (l.crates > 0) parts.push(`战利品箱 ${l.crates}`)
  if (l.wrecks > 0) parts.push(`打捞点 ${l.wrecks}`)
  return parts.length > 0 ? parts.join(' · ') : null
}
