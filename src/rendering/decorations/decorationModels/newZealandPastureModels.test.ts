import { describe, expect, it } from 'vitest'

import { NEW_ZEALAND_PASTURE_DECORATION_MODELS } from './newZealandPastureModels'

describe('New Zealand pasture decoration scale', () => {
  it('keeps all six pasture models visibly larger than their original unit scale', () => {
    for (const builder of Object.values(NEW_ZEALAND_PASTURE_DECORATION_MODELS)) {
      const model = builder()
      expect(model.group.scale.x).toBeGreaterThan(1)
      expect(model.group.scale.y).toBe(model.group.scale.x)
      expect(model.group.scale.z).toBe(model.group.scale.x)
      model.dispose()
    }
  })
})
