import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'

const SYDNEY_FACILITY_MENU_METADATA = {
  carousel: { icon: '🎠', menuOrder: 10, followable: true },
  bench: { icon: '🪑', menuOrder: 20 },
  'ice-cream-shop': { icon: '🍦', menuOrder: 30 },
  toilet: { icon: '🚻', menuOrder: 40 },
  'trash-bin': { icon: '🗑️', menuOrder: 50 },
  'oasis-rest-stop': { icon: '🌵', menuOrder: 55 },
  'clock-tower': { icon: '🕰️', menuOrder: 58 },
  'cottage-cluster': { icon: '🏘️', menuOrder: 59 },
  'ferris-wheel': { icon: '🎡', menuOrder: 60, followable: true },
  'roller-coaster': { icon: '🎢', menuOrder: 70, followable: true },
  'drop-tower': { icon: '⬆️', menuOrder: 80, followable: true },
  'water-ride': { icon: '🌊', menuOrder: 90, followable: true },
  paragliding: { icon: '🪂', menuOrder: 95, followable: true },
  'observation-tower': { icon: '🗼', menuOrder: 100, followable: true },
  'hot-air-balloon': { icon: '🎈', menuOrder: 105, followable: true },
  'glacier-helicopter': { icon: '🚁', menuOrder: 107, followable: true },
  'biplane-runway': { icon: '✈️', menuOrder: 108, followable: true },
  'harbour-cafe': { icon: '☕', menuOrder: 110 },
} as const

const SYDNEY_SHARED_FACILITIES = splitFacilityDefinitions(
  FACILITY_DEFINITIONS,
  SYDNEY_FACILITY_MENU_METADATA,
)

export const SYDNEY_FACILITY_CATALOG = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '商店', icon: '🍦', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: SYDNEY_SHARED_FACILITIES.rules,
  sharedPresentations: SYDNEY_SHARED_FACILITIES.presentations,
  presentationOverrides: {
    'biplane-runway': {
      name: '海港观光双翼机',
      description: '从草地跑道滑跑起飞，绕海港飞一圈，再顺着跑道落回原地。',
      accentColor: '#d98555',
    },
    'glacier-helicopter': {
      name: '海港观光直升机',
      description: '从停机坪垂直升空，沿海岸线掠过海湾与沙滩，再稳稳落回原地。',
      accentColor: '#4da3c9',
    },
    'hot-air-balloon': {
      name: '海港热气球',
      description: '缓缓升空后随风漂游，俯瞰海港大桥与歌剧院，再缓缓降回停机坪。',
      accentColor: '#e8843c',
    },
    paragliding: {
      name: '海港滑翔伞',
      description: '从悬崖发射台起飞，绕海港上空滑翔一圈后返回。',
      accentColor: '#4c8bf5',
    },
  },
})
