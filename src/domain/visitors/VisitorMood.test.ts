import { describe, expect, it } from 'vitest'
import { deriveVisitorMood, summarizeParkMood } from './VisitorMood'
import type { VisitorInstance } from './Visitor'

type MoodVisitor = Pick<VisitorInstance, 'state' | 'hunger' | 'energy' | 'happiness'>

function visitor(overrides: Partial<MoodVisitor> = {}): MoodVisitor {
  return { state: 'walking', hunger: 15, energy: 90, happiness: 75, ...overrides }
}

describe('deriveVisitorMood', () => {
  it('returns null when nothing is out of range', () => {
    expect(deriveVisitorMood(visitor(), null)).toBeNull()
  })

  it('prioritizes lost over every other signal', () => {
    expect(
      deriveVisitorMood(visitor({ state: 'wandering', hunger: 90, energy: 5 }), null),
    ).toBe('lost')
  })

  it('flags hungry, tired and delighted independently', () => {
    expect(deriveVisitorMood(visitor({ hunger: 70 }), null)).toBe('hungry')
    expect(deriveVisitorMood(visitor({ energy: 20 }), null)).toBe('tired')
    expect(deriveVisitorMood(visitor({ happiness: 90 }), null)).toBe('delighted')
  })

  it('ranks hungry above tired when both cross their enter threshold', () => {
    expect(deriveVisitorMood(visitor({ hunger: 70, energy: 20 }), null)).toBe('hungry')
  })

  it('applies hysteresis so a value hovering near the enter threshold does not flicker', () => {
    // Crosses in at 70, previous is null -> hungry.
    expect(deriveVisitorMood(visitor({ hunger: 70 }), null)).toBe('hungry')
    // Drops to 60: below ENTER (65) but still above EXIT (55) -> stays hungry
    // because the previous icon was 'hungry'.
    expect(deriveVisitorMood(visitor({ hunger: 60 }), 'hungry')).toBe('hungry')
    // Drops below EXIT -> clears.
    expect(deriveVisitorMood(visitor({ hunger: 50 }), 'hungry')).toBeNull()
    // Without the previous 'hungry' memory, the same 60 does not (re-)trigger.
    expect(deriveVisitorMood(visitor({ hunger: 60 }), null)).toBeNull()
  })
})

describe('summarizeParkMood', () => {
  it('returns null when there are no active visitors', () => {
    expect(summarizeParkMood([])).toBeNull()
  })

  it('stays quiet when only a small minority is affected', () => {
    const visitors = [visitor({ hunger: 90 }), visitor(), visitor(), visitor()]
    expect(summarizeParkMood(visitors)).toBeNull()
  })

  it('surfaces hungry once it clears the minimum share', () => {
    const visitors = [visitor({ hunger: 90 }), visitor({ hunger: 80 }), visitor()]
    expect(summarizeParkMood(visitors)).toMatchObject({ alert: 'hungry', count: 2 })
  })

  it('flags lost even with a single stranded visitor, ignoring the share threshold', () => {
    const visitors = [visitor({ state: 'wandering' }), visitor(), visitor(), visitor(), visitor()]
    expect(summarizeParkMood(visitors)).toMatchObject({ alert: 'lost', count: 1 })
  })

  it('ranks lost above hungry above tired', () => {
    const visitors = [
      visitor({ state: 'wandering' }),
      visitor({ hunger: 90 }),
      visitor({ energy: 10 }),
    ]
    expect(summarizeParkMood(visitors)?.alert).toBe('lost')
  })
})
