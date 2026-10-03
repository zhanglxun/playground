import * as THREE from 'three'

import { smoothstep } from '../shared/proceduralMath'

/**
 * 熔岩入海（S3）的形状规则：东侧一小片新熔岩三角洲。
 *
 * 参照 `concept-05-lava-entry-night.png`：苔原东缘外一片低矮平坦的黑色新熔岩地，表面是绳状
 * 旋纹，外缘一道只有几米高的低崖落进海里；两三条窄窄的熔岩细流从内陆流过来、挂下低崖入海。
 * **只占画面一小角**（用户拍板：熔岩只做一处小入海点，当夜景彩蛋）。
 *
 * 和石柱岬角一样，这里只放形状，不依赖地形模块（地形反过来读它）。
 */

export const LAVA = {
  /** 三角洲中心方位（世界方位角；0 = 正东，略偏南朝向默认镜头）。 */
  angle: 0.12,
  /** 方位半宽（弧度）。 */
  halfSpan: 0.13,
  /** 伸出岩岸水线外多远（形状半径）。 */
  reach: 9,
  /** 从苔原外缘往内陆铺多深。 */
  inland: 15,
} as const

/** 熔岩的来处（世界 x, z）：三角洲内陆端。绳状旋纹以它为心，细流从它附近出发。 */
export const LAVA_VENT: readonly [number, number] = [95, 11]

export interface LavaFrame {
  edge: number
  shore: number
}

function lavaOffset(angle: number): number {
  const a = angle - LAVA.angle
  return Math.atan2(Math.sin(a), Math.cos(a))
}

/** 三角洲外缘（形状半径）：中间凸出最远，两侧收。 */
export function lavaOuter(angle: number, frame: LavaFrame): number {
  const t = lavaOffset(angle) / LAVA.halfSpan
  return frame.shore + LAVA.reach * Math.max(0, 1 - t * t) ** 0.6
}

/** 熔岩地压过原地形的权重（0～1）。 */
export function lavaFactor(angle: number, r: number, frame: LavaFrame): number {
  const a = Math.abs(lavaOffset(angle))
  if (a >= LAVA.halfSpan) return 0
  // 方位边缘不齐：两侧被一条低频起伏咬出几个舌头。
  const ragged = LAVA.halfSpan * (0.8 + 0.2 * Math.sin(r * 0.35 + 1.3))
  const span = 1 - smoothstep(a, ragged * 0.75, ragged)
  const rise = smoothstep(r, frame.edge - LAVA.inland, frame.edge - LAVA.inland + 6)
  const outer = lavaOuter(angle, frame)
  return span * rise * (1 - smoothstep(r, outer - 0.3, outer + 0.8))
}

/**
 * 熔岩地的目标高度：比苔原低一截（熔岩往低处流，2.2～2.8，与 GROUND_Y 不等所以不可建），
 * 表面有绳状起伏；到外缘前 3 单位一道低崖落到水下。
 */
export function lavaProfile(
  angle: number,
  r: number,
  frame: LavaFrame,
  x: number,
  z: number,
): number {
  const ropes =
    Math.sin(
      Math.hypot(x - LAVA_VENT[0], z - LAVA_VENT[1]) * 1.4 + Math.sin(x * 0.3 + z * 0.2) * 2,
    ) * 0.12
  const swell = Math.sin(x * 0.17 - z * 0.11) * 0.18
  const outer = lavaOuter(angle, frame)
  const surface = 2.5 + ropes + swell - 0.5 * smoothstep(r, frame.edge, outer - 3)
  return THREE.MathUtils.lerp(surface, -1.4, smoothstep(r, outer - 3, outer))
}
