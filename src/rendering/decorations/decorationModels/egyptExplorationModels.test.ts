import { describe, expect, it } from 'vitest'

import { EGYPT_DECORATIONS } from '../../../themes/egypt/egyptDecorations'
import { EGYPT_EXPLORATION_DECORATION_MODELS } from './egyptExplorationModels'

describe('Egypt exploration decoration models', () => {
  it('registers a builder for every pyramid-exploration decoration modelKey', () => {
    const explorationModelKeys = Object.values(EGYPT_DECORATIONS)
      .filter((decoration) => decoration.zonePackId === 'pyramid-exploration')
      .map(({ modelKey }) => modelKey)
    expect(explorationModelKeys).toHaveLength(5)
    for (const key of explorationModelKeys) {
      expect(EGYPT_EXPLORATION_DECORATION_MODELS[key], key).toBeDefined()
    }
  })

  it('every model builds a non-empty group and disposes cleanly, twice in a row without throwing', () => {
    for (const build of Object.values(EGYPT_EXPLORATION_DECORATION_MODELS)) {
      const model = build()
      expect(model.group.children.length).toBeGreaterThan(0)
      model.dispose()
      model.dispose() // idempotent
    }
  })
})
