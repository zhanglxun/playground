import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CEREMONY_GLOW_CAPACITY, type GlowPoint } from '../blindBox/freighterVisuals'
import { seededRandom } from '../fishing/fishingSpots'
import { LAUNCH_FX, LAUNCH_GLOW_MAX, launchGlows, rocketMatrix } from './launchEffects'
import { LAUNCH_TUNING as T, LaunchPad } from './launchSequence'

const site = { x: 10, z: -20 }
const open = { unlocked: true, water: () => true }

/** 一台直接跳到发射前的发射台。 */
function padNearLaunch() {
  const pad = new LaunchPad(site, seededRandom(4))
  ;(pad as unknown as { wait: number }).wait = 0.05
  return pad
}

describe('发射的演出（规划 1.16.0 §4.4）', () => {
  it('never pushes more dots than the glow batch can hold, and every dot stays a fine dot', () => {
    expect(LAUNCH_GLOW_MAX + 40).toBeLessThanOrEqual(CEREMONY_GLOW_CAPACITY)
    const pad = padNearLaunch()
    let peak = 0,
      clock = 0
    const glows: GlowPoint[] = []
    for (let i = 0; i < 900; i++) {
      pad.update(0.1, open)
      glows.length = 0
      launchGlows(pad, (clock += 0.1), glows)
      peak = Math.max(peak, glows.length)
      for (const glow of glows) {
        expect(glow.size).toBeLessThanOrEqual(0.26)
        expect(glow.stretch ?? 1).toBe(1)
        expect(Number.isFinite(glow.x + glow.y + glow.z)).toBe(true)
      }
    }
    expect(peak).toBeGreaterThan(150)
    expect(peak).toBeLessThanOrEqual(LAUNCH_GLOW_MAX)
  })

  it('draws a layered flame on ignition that is stopped by the pad deck and spills outwards', () => {
    const pad = padNearLaunch()
    while (pad.phase !== 'ignition') pad.update(0.1, open)
    for (let i = 0; i < 20; i++) pad.update(0.1, open)
    const glows: GlowPoint[] = []
    launchGlows(pad, 12.3, glows)
    const colors = new Set(glows.map((g) => g.color))
    // 白芯、淡黄、橙、红外焰都有。
    for (const color of ['#fffdf0', '#ffe27a', '#ffab3d', '#ff6f24']) expect(colors.has(color)).toBe(true)
    // 尾焰没有钻到台面以下太多（被挡住往外摊开）。
    const flame = glows.filter((g) => ['#fffdf0', '#ffe27a', '#ffab3d', '#ff6f24', '#e2401c'].includes(g.color))
    expect(flame.length).toBeGreaterThanOrEqual(LAUNCH_FX.flameDots - 2)
    for (const one of flame) expect(one.y).toBeGreaterThanOrEqual(pad.mountY - 0.4)
    // 点火后的冲击波环和地面水汽。
    expect(glows.filter((g) => g.y < 0.5 && Math.hypot(g.x - site.x, g.z - site.z) > 3).length).toBeGreaterThan(10)
  })

  it('keeps the rocket pointing straight up (and over the pad) for the first seconds of the climb', () => {
    const pad = padNearLaunch()
    while (pad.phase !== 'ascent') pad.update(0.1, open)
    const matrix = new THREE.Matrix4()
    const up = new THREE.Vector3()
    for (let t = 0; pad.seconds < T.verticalSeconds - 0.1; t += 0.1) {
      rocketMatrix(pad, 50 + t, matrix)
      up.setFromMatrixColumn(matrix, 1).normalize()
      expect(up.y).toBeCloseTo(1, 6)
      const at = new THREE.Vector3().setFromMatrixPosition(matrix)
      expect(Math.hypot(at.x - site.x, at.z - site.z)).toBeLessThanOrEqual(LAUNCH_FX.shakeAmplitude * 1.6)
      pad.update(0.1, open)
    }
    // 之后才倾向下游。
    for (let i = 0; i < 80; i++) pad.update(0.1, open)
    rocketMatrix(pad, 60, matrix)
    up.setFromMatrixColumn(matrix, 1).normalize()
    expect(up.y).toBeLessThan(0.99)
    const downrange = new THREE.Vector3(Math.sin(pad.downrange), 0, Math.cos(pad.downrange))
    expect(up.dot(downrange)).toBeGreaterThan(0.1)
  })

  it('leaves a smoke column along the path it actually flew, drifting with the wind and fading away', () => {
    const pad = padNearLaunch()
    while (pad.phase !== 'ascent') pad.update(0.1, open)
    for (let i = 0; i < 40; i++) pad.update(0.1, open)
    const glows: GlowPoint[] = []
    launchGlows(pad, 30, glows)
    const column = glows.filter((g) => g.y > pad.mountY + 1 && ['#f1f3f5', '#dde2e6', '#f3e6d6'].includes(g.color))
    expect(column.length).toBeGreaterThan(8)
    // 4 秒时还在垂直段：烟柱只被风吹偏一点（风速 × 时间 + 扩散）。
    for (const one of column) expect(Math.hypot(one.x - site.x, one.z - site.z)).toBeLessThan(6)
    // 很久以后烟柱散完。
    for (let i = 0; i < 600 && pad.status.phase !== 'idle'; i++) pad.update(0.1, open)
    glows.length = 0
    launchGlows(pad, 90, glows)
    expect(glows.length).toBe(0)
  })
})
