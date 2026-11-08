import type { LaunchStatus } from '../themes/shared/boatFishing'

/** 离发射还剩多久才显示在卡片上（秒）；再早的话卡片会一直挂着，太啰嗦。 */
const LAUNCH_SHOW_WITHIN = 120

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** 火箭那一行的文字；不该显示时返回 null。 */
export function launchLine(launch: LaunchStatus | null): { text: string; urgent: boolean } | null {
  if (!launch) return null
  if (launch.phase === 'countdown')
    return { text: `🚀 发射倒计时 ${launch.seconds ?? ''}`, urgent: (launch.seconds ?? 99) <= 10 }
  if (launch.phase === 'ignition') return { text: '🚀 点火！', urgent: true }
  if (launch.phase === 'ascent') return { text: '🚀 升空中', urgent: false }
  if (launch.seconds !== null && launch.seconds <= LAUNCH_SHOW_WITHIN)
    return { text: `🚀 ${clock(launch.seconds)} 后发射`, urgent: false }
  return null
}
