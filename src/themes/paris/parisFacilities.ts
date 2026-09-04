import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'

const menuMetadata = {
  carousel: { icon: '🎠', menuOrder: 10, followable: true },
  bench: { icon: '🪑', menuOrder: 20 },
  'ice-cream-shop': { icon: '🍨', menuOrder: 30 },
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

const sharedFacilities = splitFacilityDefinitions(FACILITY_DEFINITIONS, menuMetadata)

export const PARIS_FACILITIES = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '法式餐饮', icon: '🥐', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: sharedFacilities.rules,
  sharedPresentations: sharedFacilities.presentations,
  presentationOverrides: {
    'biplane-runway': {
      name: '塞纳观光双翼机',
      description: '从林荫跑道起飞，掠过屋顶与铁塔尖飞一圈，再顺着跑道降落。',
      accentColor: '#b07d9e',
    },
    'glacier-helicopter': {
      name: '塞纳观光直升机',
      description: '越过屋顶与铁塔尖飞一圈，从空中看一遍这座城，再垂直降落。',
      accentColor: '#b8a3d4',
    },
    carousel: {
      name: '巴黎艺术旋转木马',
      description: '以金色雕花和艺术画框装饰的塞纳河畔旋转木马。',
      accentColor: '#c49a55',
    },
    'ice-cream-shop': {
      name: '塞纳河冰淇淋亭',
      description: '提供法式水果冰淇淋的河畔小亭。',
      accentColor: '#cf7890',
    },
    'ferris-wheel': {
      name: '杜乐丽观景摩天轮',
      description: '在高处俯瞰卢浮宫、玻璃金字塔与塞纳河。',
      accentColor: '#6d91aa',
    },
    'harbour-cafe': {
      name: '左岸咖啡亭',
      description: '提供可颂和热饮的巴黎街角咖啡亭。',
      accentColor: '#8e6245',
    },
    'hot-air-balloon': {
      name: '花园热气球',
      description: '缓缓升空后随风漂游，俯瞰埃菲尔铁塔与塞纳河，再缓缓降回停机坪。',
      accentColor: '#c49a55',
    },
    paragliding: {
      name: '塞纳河滑翔伞',
      description: '从发射台起飞，绕塞纳河上空滑翔一圈后返回。',
      accentColor: '#6d91aa',
    },
  },
})
