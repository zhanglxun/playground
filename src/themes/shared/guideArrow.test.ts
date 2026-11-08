import { describe, expect, it } from 'vitest'
import type { FishingGuide } from './boatFishing'
import { GUIDE_PING_SECONDS, guideArrow, guideBand, sameGuide } from './guideArrow'

const guide = (x: number, z: number): FishingGuide => ({
  id: 'g',
  kind: 'treasure',
  label: '金椰子',
  emoji: '🥥',
  x,
  z,
})
// 默认镜头：画面右是 (+x, +z) 方向，画面上是 (-x, +z) 方向。
const VIEW = { rightX: Math.SQRT1_2, rightZ: Math.SQRT1_2 }

describe('寻宝指路箭头（规划 1.14.0 N2）', () => {
  it('points the way the target looks on screen, not along the world axes', () => {
    const at = { x: 0, z: 0 }
    expect(guideArrow(guide(10, 10), at, VIEW).angle).toBe(0) // 正右
    expect(guideArrow(guide(-10, -10), at, VIEW).angle).toBe(180) // 正左
    expect(guideArrow(guide(-10, 10), at, VIEW).angle).toBe(270) // 正上（CSS 顺时针，上是 270）
    expect(guideArrow(guide(10, -10), at, VIEW).angle).toBe(90) // 正下
  })

  it('follows the camera when it turns', () => {
    // 镜头转了 90 度：原来的右变成了下。
    const turned = { rightX: -Math.SQRT1_2, rightZ: Math.SQRT1_2 }
    expect(guideArrow(guide(10, 10), { x: 0, z: 0 }, turned).angle).toBe(90)
  })

  it('rounds to five degrees so the arrow does not jitter', () => {
    const a = guideArrow(guide(100, 101), { x: 0, z: 0 }, VIEW).angle
    expect(a % 5).toBe(0)
  })

  it('gets louder the closer it is, and is silent from far away', () => {
    expect(guideBand(100)).toBe('far')
    expect(guideBand(40)).toBe('near')
    expect(guideBand(15)).toBe('close')
    expect(guideBand(5)).toBe('here')
    expect(GUIDE_PING_SECONDS.far).toBeNull()
    expect(GUIDE_PING_SECONDS.near!).toBeGreaterThan(GUIDE_PING_SECONDS.close!)
    expect(GUIDE_PING_SECONDS.close!).toBeGreaterThan(GUIDE_PING_SECONDS.here!)
  })

  it('knows when nothing changed, so the store is not written every frame', () => {
    const a = guideArrow(guide(30, 30), { x: 0, z: 0 }, VIEW)
    expect(sameGuide(a, guideArrow(guide(30, 30), { x: 0, z: 0 }, VIEW))).toBe(true)
    expect(sameGuide(a, guideArrow(guide(30, 30.05), { x: 0, z: 0 }, VIEW))).toBe(true)
    expect(sameGuide(a, guideArrow(guide(30, 80), { x: 0, z: 0 }, VIEW))).toBe(false)
    expect(sameGuide(null, null)).toBe(true)
    expect(sameGuide(a, null)).toBe(false)
  })
})
