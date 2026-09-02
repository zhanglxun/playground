import { describe, expect, it } from 'vitest'

import { validateThemePack } from '../validateThemePack'
import { ATOLL_LAGOON_THEME } from './atollLagoonTheme'

describe('ATOLL_LAGOON_THEME', () => {
  it('passes validateThemePack even though it is a draft theme', () => {
    expect(() => validateThemePack(ATOLL_LAGOON_THEME)).not.toThrow()
  })
})
