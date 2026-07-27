import { describe, expect, it } from 'vitest'

import { EGYPT_DECORATIONS } from '../../../themes/egypt/egyptDecorations'
import { EGYPT_MARKET_OASIS_DECORATION_MODELS } from './egyptMarketOasisModels'

describe('Egypt market-oasis decoration models', () => {
  it('registers a builder for every market-oasis decoration modelKey', () => {
    const marketModelKeys = Object.values(EGYPT_DECORATIONS)
      .filter((decoration) => decoration.zonePackId === 'market-oasis')
      .map(({ modelKey }) => modelKey)
    expect(marketModelKeys).toHaveLength(5)
    for (const key of marketModelKeys) {
      expect(EGYPT_MARKET_OASIS_DECORATION_MODELS[key], key).toBeDefined()
    }
  })

  it('every model builds a non-empty group and disposes cleanly, twice in a row without throwing', () => {
    for (const build of Object.values(EGYPT_MARKET_OASIS_DECORATION_MODELS)) {
      const model = build()
      expect(model.group.children.length).toBeGreaterThan(0)
      model.dispose()
      model.dispose() // idempotent
    }
  })

  it('the well ripples over time (animated water)', () => {
    const model = EGYPT_MARKET_OASIS_DECORATION_MODELS['egypt-well']!()
    const water = model.group.children[1]!
    const before = water.scale.x
    model.update?.(1, 0.5)
    expect(water.scale.x).not.toBe(before)
    model.dispose()
  })
})
