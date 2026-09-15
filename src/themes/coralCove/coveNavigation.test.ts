import { describe, expect, it } from 'vitest'
import { createCoveNavigation } from './coveNavigation'

function step(nav: ReturnType<typeof createCoveNavigation>, seconds = 3) {
  for (let i = 0; i < seconds * 60; i++) nav.update(1 / 60)
}
describe('Coral Cove scenic navigation', () => {
  it('does not drive unless explicitly activated and resets each visit', () => {
    const nav = createCoveNavigation({ isNavigable: () => true })
    nav.setInput({ forward: true })
    step(nav)
    expect(nav.pose.x).toBe(9.5)
    nav.active = true
    step(nav)
    expect(nav.pose.x).toBeGreaterThan(9.5)
    nav.reset()
    expect(nav.pose).toEqual({ x: 9.5, z: 14, heading: Math.PI / 2, speed: 0 })
  })
  it('mouse holds sail, release decelerates, keyboard overrides mouse', () => {
    const nav = createCoveNavigation({ isNavigable: () => true })
    nav.active = true
    nav.setInput({ mouseHeld: true, target: { x: 40, z: 14 } })
    step(nav)
    expect(nav.pose.speed).toBeGreaterThan(2)
    nav.clearInput()
    step(nav)
    expect(nav.pose.speed).toBe(0)
    nav.setInput({ reverse: true, mouseHeld: true, target: { x: 40, z: 14 } })
    step(nav)
    expect(nav.pose.speed).toBeLessThan(0)
    nav.setInput({ stop: true })
    step(nav, 1)
    expect(nav.pose.speed).toBe(0)
  })
  it('sweeps substeps against obstacles even when the target is water beyond land', () => {
    const nav = createCoveNavigation({
      initial: { x: 0, z: 0 },
      isNavigable: (x) => x < 2 || x > 3,
    })
    nav.active = true
    nav.setInput({ mouseHeld: true, target: { x: 20, z: 0 } })
    step(nav, 10)
    expect(nav.pose.x).toBeLessThan(2)
    expect(nav.pose.speed).toBe(0)
  })
  it('caps background delta and ignores invalid time', () => {
    const nav = createCoveNavigation({ isNavigable: () => true })
    nav.active = true
    nav.setInput({ forward: true })
    nav.update(600)
    nav.update(NaN)
    expect(nav.pose.x - 9.5).toBeLessThan(0.1)
    expect(Number.isFinite(nav.pose.x)).toBe(true)
  })
})
