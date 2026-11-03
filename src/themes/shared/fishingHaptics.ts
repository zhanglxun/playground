import type { FishingSnapshot } from './boatFishing'

/**
 * 钓鱼的手柄振动（规划 1.13.0 T9b/T9c）：只读钓鱼快照的变化，输出「该怎么震」，和具体手柄、
 * 浏览器接口解耦（`GamepadRumble` 负责真的去震）。对标《动物森友会》：鱼碰竿轻震，
 * 咬钩更强，强度随鱼的大小变化。
 *
 * 振动**只是加分项**：视觉和声音才是主信号；不支持振动的手柄和浏览器静默跳过。
 * 强度上限 `MAX_MAGNITUDE`；同类效果限频；暂停、结局、断开时立刻停。
 */

export interface RumbleEffect {
  /** 从现在起延后多少毫秒开始（排连震用）。 */
  delay: number
  duration: number
  weak: number
  strong: number
}

export const MAX_MAGNITUDE = 0.8
/**
 * 挣扎时持续低震的刷新间隔（毫秒）。每次播的效果比间隔长一截（`STRUGGLE_OVERLAP_MS`）：
 * 浏览器里新效果会**抢占**旧的，接得上马达才不会每次都重新起转。
 */
export const STRUGGLE_REFRESH_MS = 120
const STRUGGLE_OVERLAP_MS = 100

const pulse = (delay: number, duration: number, weak: number, strong: number): RumbleEffect => ({
  delay,
  duration,
  weak: Math.min(MAX_MAGNITUDE, weak),
  strong: Math.min(MAX_MAGNITUDE, strong),
})

/** 按稀有度的庆祝节奏：普通 1 下、少见 2 下、稀有 3 下。 */
const CELEBRATION = { common: 1, uncommon: 2, rare: 3 } as const

export function createFishingHaptics() {
  let lastStruggle = -Infinity
  return {
    /**
     * @param now 毫秒时间戳（`performance.now()`）。
     * @returns 这一帧要播的效果；`stop: true` 表示先把正在震的停掉。
     */
    step(
      previous: FishingSnapshot | null,
      next: FishingSnapshot | null,
      now: number,
    ): { effects: RumbleEffect[]; stop: boolean } {
      const effects: RumbleEffect[] = []
      let stop = false
      const was = previous?.phase
      if (next?.phase === 'waiting') {
        // 假咬：按鱼的大小（T3 的三档）。小鱼两下轻点会各触发一次，自然就是「嗒嗒」。
        const nibbleStarted = next.nibble && !(was === 'waiting' && previous?.nibble)
        if (nibbleStarted) {
          // 太短太弱的效果马达转不起来（40ms、0.15 在多数手柄上等于没震），所以轻点也给 70ms。
          if (next.nibbleKind === 'tap') effects.push(pulse(0, 70, 0.35, 0.2))
          else if (next.nibbleKind === 'drag') effects.push(pulse(0, 260, 0.3, 0.6))
          else effects.push(pulse(0, 110, 0.4, 0.3))
        }
        // 真咬：明显的两连震，「现在按！」
        const biteStarted = next.biting && !(was === 'waiting' && previous?.biting)
        if (biteStarted) effects.push(pulse(0, 120, 0.3, 0.8), pulse(200, 120, 0.3, 0.8))
      }
      if (next?.phase === 'reeling') {
        if (next.struggling && now - lastStruggle >= STRUGGLE_REFRESH_MS) {
          lastStruggle = now
          // 鱼冲的时候持续低震，张力越高越强；顶对了明显减弱。
          const tension = Math.min(1, next.tension)
          const weak = next.countering ? 0.15 : 0.25 + 0.45 * tension
          const strong = next.countering ? 0 : 0.1 + 0.3 * tension
          effects.push(pulse(0, STRUGGLE_REFRESH_MS + STRUGGLE_OVERLAP_MS, weak, strong))
        }
        if (!next.struggling && was === 'reeling' && previous?.phase === 'reeling' && previous.struggling)
          stop = true
      }
      if (next?.phase === 'result' && was !== 'result') {
        stop = true
        if (next.outcome === 'snapped') effects.push(pulse(0, 300, 0, 0.8))
        if (next.outcome === 'caught') {
          const beats = CELEBRATION[next.catch?.rarity ?? 'common']
          for (let i = 0; i < beats; i++) effects.push(pulse(i * 200, 110, 0.2, 0.5))
        }
      }
      if (next?.phase === 'found' && was !== 'found')
        for (let i = 0; i < 3; i++) effects.push(pulse(i * 160, 90, 0.2, 0.45))
      // 收竿、离开钓点：别让上一段振动拖着。
      if (!next && previous) stop = true
      return { effects, stop }
    },
  }
}

/** 还没到点的后续效果。浏览器的 `playEffect` 没有队列，所以连震要自己按时间一段一段发。 */
let pending: ReturnType<typeof setTimeout>[] = []
const cancelPending = () => {
  for (const timer of pending) clearTimeout(timer)
  pending = []
}

/**
 * 真的去震：`vibrationActuator.playEffect('dual-rumble', …)`。没有这个接口（或调用失败）
 * 时静默跳过。
 *
 * **新的 `playEffect` 会抢占正在播的（包括还在 `startDelay` 里等着的）**，所以同一帧发出的
 * 多段效果不能一股脑丢给浏览器——只有最后一段会响。这里 `delay` 为 0 的立刻播，其余按时间
 * 用定时器一段一段发，每段都是立即开始；新的一批效果或停止会先取消没发出的后续段。
 */
export function playRumble(pad: Gamepad | null, effects: readonly RumbleEffect[], stop: boolean) {
  const actuator = (pad as (Gamepad & { vibrationActuator?: GamepadHapticActuatorLike }) | null)
    ?.vibrationActuator
  if (!actuator) return
  if (stop || effects.some((effect) => effect.delay > 0)) cancelPending()
  try {
    if (stop && !effects.length) void actuator.reset?.()?.catch?.(() => undefined)
    const fire = (effect: RumbleEffect) => {
      try {
        void actuator
          .playEffect?.('dual-rumble', {
            startDelay: 0,
            duration: effect.duration,
            weakMagnitude: effect.weak,
            strongMagnitude: effect.strong,
          })
          ?.catch?.(() => undefined)
      } catch {
        // 有的浏览器接口在却会抛错：振动只是加分项，忽略。
      }
    }
    const now = effects.filter((effect) => effect.delay <= 0)
    // 同一刻的多段只留最后一段（反正会被抢占）。
    if (now.length) fire(now[now.length - 1]!)
    for (const effect of effects)
      if (effect.delay > 0) pending.push(setTimeout(() => fire(effect), effect.delay))
  } catch {
    // 有的浏览器接口在却会抛错：振动只是加分项，忽略。
  }
}

/** 停掉正在震的（暂停、失焦、断开、关掉振动时），并取消还没发出的后续段。 */
export function stopRumble(pad: Gamepad | null) {
  cancelPending()
  playRumble(pad, [], true)
}

interface GamepadHapticActuatorLike {
  playEffect?(
    type: 'dual-rumble',
    params: { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number },
  ): Promise<unknown> | undefined
  reset?(): Promise<unknown> | undefined
}
