import { describe, expect, it } from 'vitest'

import { SYDNEY_THEME } from './sydney/sydneyTheme'
import { createInitialParkSnapshot } from './createInitialParkSnapshot'
import { isInitialFacilityActionAllowed } from './initialFacilityPolicy'
import type { ThemePack } from './types'

describe('createInitialParkSnapshot', () => {
  it('creates a deterministic, independently cloned layout for one theme version', () => {
    const first = createInitialParkSnapshot(SYDNEY_THEME)
    const second = createInitialParkSnapshot(SYDNEY_THEME)

    expect(second).toEqual(first)
    expect(second).not.toBe(first)
    expect(second.roads).not.toBe(first.roads)
    expect(second).toMatchObject({ themeId: 'sydney', themeVersion: 1, layoutVersion: 2 })
  })

  it('creates normal facility instances from explicit stable initial ids', () => {
    const theme: ThemePack = {
      ...SYDNEY_THEME,
      id: 'initial-facility-test',
      initialState: {
        ...SYDNEY_THEME.initialState,
        facilities: [
          {
            id: 'starter-carousel',
            definitionId: 'carousel',
            gridPosition: { x: 20, y: 20 },
            rotation: 90,
            movable: false,
            demolishable: false,
          },
        ],
      },
    }

    expect(createInitialParkSnapshot(theme).facilities[0]).toMatchObject({
      id: 'starter-carousel',
      definitionId: 'carousel',
      rotation: 90,
      status: 'closed',
    })
  })
})

describe('initial facility policy', () => {
  const theme: ThemePack = {
    ...SYDNEY_THEME,
    id: 'initial-policy-test',
    initialState: {
      ...SYDNEY_THEME.initialState,
      facilities: [
        {
          id: 'protected-starter',
          definitionId: 'bench',
          gridPosition: { x: 20, y: 20 },
          rotation: 0,
          movable: false,
          demolishable: false,
        },
      ],
    },
  }

  it('protects configured starter facilities without restricting player-built facilities', () => {
    expect(isInitialFacilityActionAllowed(theme, 'protected-starter', 'move')).toBe(false)
    expect(isInitialFacilityActionAllowed(theme, 'protected-starter', 'demolish')).toBe(false)
    expect(isInitialFacilityActionAllowed(theme, 'facility-99', 'move')).toBe(true)
    expect(isInitialFacilityActionAllowed(theme, 'facility-99', 'demolish')).toBe(true)
  })
})
