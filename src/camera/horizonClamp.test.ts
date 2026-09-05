import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { ATOLL_LAGOON_THEME } from '../themes/atollLagoon/atollLagoonTheme'
import { EGYPT_THEME } from '../themes/egypt/egyptTheme'
import { NEW_ZEALAND_THEME } from '../themes/newZealand/newZealandTheme'
import { PARIS_THEME } from '../themes/paris/parisTheme'
import { SYDNEY_THEME } from '../themes/sydney/sydneyTheme'
import { GUANGZHOU_THEME } from '../themes/guangzhou/guangzhouTheme'

/**
 * 俯仰夹紧的几何依据 —— 见 `ParkCameraController.applyHorizonClamp`。
 *
 * 正交视锥是个**盒子**，屏幕底边那条光线的起点高度是
 * `y = R·cos(θ) − halfHeight·sin(θ)`。y < 0 时它从地平面以下出发并继续向下，
 * 永远碰不到任何水平面，画面下沿必然露出 `scene.background`。
 *
 * 这里不实例化 `ParkCameraController`（它要 DOM 和 OrbitControls），而是直接验证
 * 那条不等式，并记录各主题原本配的 80° 全都越界——这正是六个主题都会露白的原因。
 */
function bottomRayOriginY(radius: number, halfHeight: number, polarDegrees: number): number {
  const theta = THREE.MathUtils.degToRad(polarDegrees)
  return radius * Math.cos(theta) - halfHeight * Math.sin(theta)
}

/** 夹紧后的上限，与 `applyHorizonClamp` 同式。 */
function horizonLimitDegrees(radius: number, halfHeight: number): number {
  return THREE.MathUtils.radToDeg(Math.atan2(radius, halfHeight))
}

const THEMES = [
  ['环礁', ATOLL_LAGOON_THEME],
  ['埃及', EGYPT_THEME],
  ['新西兰', NEW_ZEALAND_THEME],
  ['巴黎', PARIS_THEME],
  ['悉尼', SYDNEY_THEME],
  ['广州', GUANGZHOU_THEME],
] as const

describe('地平线俯仰夹紧', () => {
  it('夹紧后底边光线不再从地平面以下出发', () => {
    for (const [name, theme] of THEMES) {
      const { camera } = theme.world
      const radius = Math.hypot(...camera.initialPosition)
      // 最不利的情形是缩到最远：半画幅最大，能压的角度最小。
      const halfHeight = camera.viewHeight / (2 * camera.minZoom)
      const limit = horizonLimitDegrees(radius, halfHeight)

      expect(bottomRayOriginY(radius, halfHeight, limit), `${name} 夹紧后`).toBeCloseTo(0, 6)
      // 稍微超过一点就跌破地平面——说明这个上限是紧的，不是随手取的保守值。
      expect(bottomRayOriginY(radius, halfHeight, limit + 1), `${name} 超出 1°`).toBeLessThan(0)
    }
  })

  it('六个主题配置的 80° 全都越界 —— 这就是画面下沿露白的原因', () => {
    for (const [name, theme] of THEMES) {
      const { camera } = theme.world
      const radius = Math.hypot(...camera.initialPosition)
      const halfHeight = camera.viewHeight / (2 * camera.minZoom)
      expect(camera.maxPolarAngleDegrees, `${name} 的配置值`).toBe(80)
      expect(horizonLimitDegrees(radius, halfHeight), `${name} 的几何上限`).toBeLessThan(80)
    }
  })

  it('夹紧上限永远不低于最小俯仰，否则 OrbitControls 会拿到 max < min 而锁死', () => {
    for (const [name, theme] of THEMES) {
      const { camera } = theme.world
      const radius = Math.hypot(...camera.initialPosition)
      const halfHeight = camera.viewHeight / (2 * camera.minZoom)
      expect(horizonLimitDegrees(radius, halfHeight), `${name}`).toBeGreaterThan(
        camera.minPolarAngleDegrees,
      )
    }
  })
})
