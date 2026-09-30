import * as THREE from 'three'

/**
 * 程序化建模共用的数学小件。
 *
 * 这些函数原先在十几个文件里各抄了一份（翡翠孤峰 9 份 `hash(seed)`、崖岛要塞 2 份、
 * 新西兰 3 份 `hashUnit`、四份 `smoothstep`……），公式逐字相同。抄一份的代价不在行数，
 * 在**改一处漏九处**：布点必须确定（刷新不换位置），一旦某份悄悄改了常数，
 * 只有那一个文件的布点会漂，且单测未必能抓到。
 *
 * **数值必须与原实现逐位一致**：所有布点、雾团、碎石的位置都由它们决定，
 * 换成"更好的"哈希会让每个主题的场景整体换一副样子。改公式属于视觉变更，不属于重构。
 */

/** 确定性伪随机：一个种子 → [0, 1)。 */
export function seedUnit(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** 确定性伪随机：两个坐标加一个盐 → [0, 1)。 */
export function hashUnit(a: number, b: number, salt: number): number {
  const n = Math.sin(a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453
  return n - Math.floor(n)
}

/** 平滑阶梯：`value` 在 `edge0..edge1` 之间由 0 平滑升到 1。参数顺序与 GLSL 不同（value 在前）。 */
export function smoothstep(value: number, edge0: number, edge1: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** 便宜的确定性平滑噪声（约 -1..1），做雪线、岩带、色差用。 */
export function wobble(x: number, z: number, frequency: number): number {
  return (
    Math.sin(x * frequency + Math.cos(z * frequency * 0.7)) *
    Math.cos(z * frequency * 1.3 - x * 0.2)
  )
}

/** 斜面着色的固定光源方向：所有 flat-shading 顶点色地形共用，保证不同主题的明暗面朝向一致。 */
export const FACET_LIGHT = new THREE.Vector3(-0.45, 0.72, 0.53).normalize()

/**
 * 按面法线与 {@link FACET_LIGHT} 的点积给出的明暗系数。平地的点积正好是 0.72，系数为 1；
 * 亮面推向 `max`，背光面压向 `min`。不同地形的钳位范围略有差异，由调用方传入。
 */
export function facetShade(normalDotLight: number, min = 0.58, max = 1.28): number {
  return THREE.MathUtils.clamp(1 + (normalDotLight - 0.72) * 1.5, min, max)
}
