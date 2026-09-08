import { describe, expect, it } from 'vitest'

import { ATOLL_LAGOON_DECORATION_MODEL_KEYS } from '../../../themes/atollLagoon/atollLagoonDecorations'
import { EGYPT_DECORATION_MODEL_KEYS } from '../../../themes/egypt/egyptDecorations'
import { GUANGZHOU_DECORATION_MODEL_KEYS } from '../../../themes/guangzhou/guangzhouDecorations'
import { GLACIER_AURORA_DECORATION_MODEL_KEYS } from '../../../themes/glacierAurora/glacierAuroraDecorations'
import { NEW_ZEALAND_DECORATION_MODEL_KEYS } from '../../../themes/newZealand/newZealandDecorations'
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

  it('has a builder registered for every New Zealand decoration modelKey declared in theme data (both zones)', () => {
    for (const key of NEW_ZEALAND_DECORATION_MODEL_KEYS) {
      expect(DECORATION_MODEL_REGISTRY[key], key).toBeDefined()
    }
  })

  it('has a builder registered for every Atoll Lagoon decoration modelKey declared in theme data (both zones)', () => {
    for (const key of ATOLL_LAGOON_DECORATION_MODEL_KEYS) {
      expect(DECORATION_MODEL_REGISTRY[key], key).toBeDefined()
    }
  })

  it('has a builder registered for every Glacier Aurora decoration modelKey declared in theme data', () => {
    for (const key of GLACIER_AURORA_DECORATION_MODEL_KEYS) {
      expect(DECORATION_MODEL_REGISTRY[key], key).toBeDefined()
    }
  })
})
