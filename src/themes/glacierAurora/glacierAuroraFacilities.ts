import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'

const GLACIER_AURORA_FACILITY_MENU_METADATA = {
  carousel: { icon: '🎠', menuOrder: 10, followable: true },
  bench: { icon: '🪑', menuOrder: 20 },
  'ice-cream-shop': { icon: '🍦', menuOrder: 30 },
  toilet: { icon: '🚻', menuOrder: 40 },
  'trash-bin': { icon: '🗑️', menuOrder: 50 },
  'glacier-helicopter': { icon: '🚁', menuOrder: 58, followable: true },
} as const

const GLACIER_AURORA_SHARED_FACILITIES = splitFacilityDefinitions(
  {
    carousel: FACILITY_DEFINITIONS.carousel,
    bench: FACILITY_DEFINITIONS.bench,
    'ice-cream-shop': FACILITY_DEFINITIONS['ice-cream-shop'],
    toilet: FACILITY_DEFINITIONS.toilet,
    'trash-bin': FACILITY_DEFINITIONS['trash-bin'],
    'glacier-helicopter': FACILITY_DEFINITIONS['glacier-helicopter'],
  },
  GLACIER_AURORA_FACILITY_MENU_METADATA,
)

export const GLACIER_AURORA_FACILITY_CATALOG = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '商店', icon: '🍦', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: GLACIER_AURORA_SHARED_FACILITIES.rules,
  sharedPresentations: GLACIER_AURORA_SHARED_FACILITIES.presentations,
  presentationOverrides: {
    carousel: {
      name: '极地科考旋转木马',
      description: '蓝冰环绕的圆顶木马，给游客一个轻松的第一站体验。',
      accentColor: '#9dc5eb',
    },
    'ice-cream-shop': {
      name: '冰域冰淇淋站',
      description: '高热量雪地口味，为游客补充体力。',
      accentColor: '#5ea7ff',
    },
    'glacier-helicopter': {
      name: '北极直升机',
      description: '从营地起飞绕场一圈，让游客快速浏览整片冰海。',
      accentColor: '#6eb4ef',
    },
  },
})
