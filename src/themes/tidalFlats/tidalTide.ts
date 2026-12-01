import * as THREE from 'three'

import { computeSunDirection } from '../../domain/weather/dayCycle'
import type { WorldAmbient } from '../shared/softMist'
import { HIGH_TIDE, LOW_TIDE, TIDE, tideLevel, tideRate } from './tidalTerrain'

/**
 * 潮汐滩涂的**单一数据源**：一个状态对象，每帧算一次，所有跟潮水有关的东西都读它。
 *
 * 学的是研究报告（`docs/research/northlight-thawhouse-architecture-study.md` §1）里
 * `goal → cur → W` 的做法——温度一个滑块，雪、霜、融化、风、声音全部从它派生，
 * 画面永远自洽。这里的"滑块"是一天里的时刻：
 *
 * - `level`：潮位；水面高度、湿痕、白沫、鸟站的位置、船浮不浮起来都由它决定。
 * - `theta`：潮相（0..2π，0 = 高潮，π = 低潮）。着色器用它**解析地**算出某个高度
 *   "露出水面多久了"，不需要逐帧回读纹理（报告 §3 的泡沫记忆，换成了闭式解）。
 * - `mirror`：湿泥与积水映出的天色（§4.3 的时段色板），`sunDir` / `sunGlint`：
 *   湿沙闪点要对准的太阳方向与亮度。
 */
export interface TideState {
  level: number
  /** 每整天变化多少米，负值是退潮。 */
  rate: number
  /** 潮相：0 = 高潮，π = 低潮，(0, π) 退潮、(π, 2π) 涨潮。 */
  theta: number
  /** 1 = 正在退潮，0 = 正在涨潮（平滑过渡）。 */
  falling: number
  mirror: THREE.Color
  sunDir: THREE.Vector3
  /** 闪点亮度（太阳越低、天越晴越亮；夜里为 0）。 */
  sunGlint: number
  sunColor: THREE.Color
}

/** 天色倒影的时段关键帧（小时 → sRGB）。见设计稿 §4.3。 */
const MIRROR_KEYS: readonly (readonly [hour: number, hex: number])[] = [
  [0, 0x1b2943],
  [4.6, 0x1f2c48],
  [5.5, 0xe9b9a8],
  [7, 0xd9c8bc],
  [9, 0xc3d3dc],
  [12, 0xb6cbd8],
  [15.5, 0xd3cdb8],
  [17, 0xf0b66e],
  [18, 0xe98a62],
  [19, 0x8d6f9c],
  [20.2, 0x26304d],
  [24, 0x1b2943],
]
const MIRROR_COLOURS = MIRROR_KEYS.map(([, hex]) => new THREE.Color(hex))
const OVERCAST = new THREE.Color(0x9aa3a6)
const overcastTone = new THREE.Color()
const SUN_WARM = new THREE.Color(0xffb57a)
const SUN_WHITE = new THREE.Color(0xfff4e2)

export function mirrorColourAt(hour: number, target: THREE.Color): THREE.Color {
  const h = ((hour % 24) + 24) % 24
  for (let i = 0; i < MIRROR_KEYS.length - 1; i++) {
    const [h0] = MIRROR_KEYS[i]!
    const [h1] = MIRROR_KEYS[i + 1]!
    if (h < h0 || h > h1) continue
    const t = (h - h0) / (h1 - h0)
    // 平滑插值：关键帧之间不出现折角（倒影颜色突然换挡会很显眼）。
    return target.copy(MIRROR_COLOURS[i]!).lerp(MIRROR_COLOURS[i + 1]!, t * t * (3 - 2 * t))
  }
  return target.copy(MIRROR_COLOURS[0]!)
}

export function createTideState(): TideState {
  return {
    level: tideLevel(0.5),
    rate: 0,
    theta: 0,
    falling: 0,
    mirror: new THREE.Color(),
    sunDir: new THREE.Vector3(0, 1, 0),
    sunGlint: 0,
    sunColor: new THREE.Color(),
  }
}

/** 从昼夜与天气推进潮汐状态。 */
export function updateTideState(state: TideState, ambient: WorldAmbient): TideState {
  const f = ((ambient.dayFraction % 1) + 1) % 1
  state.level = tideLevel(f)
  state.rate = tideRate(f)
  state.theta = (4 * Math.PI * f) % (Math.PI * 2)
  const normalised = state.rate / (TIDE.amplitude * 4 * Math.PI)
  state.falling = THREE.MathUtils.smoothstep(-normalised, -0.3, 0.3)
  const overcast = THREE.MathUtils.clamp(Math.max(ambient.rain, ambient.fog) * 0.8, 0, 0.8)
  mirrorColourAt(f * 24, state.mirror).lerp(
    overcastTone.copy(OVERCAST).multiplyScalar(0.25 + 0.75 * ambient.daylight),
    overcast,
  )
  const sun = computeSunDirection(ambient.daylight, f)
  state.sunDir.set(sun.x, sun.y, sun.z).normalize()
  const day = THREE.MathUtils.smoothstep(ambient.daylight, 0.08, 0.4)
  // 太阳越低，闪点越暖越亮（掠射角下湿面像镜子）。
  const low = 1 - THREE.MathUtils.smoothstep(sun.y, 0.25, 0.75)
  state.sunGlint = day * (1 - overcast) * (0.55 + 0.75 * low)
  state.sunColor.copy(SUN_WHITE).lerp(SUN_WARM, low)
  return state
}

/** 某个高度在当前潮相下"露出水面多久了"（以潮相弧度计）；在水下返回 0，从不被淹返回 ∞。 */
export function exposedFor(height: number, theta: number): number {
  if (height >= HIGH_TIDE) return Infinity
  if (height <= LOW_TIDE) return 0
  const emerged = Math.acos(THREE.MathUtils.clamp((height - TIDE.mean) / TIDE.amplitude, -1, 1))
  const t = ((theta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
  if (t < emerged) return 0
  // 退潮时在 emerged 露出；涨潮时淹没于 2π - emerged。
  if (t > Math.PI * 2 - emerged) return 0
  return t - emerged
}

/** GLSL 版的 `exposedFor`，供地表着色器解析地算湿痕与白沫残迹。 */
export const TIDE_GLSL = /* glsl */ `
uniform float tfTide;
uniform float tfTheta;
float tfExposedFor(float height) {
  if (height >= ${HIGH_TIDE.toFixed(4)}) return 100.0;
  float emerged = acos(clamp((height - ${TIDE.mean.toFixed(4)}) / ${TIDE.amplitude.toFixed(4)}, -1.0, 1.0));
  if (tfTheta < emerged || tfTheta > 6.2831853 - emerged) return 0.0;
  return tfTheta - emerged;
}
`
