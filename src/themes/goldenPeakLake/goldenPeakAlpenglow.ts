import * as THREE from 'three'

import type { WorldAmbient } from '../shared/softMist'
import { GROUND_Y } from './goldenPeakLakeTerrain'

/**
 * 日照金山：傍晚太阳低下去时，谷底先进阴影，**日照线**沿墙面往上爬，最后只剩峰尖亮。
 *
 * 只读光照系统给的 `WorldAmbient`（时刻、日照、雾、雨），不另做时段（黑沙岸的规矩）。
 * 墙、尖峰、雪、瀑布共用这一份 uniform，所以同一高度的东西颜色永远一致——火瀑就是
 * 瀑布上半截落在日照线以上时被染橙。
 *
 * 设计见 `docs/design/specs/金峰镜湖-场景设计.md` §4.2。
 */

/** 日照线扫过的高度范围：从谷底以上一点，到尖峰顶以上（最后一刻只剩峰尖）。 */
export const GLOW_BOTTOM = GROUND_Y + 6
export const GLOW_TOP = GROUND_Y + 84

/**
 * 傍晚窗口（小时）：日照线从开始爬到爬出峰顶。游戏里 19:00 日落（`daylight` 归零）；
 * 时段刻度"黄昏"钉在 17:37，日照线在墙半腰；"暮色"钉在 18:52，只剩峰尖亮。
 */
const DUSK_START = 16.2
const DUSK_END = 19.1

export interface AlpenglowState {
  /** 0～1，整体强度。正午、夜里、阴雨雾天为 0。 */
  strength: number
  /** 日照线的世界高度。 */
  line: number
  /** 0 = 金黄，1 = 粉紫（越晚越粉）。 */
  hue: number
  /** 暖色自发光的比例：天越暗越高，最后那一下峰尖是全画面最亮的东西。 */
  emissive: number
}

export function alpenglowAt(ambient: WorldAmbient): AlpenglowState {
  const hour = ambient.dayFraction * 24
  const t = THREE.MathUtils.clamp((hour - DUSK_START) / (DUSK_END - DUSK_START), 0, 1)
  // 两头淡入淡出：刚开始只是暖一点，最后峰尖那一下最浓，爬出峰顶后熄灭。
  const envelope =
    THREE.MathUtils.smoothstep(t, 0, 0.25) * (1 - THREE.MathUtils.smoothstep(t, 0.9, 1))
  const clear = 1 - Math.max(ambient.fog, ambient.rain * 0.9)
  const lit = THREE.MathUtils.smoothstep(ambient.daylight, 0, 0.06)
  return {
    strength: envelope * clear * lit,
    line: THREE.MathUtils.lerp(GLOW_BOTTOM, GLOW_TOP, t),
    hue: THREE.MathUtils.smoothstep(t, 0.35, 0.85),
    emissive: 0.5 + 0.7 * (1 - THREE.MathUtils.smoothstep(ambient.daylight, 0.05, 0.4)),
  }
}

/** 所有招牌件共用的一份 uniform。 */
export function createAlpenglowUniforms() {
  return {
    uGlowStrength: { value: 0 },
    uGlowLine: { value: GLOW_BOTTOM },
    uGlowHue: { value: 0 },
    uGlowEmissive: { value: 0.5 },
  }
}
export type AlpenglowUniforms = ReturnType<typeof createAlpenglowUniforms>

export function updateAlpenglowUniforms(uniforms: AlpenglowUniforms, ambient: WorldAmbient): void {
  const state = alpenglowAt(ambient)
  uniforms.uGlowStrength.value = state.strength
  uniforms.uGlowLine.value = state.line
  uniforms.uGlowHue.value = state.hue
  uniforms.uGlowEmissive.value = state.emissive
}

/**
 * 片元着色器里的日照线函数。`gpGlowAbove(y)` 是该高度落在日照线以上的程度（3 单位软边）；
 * `gpGlowColour()` 是当下的暖色。颜色是线性值。
 */
export const ALPENGLOW_GLSL = /* glsl */ `
uniform float uGlowStrength;
uniform float uGlowLine;
uniform float uGlowHue;
uniform float uGlowEmissive;
float gpGlowAbove(float y) { return smoothstep(uGlowLine - 7.0, uGlowLine + 7.0, y); }
// 日照线刚扫过的那一截最亮（低角度阳光正打在这里）："金边"。
float gpGlowRim(float y) { return smoothstep(uGlowLine - 2.0, uGlowLine + 6.0, y) * (1.0 - smoothstep(uGlowLine + 6.0, uGlowLine + 26.0, y)); }
vec3 gpGlowColour() { return mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.48, 0.52), uGlowHue); }
`

/**
 * 给一个 MeshStandardMaterial 的着色器打上日照金山：日照线以上乘暖色并加一层暖色自发光
 * （物理光照下太阳已经很低，单靠乘色会是暗橙），以下压一层冷蓝。`worldY` 是片元着色器里
 * 可用的世界高度表达式。
 */
export function patchAlpenglow(
  shader: THREE.WebGLProgramParametersWithUniforms,
  uniforms: AlpenglowUniforms,
  worldY: string,
): void {
  Object.assign(shader.uniforms, uniforms)
  shader.fragmentShader = ALPENGLOW_GLSL + shader.fragmentShader
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    /* glsl */ `#include <emissivemap_fragment>
    {
      float above = gpGlowAbove(${worldY});
      float rim = gpGlowRim(${worldY});
      vec3 warm = gpGlowColour();
      // 亮的东西（雪、浅色岩）被染得最透：自发光按底色亮度的平方加，雪顶是全画面最亮的金色。
      float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
      totalEmissiveRadiance += diffuseColor.rgb * warm * above * uGlowStrength * uGlowEmissive * (0.7 + 0.9 * lum * lum + 0.5 * rim);
      // 日照线以下：通透的冷蓝阴影（不是压暗发浑）。
      diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.8, 0.9, 1.12), warm * 1.3, above), uGlowStrength);
    }`,
  )
}
