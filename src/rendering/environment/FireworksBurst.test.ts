import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FireworksBurst } from './FireworksBurst'

function createCamera(viewHeight: number): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(
    -viewHeight,
    viewHeight,
    viewHeight / 2,
    -viewHeight / 2,
    0.1,
    2000,
  )
  camera.position.set(80, 80, 80)
  camera.lookAt(0, 0, 0)
  return camera
}

function seededRandom(seed = 7): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

/** 按 60fps 推进若干秒，返回期间出现过的最大粒子数。 */
function run(fireworks: FireworksBurst, seconds: number): number {
  let peak = 0
  for (let frame = 0; frame < Math.round(seconds * 60); frame += 1) {
    fireworks.advance(1 / 60)
    peak = Math.max(peak, fireworks.activeParticleCount)
  }
  return peak
}

const target = new THREE.Vector3(0, 0, 0)

describe('FireworksBurst', () => {
  it('stays dark during the day', () => {
    const fireworks = new FireworksBurst(new THREE.Scene(), seededRandom())
    fireworks.observe(0.8, 0, target, createCamera(76))
    expect(run(fireworks, 3)).toBe(0)
  })

  it('fires one three-shell show per night and burns out completely', () => {
    const fireworks = new FireworksBurst(new THREE.Scene(), seededRandom())
    const camera = createCamera(76)
    fireworks.observe(0.05, 3, target, camera)
    // 同一夜里反复观察（每个固定步长都会调）不会重开一场。
    fireworks.observe(0.04, 3, target, camera)

    // 三枚火箭错开升空：头 0.5 秒只有第一枚的头部与尾焰。
    const early = run(fireworks, 0.5)
    expect(early).toBeGreaterThan(0)
    expect(early).toBeLessThan(40)

    // 全部炸开后是数百颗星点。
    expect(run(fireworks, 2.5)).toBeGreaterThan(150)

    // 最后一枚寿命上限约 1.45 + 1 + 3.6 秒，整场在 7 秒内熄灭干净。
    run(fireworks, 4)
    expect(fireworks.activeParticleCount).toBe(0)

    // 下一夜再放。
    fireworks.observe(0.05, 4, target, camera)
    expect(run(fireworks, 1)).toBeGreaterThan(0)
  })

  it('sizes the bursts to the visible frame so every theme sees the same show', () => {
    const spreadAt = (viewHeight: number): number => {
      const fireworks = new FireworksBurst(new THREE.Scene(), seededRandom())
      const camera = createCamera(viewHeight)
      fireworks.observe(0.05, 0, target, camera)
      // 停在前两枚炸开、尚未下坠的时刻；离镜头焦点最远的星点同时反映炸点高度与半径。
      run(fireworks, 1.9)
      return fireworks.measureSpread(target) / viewHeight
    }
    const small = spreadAt(60)
    const large = spreadAt(300)
    expect(small).toBeGreaterThan(0)
    expect(large / small).toBeCloseTo(1, 1)
  })
})
