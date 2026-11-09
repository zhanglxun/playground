import type { DefenseView } from '../themes/cliffFortress/defense/defenseController'

/** 母船动向一行字。 */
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

/** 底部防线条下一行的小结：进攻进度、来袭数、母船甲板、目标登陆口、被动收入。 */
export function coreSummary(view: DefenseView): string[] {
  const parts = [
    `${view.actName} · ${view.climax ? '幕末高潮' : `第 ${view.assault}/${view.assaults} 次进攻`}`,
  ]
  if (view.commander === 'assault') parts.push(`⚔ 来袭剩 ${view.enemiesLeft} 艘`)
  else if (view.prep) parts.push('⚓ 整备中')
  else parts.push(`🚢 甲板 ${view.mothershipStock}/${view.mothershipStockMax}`)
  const gates =
    view.targetGates.length > 0 ? view.targetGates : view.targetGate ? [view.targetGate] : []
  if (gates.length > 0 && !view.prep) parts.push(`🎯 ${gates.join('、')}`)
  if (view.tactic) parts.push(`🔥 ${view.tactic}`)
  if (view.logistics.passivePerSec > 0)
    parts.push(`🪙 +${Number(view.logistics.passivePerSec.toFixed(2))}/秒`)
  return parts
}
