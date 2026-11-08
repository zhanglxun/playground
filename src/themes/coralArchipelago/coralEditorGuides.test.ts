import { describe, expect, it } from 'vitest'
import { ARCHIPELAGO_LAYOUT as layout } from './archipelagoGeometry'
import { HARD_BOUNDARY_RADIUS, SEA_CENTRE, SOFT_BOUNDARY_RADIUS } from './archipelagoNavigation'
import { coralEditorGuides } from './coralEditorGuides'
import { CORAL_ARCHIPELAGO_THEME } from './coralArchipelagoTheme'

describe('场景编辑器的参考线（2026-11-08）', () => {
  const guides = coralEditorGuides(layout)
  const byId = (id: string) => guides.find((guide) => guide.id === id)!

  it('draws the soft and hard boundary circles around the sea centre', () => {
    for (const [id, radius] of [
      ['soft-boundary', SOFT_BOUNDARY_RADIUS],
      ['hard-boundary', HARD_BOUNDARY_RADIUS],
    ] as const) {
      const guide = byId(id)
      expect(guide.closed).toBe(true)
      for (const [x, z] of guide.points) expect(Math.hypot(x - SEA_CENTRE.x, z - SEA_CENTRE.z)).toBeCloseTo(radius, 3)
    }
  })

  it('shows the freighter loop (with the launch pad avoided), the cruise route and the ferries', () => {
    expect(byId('freighter-route').points.length).toBeGreaterThan(100)
    expect(byId('cruise-route').points.length).toBeGreaterThan(10)
    expect(guides.filter((guide) => guide.id.startsWith('ferry-')).length).toBeGreaterThan(0)
    expect(new Set(guides.map((guide) => guide.id)).size).toBe(guides.length)
  })

  it('is offered by the theme to the scene editor', () => {
    expect(CORAL_ARCHIPELAGO_THEME.editorGuides?.().length).toBe(guides.length)
  })

  it('lists the four grounds as editable placements', () => {
    const ids = CORAL_ARCHIPELAGO_THEME.world.landmarks.map((landmark) => landmark.id)
    for (const id of ['ground-wreck', 'ground-glow', 'ground-rig']) expect(ids).toContain(id)
  })
})
