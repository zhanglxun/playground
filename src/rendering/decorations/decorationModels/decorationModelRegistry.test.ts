import { describe, expect, it } from 'vitest'

import { EGYPT_DECORATION_MODEL_KEYS } from '../../../themes/egypt/egyptDecorations'
import { GUANGZHOU_DECORATION_MODEL_KEYS } from '../../../themes/guangzhou/guangzhouDecorations'
import { SYDNEY_DECORATION_MODEL_KEYS } from '../../../themes/sydney/sydneyDecorations'
import { DECORATION_MODEL_REGISTRY } from './decorationModelRegistry'

describe('DECORATION_MODEL_REGISTRY completeness', () => {
  it('has a builder registered for every Sydney decoration modelKey declared in theme data', () => {
    for (const key of SYDNEY_DECORATION_MODEL_KEYS) {
      expect(DECORATION_MODEL_REGISTRY[key], key).toBeDefined()
    }
  })

  it('has a builder registered for every Guangzhou decoration modelKey declared in theme data', () => {
    for (const key of GUANGZHOU_DECORATION_MODEL_KEYS) {
      expect(DECORATION_MODEL_REGISTRY[key], key).toBeDefined()
    }
  })

  it('has a builder registered for every Egypt decoration modelKey declared in theme data (both zones)', () => {
    for (const key of EGYPT_DECORATION_MODEL_KEYS) {
      expect(DECORATION_MODEL_REGISTRY[key], key).toBeDefined()
    }
  })
})
