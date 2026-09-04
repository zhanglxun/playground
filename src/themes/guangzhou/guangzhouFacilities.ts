import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'

const GUANGZHOU_FACILITY_MENU_METADATA = {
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

const GUANGZHOU_SHARED_FACILITIES = splitFacilityDefinitions(
  FACILITY_DEFINITIONS,
  GUANGZHOU_FACILITY_MENU_METADATA,
)

export const GUANGZHOU_FACILITY_CATALOG = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '商店', icon: '🍦', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: GUANGZHOU_SHARED_FACILITIES.rules,
  sharedPresentations: GUANGZHOU_SHARED_FACILITIES.presentations,
  presentationOverrides: {
    'biplane-runway': {
      name: '珠江观光双翼机',
      description: '沿江边跑道滑跑起飞，绕城飞一圈看遍水岸风光，再回场降落。',
      accentColor: '#c9873f',
    },
    'glacier-helicopter': {
      name: '珠江观光直升机',
      description: '从江畔垂直升空，绕塔飞一圈俯瞰满城灯火，再落回停机坪。',
      accentColor: '#d9873f',
    },
    carousel: {
      name: '岭南花车旋转木马',
      description: '以木棉红和岭南花窗为灵感的亲子旋转设施。',
      accentColor: '#d94f3d',
    },
    'ice-cream-shop': {
      name: '珠江雪糕亭',
      description: '提供广式水果风味的清凉雪糕。',
      accentColor: '#f0b94f',
    },
    toilet: {
      name: '木棉花洗手间',
      description: '使用岭南红砖与木棉花标识的公共设施。',
      accentColor: '#c94c3c',
    },
    'ferris-wheel': {
      name: '珠江观景摩天轮',
      description: '在高处看见珠江两岸与城市天际线。',
      accentColor: '#38a8c8',
    },
    'roller-coaster': {
      name: '羊城飞驰过山车',
      description: '以珠江浪涌为灵感的固定轨道过山车。',
      accentColor: '#287fa2',
    },
    'drop-tower': {
      name: '花城云霄塔',
      description: '沿木棉红塔身升降，俯瞰珠江两岸的高空挑战。',
      accentColor: '#d94f3d',
    },
    'water-ride': {
      name: '珠江激流',
      description: '沿珠江水纹主题河道俯冲漂流的清凉设施。',
      accentColor: '#2f9fc4',
    },
    'observation-tower': {
      name: '云端观景台',
      description: '遥望广州塔与珠江新城的城市观景。',
      accentColor: '#e76555',
    },
    'harbour-cafe': {
      name: '珠江茶点亭',
      description: '提供岭南茶点与沿江休息体验。',
      accentColor: '#9c6a3f',
    },
    'hot-air-balloon': {
      name: '珠江热气球',
      description: '缓缓升空后随风漂游，俯瞰广州塔与珠江两岸，再缓缓降回停机坪。',
      accentColor: '#e76555',
    },
    paragliding: {
      name: '云端滑翔伞',
      description: '从发射台起飞，绕珠江新城上空滑翔一圈后返回。',
      accentColor: '#38a8c8',
    },
  },
})
