import { describe, expect, it } from 'vitest'

import { GUANGZHOU_DECORATIONS } from '../../../themes/guangzhou/guangzhouDecorations'
import { GUANGZHOU_WATER_TOWN_DECORATION_MODELS } from './guangzhouWaterTownModels'

describe('Guangzhou water-town decoration models', () => {
  it('registers a builder for every lingnan-water-town decoration modelKey', () => {
    const waterTownModelKeys = Object.values(GUANGZHOU_DECORATIONS)
      .filter((decoration) => decoration.zonePackId === 'lingnan-water-town')
      .map(({ modelKey }) => modelKey)
    expect(waterTownModelKeys).toHaveLength(6)
    for (const key of waterTownModelKeys) {
      expect(GUANGZHOU_WATER_TOWN_DECORATION_MODELS[key], key).toBeDefined()
    }
  })

  it('every model builds a non-empty group and disposes cleanly, twice in a row without throwing', () => {
    for (const build of Object.values(GUANGZHOU_WATER_TOWN_DECORATION_MODELS)) {
      const model = build()
      expect(model.group.children.length).toBeGreaterThan(0)
      model.dispose()
      model.dispose() // idempotent
    }
  })

  it('the koi pond ripples and the koi swim over time (animated)', () => {
    const model = GUANGZHOU_WATER_TOWN_DECORATION_MODELS['guangzhou-koi-pond']!()
    const koi = model.group.children.find((child) => child.type === 'Group')!
    const before = koi.position.clone()
    model.update?.(1, 0.5)
    expect(koi.position.equals(before)).toBe(false)
    model.dispose()
  })

  it('the dragon boat display stand is static (no update hook) and named distinctly from the background boats', () => {
    const model = GUANGZHOU_WATER_TOWN_DECORATION_MODELS['guangzhou-dragon-boat-display-stand']!()
    expect(model.update).toBeUndefined()
    expect(model.group.name).toBe('Guangzhou Dragon Boat Display Stand')
    model.dispose()
  })
})
