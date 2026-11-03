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
/** 挣扎时持续低震的刷新间隔（毫秒）：每次播一段稍长一点的短效果，接成连续的。 */
export const STRUGGLE_REFRESH_MS = 100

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
          if (next.nibbleKind === 'tap') effects.push(pulse(0, 40, 0.15, 0))
          else if (next.nibbleKind === 'drag') effects.push(pulse(0, 220, 0.2, 0.5))
          else effects.push(pulse(0, 80, 0.3, 0))
        }
        // 真咬：明显的两连震，「现在按！」
        const biteStarted = next.biting && !(was === 'waiting' && previous?.biting)
        if (biteStarted) effects.push(pulse(0, 120, 0, 0.8), pulse(180, 120, 0, 0.8))
      }
      if (next?.phase === 'reeling') {
        if (next.struggling && now - lastStruggle >= STRUGGLE_REFRESH_MS) {
          lastStruggle = now
          // 鱼冲的时候持续低震，张力越高越强；顶对了明显减弱。
          const weak = next.countering ? 0.1 : 0.2 + 0.5 * Math.min(1, next.tension)
          effects.push(pulse(0, STRUGGLE_REFRESH_MS + 40, weak, 0))
        }
        if (!next.struggling && was === 'reeling' && previous?.phase === 'reeling' && previous.struggling)
          stop = true
      }
      if (next?.phase === 'result' && was !== 'result') {
        stop = true
        if (next.outcome === 'snapped') effects.push(pulse(0, 300, 0, 0.8))
        if (next.outcome === 'caught') {
          const beats = CELEBRATION[next.catch?.rarity ?? 'common']
          for (let i = 0; i < beats; i++) effects.push(pulse(i * 180, 100, 0, 0.5))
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

/**
 * 真的去震：`vibrationActuator.playEffect('dual-rumble', …)`。没有这个接口（或调用失败）
 * 时静默跳过。连震靠 `startDelay` 排在一起；同一帧的多段效果分别播。
 */
export function playRumble(pad: Gamepad | null, effects: readonly RumbleEffect[], stop: boolean) {
  const actuator = (pad as (Gamepad & { vibrationActuator?: GamepadHapticActuatorLike }) | null)
    ?.vibrationActuator
  if (!actuator) return
  try {
    if (stop && !effects.length) void actuator.reset?.()?.catch?.(() => undefined)
    for (const effect of effects)
      void actuator
        .playEffect?.('dual-rumble', {
          startDelay: effect.delay,
          duration: effect.duration,
          weakMagnitude: effect.weak,
          strongMagnitude: effect.strong,
        })
        ?.catch?.(() => undefined)
  } catch {
    // 有的浏览器接口在却会抛错：振动只是加分项，忽略。
  }
}

/** 停掉正在震的（暂停、失焦、断开、关掉振动时）。 */
export function stopRumble(pad: Gamepad | null) {
  playRumble(pad, [], true)
}

interface GamepadHapticActuatorLike {
  playEffect?(
    type: 'dual-rumble',
    params: { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number },
  ): Promise<unknown> | undefined
  reset?(): Promise<unknown> | undefined
}
