import { describe, expect, it } from 'vitest'
import { COVE_CRUISE_ROUTE } from './coveCruise'
import { createCoveNavigation, isCoveNavigable } from './coveNavigation'

describe('dual-island autonomous cruise', () => {
  it('keeps the entire figure eight navigable and crosses the channel twice', () => {
    for (const p of COVE_CRUISE_ROUTE) expect(isCoveNavigable(p.x, p.z)).toBe(true)
    expect(COVE_CRUISE_ROUTE[60]!.x).toBeCloseTo(-17)
    expect(COVE_CRUISE_ROUTE[180]!.z).toBeCloseTo(-12.5)
  })
  it('cruises around both islands and resumes smoothly after manual control', () => {
    const nav = createCoveNavigation()
    nav.active = true
    const xs: number[] = []
    for (let i = 0; i < 60 * 260; i++) {
      nav.update(1 / 60)
      expect(isCoveNavigable(nav.pose.x, nav.pose.z)).toBe(true)
      xs.push(nav.pose.x)
    }
    expect(Math.min(...xs)).toBeLessThan(-45)
    expect(Math.max(...xs)).toBeGreaterThan(10)
    nav.setInput({ stop: true })
    for (let i = 0; i < 60; i++) nav.update(1 / 60)
    expect(nav.mode).toBe('manual')
    expect(nav.pose.speed).toBe(0)
    nav.clearInput()
    for (let i = 0; i < 60 * 18; i++) {
      const before = { ...nav.pose }
      nav.update(1 / 60)
      expect(Math.hypot(nav.pose.x - before.x, nav.pose.z - before.z)).toBeLessThan(0.06)
    }
    expect(nav.mode).toBe('cruise')
    expect(nav.pose.speed).toBeGreaterThan(0)
  })
})
