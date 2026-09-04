import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'

const EGYPT_FACILITY_MENU_METADATA = {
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

const EGYPT_SHARED_FACILITIES = splitFacilityDefinitions(
  FACILITY_DEFINITIONS,
  EGYPT_FACILITY_MENU_METADATA,
)

export const EGYPT_FACILITY_CATALOG = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '商店', icon: '🍦', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: EGYPT_SHARED_FACILITIES.rules,
  sharedPresentations: EGYPT_SHARED_FACILITIES.presentations,
  presentationOverrides: {
    'biplane-runway': {
      name: '沙漠观光双翼机',
      description: '在沙地跑道上滑跑起飞，绕金字塔群飞一圈，再回场降落。',
      accentColor: '#d9a441',
    },
    'glacier-helicopter': {
      name: '沙漠观光直升机',
      description: '贴着沙丘垂直升空，从空中看金字塔群的三角轮廓，再落回原地。',
      accentColor: '#e0b661',
    },
    carousel: {
      name: '沙丘骆驼旋转木马',
      description: '坐骑做成骆驼造型的沙金色旋转木马。',
      accentColor: '#d9a840',
    },
    'ice-cream-shop': {
      name: '绿洲雪糕亭',
      description: '棕榈树荫下的清凉雪糕小摊。',
      accentColor: '#e0a63c',
    },
    toilet: {
      name: '驿站洗手间',
      description: '沙岩色装饰的公共设施，带遮阳顶棚。',
      accentColor: '#c9915a',
    },
    'ferris-wheel': {
      name: '金字塔观景摩天轮',
      description: '在高处远眺金字塔群与尼罗河的观景摩天轮。',
      accentColor: '#d4a13a',
    },
    'roller-coaster': {
      name: '沙丘飞驰过山车',
      description: '以沙丘起伏为灵感的固定轨道过山车。',
      accentColor: '#b9762f',
    },
    'drop-tower': {
      name: '方尖碑云霄塔',
      description: '仿方尖碑造型的高空升降挑战设施。',
      accentColor: '#c9915a',
    },
    'water-ride': {
      name: '尼罗河激流',
      description: '沿尼罗河水纹主题河道漂流的清凉设施。',
      accentColor: '#3d8c9c',
    },
    'observation-tower': {
      name: '沙漠观景塔',
      description: '登高俯瞰金字塔群与绿洲全景。',
      accentColor: '#d9a840',
    },
    'harbour-cafe': {
      name: '绿洲茶座',
      description: '棕榈树下的休闲茶座，提供椰枣甜点。',
      accentColor: '#9c6a3f',
    },
    'oasis-rest-stop': {
      name: '仙人掌绿洲驿站',
      description: '仙人掌丛与遮阳篷围出的纳凉点，供游客躲避烈日多停留一会儿。',
      accentColor: '#5c8a4a',
    },
    'hot-air-balloon': {
      name: '沙漠热气球观光',
      description: '缓缓升空后随风漂游，俯瞰金字塔群与沙丘，再缓缓降回停机坪。',
      accentColor: '#d9a840',
    },
    paragliding: {
      name: '沙丘滑翔伞',
      description: '从沙丘发射台起飞，绕金字塔群上空滑翔一圈后返回。',
      accentColor: '#c9915a',
    },
  },
})
