import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'

const RED_ROCK_FACILITY_MENU_METADATA = {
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

const RED_ROCK_SHARED_FACILITIES = splitFacilityDefinitions(
  FACILITY_DEFINITIONS,
  RED_ROCK_FACILITY_MENU_METADATA,
)

export const RED_ROCK_CANYON_FACILITY_CATALOG = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '商店', icon: '🍦', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: RED_ROCK_SHARED_FACILITIES.rules,
  sharedPresentations: RED_ROCK_SHARED_FACILITIES.presentations,
  // 只改文案与配色，不碰经济参数——共享设施的规则来自 FACILITY_DEFINITIONS。
  presentationOverrides: {
    'harbour-cafe': {
      name: '峡谷驿站咖啡',
      description: '开在崖边观景台上的小驿站，冰镇柠檬水配一整片红土平原。',
      accentColor: '#b0563a',
    },
    'oasis-rest-stop': {
      name: '仙人掌歇脚点',
      description: '几株巨柱仙人掌撑起的遮阳棚，走热了的游客在这儿缓一缓。',
      accentColor: '#6d7c4a',
    },
    'hot-air-balloon': {
      name: '红岩热气球',
      description: '清晨无风时升空，从孤峰齐平的高度俯瞰整片红土平原与峡谷。',
      accentColor: '#e8843c',
    },
    'glacier-helicopter': {
      name: '峡谷观光直升机',
      description: '贴着崖顶起飞，沿河道钻进峡谷再拉升越过孤峰。',
      accentColor: '#c76a3c',
    },
    paragliding: {
      name: '崖顶滑翔伞',
      description: '从台地边缘一步跨出，借着峡谷上升气流绕孤峰滑翔一圈。',
      accentColor: '#4c8bf5',
    },
    'observation-tower': {
      name: '峡谷瞭望塔',
      description: '木结构瞭望塔，登顶能一眼看完三座孤峰和脚下的河。',
      accentColor: '#8b7355',
    },
  },
})
