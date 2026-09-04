import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'

const NEW_ZEALAND_FACILITY_MENU_METADATA = {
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

const NEW_ZEALAND_SHARED_FACILITIES = splitFacilityDefinitions(
  FACILITY_DEFINITIONS,
  NEW_ZEALAND_FACILITY_MENU_METADATA,
)

export const NEW_ZEALAND_FACILITY_CATALOG = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '商店', icon: '🍦', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: NEW_ZEALAND_SHARED_FACILITIES.rules,
  sharedPresentations: NEW_ZEALAND_SHARED_FACILITIES.presentations,
  presentationOverrides: {
    'biplane-runway': {
      name: '高山观光双翼机',
      description: '从草地跑道滑跑起飞，沿雪线飞一圈，再顺着跑道落回牧场。',
      accentColor: '#8fae72',
    },
    'glacier-helicopter': {
      name: '冰川观光直升机',
      description: '垂直升空飞越南阿尔卑斯的雪线与冰川裂隙，再落回同一片草甸。',
      accentColor: '#cfe4f2',
    },
    carousel: {
      name: '羊毛卷旋转木马',
      description: '坐骑做成绵羊造型的奶油色旋转木马。',
      accentColor: '#e8d9c0',
    },
    'ice-cream-shop': {
      name: '湖畔奶品屋',
      description: '南岛牧场鲜奶做的冰淇淋小屋。',
      accentColor: '#7fb3d5',
    },
    toilet: {
      name: '牧场洗手间',
      description: '木栅栏与红色屋顶的农舍风公共设施。',
      accentColor: '#b5563f',
    },
    'ferris-wheel': {
      name: '牧场观景摩天轮',
      description: '在高处一眼看遍草甸、雪山与海峡。',
      accentColor: '#5c9e5a',
    },
    'roller-coaster': {
      name: '高山飞驰过山车',
      description: '以南阿尔卑斯山脊起伏为灵感的固定轨道过山车。',
      accentColor: '#4a7fa5',
    },
    'drop-tower': {
      name: '峰顶云霄塔',
      description: '仿雪峰造型的高空升降挑战设施。',
      accentColor: '#dfe7ee',
    },
    'water-ride': {
      name: '冰川漂流',
      description: '沿冰蓝色河道漂流的清凉设施。',
      accentColor: '#4fa3c4',
    },
    'observation-tower': {
      name: '风车观景塔',
      description: '塔顶架着牧场风车的观景台，可远眺库克山。',
      accentColor: '#c9b892',
    },
    'harbour-cafe': {
      name: '剪毛棚茶座',
      description: '由牧场剪毛棚改造的休闲茶座，供应热可可。',
      accentColor: '#8a6a45',
    },
    'hot-air-balloon': {
      name: '高山热气球',
      description: '缓缓升空后随风漂游，俯瞰南阿尔卑斯雪山与牧场，再缓缓降回停机坪。',
      accentColor: '#5c9e5a',
    },
    paragliding: {
      name: '高山滑翔伞',
      description: '从山崖发射台起飞，绕雪山与湖泊上空滑翔一圈后返回。',
      accentColor: '#4a7fa5',
    },
  },
})
