import * as THREE from 'three'
const CAPSULE_RISER = [0, 2.3, 0] as const

/** 空投箱带伞下降到第 `age` 秒的位置：匀速往下，水平从放下的地方飘到落点，轻轻左右摆。 */
export function baselineAirdropFall(box: {
  id: number
  x: number
  z: number
  age: number
  descent?: { from: { x: number; y: number; z: number }; seconds: number }
}) {
  const d = box.descent!
  const k = Math.min(1, box.age / d.seconds)
  const ease = k * k * (3 - 2 * k)
  return {
    x: d.from.x + (box.x - d.from.x) * ease,
    z: d.from.z + (box.z - d.from.z) * ease,
    y: d.from.y + (0.25 - d.from.y) * k,
    sway: Math.sin(box.age * 1.9 + box.id) * 0.12 * (1 - k * 0.7),
  }
}

/** 回收舱下降的节奏：前 `CAPSULE_DROGUE` 段时间只有减速伞，快速下坠掉 `CAPSULE_DROGUE_DROP` 的高度。 */
const CAPSULE_DROGUE = 0.22
const CAPSULE_DROGUE_DROP = 0.4
/** 主伞从收拢到张满用的时间占比，以及张开那一下的回弹。 */
const CAPSULE_INFLATE = 0.09
const CAPSULE_SWING = 0.17

const capsuleScratch = {
  pivot: new THREE.Vector3(),
  quaternion: new THREE.Quaternion(),
  euler: new THREE.Euler(),
  scale: new THREE.Vector3(),
  back: new THREE.Matrix4(),
}

/**
 * 回收舱带伞下降到第 `age` 秒的摆放（舱体、主伞组各一个矩阵）：
 * - 高度：减速伞阶段先快速下坠（越来越快），主伞张开那一刻猛地减速，之后匀速飘下，最后落到水线。
 * - 主伞：减速伞阶段收拢成细细一束，随后在 `CAPSULE_INFLATE` 里张满（带一点回弹）。
 * - 摆动：整组绕伞绳汇合点摆（舱体是摆锤，伞面摆得小、方向相反）；开伞那一下摆得最大，之后慢慢收敛；
 *   整组缓慢自转。
 */
export function baselineCapsuleFall(box: {
  id: number
  x: number
  z: number
  age: number
  descent?: { from: { x: number; y: number; z: number }; seconds: number }
}) {
  const d = box.descent!
  const k = Math.min(1, box.age / d.seconds)
  const height =
    k < CAPSULE_DROGUE
      ? CAPSULE_DROGUE_DROP * Math.pow(k / CAPSULE_DROGUE, 1.6)
      : CAPSULE_DROGUE_DROP +
        (1 - CAPSULE_DROGUE_DROP) * ((k - CAPSULE_DROGUE) / (1 - CAPSULE_DROGUE))
  const ease = k * k * (3 - 2 * k)
  const x = d.from.x + (box.x - d.from.x) * ease,
    z = d.from.z + (box.z - d.from.z) * ease,
    y = d.from.y + (0.02 - d.from.y) * height
  const opened = Math.max(0, Math.min(1, (k - CAPSULE_DROGUE) / CAPSULE_INFLATE))
  const inflate =
    opened * opened * (3 - 2 * opened) +
    0.12 * Math.sin(Math.PI * Math.min(1, opened * 1.6)) * (opened < 1 ? 1 : 0)
  const sinceOpen = Math.max(0, box.age - CAPSULE_DROGUE * d.seconds)
  const swing =
    k < CAPSULE_DROGUE
      ? 0.05 * Math.sin(box.age * 5 + box.id)
      : CAPSULE_SWING *
        (0.45 + 0.55 * Math.exp(-sinceOpen * 0.5)) *
        Math.sin(sinceOpen * 2.2 + box.id) *
        (1 - k * 0.5)
  const yaw = box.id * 1.3 + box.age * 0.25
  const riser = CAPSULE_RISER
  const assemble = (tilt: number, spread: number, stretch: number) => {
    const s = capsuleScratch
    s.pivot.set(x + riser[0], y + riser[1], z + riser[2])
    s.quaternion.setFromEuler(s.euler.set(tilt, yaw, tilt * 0.6, 'YXZ'))
    s.scale.set(spread, stretch, spread)
    s.back.makeTranslation(-riser[0], -riser[1], -riser[2])
    return new THREE.Matrix4().compose(s.pivot, s.quaternion, s.scale).multiply(s.back)
  }
  return {
    capsule: assemble(swing, 1, 1),
    // 减速伞阶段：主伞收拢成一束（横向很窄、竖向略短）；张开后满幅。
    chute: assemble(-swing * 0.35, 0.14 + 0.86 * inflate, 0.6 + 0.4 * Math.min(1, inflate)),
  }
}
