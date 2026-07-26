import { describe, expect, it } from 'vitest'

import { SYDNEY_DECORATIONS } from '../../../themes/sydney/sydneyDecorations'
import { SYDNEY_BUSH_DECORATION_MODELS } from './sydneyBushModels'

describe('Sydney bush decoration models', () => {
  it('registers a builder for every australian-bush decoration modelKey', () => {
    const bushModelKeys = Object.values(SYDNEY_DECORATIONS)
      .filter((decoration) => decoration.zonePackId === 'australian-bush')
      .map(({ modelKey }) => modelKey)
    expect(bushModelKeys).toHaveLength(5)
    for (const key of bushModelKeys) {
      expect(SYDNEY_BUSH_DECORATION_MODELS[key], key).toBeDefined()
    }
  })

  it('every model builds a non-empty group and disposes cleanly, twice in a row without throwing', () => {
    for (const build of Object.values(SYDNEY_BUSH_DECORATION_MODELS)) {
      const model = build()
      expect(model.group.children.length).toBeGreaterThan(0)
      model.dispose()
      model.dispose() // idempotent
    }
  })

  it('renders a recognizable koala figure hugging the tree trunk', () => {
    const model = SYDNEY_BUSH_DECORATION_MODELS['sydney-koala-tree-hug']!()
    expect(model.group.getObjectByName('Koala')).toBeDefined()
    model.dispose()
  })
})
