import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../data/facilities'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from './createThemeFacilityCatalog'

const SHARED = splitFacilityDefinitions(FACILITY_DEFINITIONS, {
  carousel: { icon: '🎠', menuOrder: 10 },
  bench: { icon: '🪑', menuOrder: 20 },
  'ice-cream-shop': { icon: '🍦', menuOrder: 30 },
  toilet: { icon: '🚻', menuOrder: 40 },
  'trash-bin': { icon: '🗑️', menuOrder: 50 },
  'oasis-rest-stop': { icon: '🌵', menuOrder: 55 },
  'clock-tower': { icon: '🕰️', menuOrder: 58 },
  'cottage-cluster': { icon: '🏘️', menuOrder: 59 },
  'ferris-wheel': { icon: '🎡', menuOrder: 60 },
  'roller-coaster': { icon: '🎢', menuOrder: 70 },
  'drop-tower': { icon: '⬆️', menuOrder: 80 },
  'water-ride': { icon: '🌊', menuOrder: 90 },
  paragliding: { icon: '🪂', menuOrder: 95 },
  'observation-tower': { icon: '🗼', menuOrder: 100 },
  'hot-air-balloon': { icon: '🎈', menuOrder: 105 },
  'glacier-helicopter': { icon: '🚁', menuOrder: 107 },
  'biplane-runway': { icon: '✈️', menuOrder: 108 },
  'harbour-cafe': { icon: '☕', menuOrder: 110 },
})

describe('createThemeFacilityCatalog', () => {
  it('在保留共享经营规则时允许主题覆盖名称、模型和排序', () => {
    const catalog = createThemeFacilityCatalog({
      categories: [{ id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' }],
      sharedRules: SHARED.rules,
      sharedPresentations: SHARED.presentations,
      presentationOverrides: {
        carousel: {
          name: '岭南花车',
          description: '广州主题的亲子花车。',
          modelKey: 'lingnan-carousel',
          icon: '🎺',
          menuOrder: 5,
          accentColor: '#e63946',
        },
      },
    })

    expect(catalog.definitions.carousel).toMatchObject({
      name: '岭南花车',
      modelKey: 'lingnan-carousel',
      buildCost: FACILITY_DEFINITIONS.carousel.buildCost,
      capacity: FACILITY_DEFINITIONS.carousel.capacity,
    })
    expect(catalog.presentations.carousel?.accentColor).toBe('#e63946')
    expect(catalog.menuItems[0]).toEqual({ definitionId: 'carousel', icon: '🎺', order: 5 })
  })

  it('可在共享目录之外注册主题专属设施', () => {
    const { id: _id, ...gondolaRules } = FACILITY_DEFINITIONS['ferris-wheel']
    void _id
    const catalog = createThemeFacilityCatalog({
      categories: [{ id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' }],
      sharedRules: SHARED.rules,
      sharedPresentations: SHARED.presentations,
      themeSpecificRules: { 'canton-tower-gondola': gondolaRules },
      themeSpecificPresentations: {
        'canton-tower-gondola': {
          name: '广州塔观光舱',
          description: '环绕城市地标的高空观光体验。',
          modelKey: 'canton-tower-gondola',
          icon: '🌆',
          menuOrder: 15,
          followable: true,
        },
      },
    })

    expect(catalog.themeSpecificFacilityIds).toEqual(['canton-tower-gondola'])
    expect(catalog.definitions['canton-tower-gondola']).toMatchObject({
      id: 'canton-tower-gondola',
      type: 'ferris-wheel',
      name: '广州塔观光舱',
    })
  })
})
