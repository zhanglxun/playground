import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'

const GLACIER_AURORA_FACILITY_MENU_METADATA = {
  carousel: { icon: '🎠', menuOrder: 10, followable: true },
  bench: { icon: '🪑', menuOrder: 20 },
  'ice-cream-shop': { icon: '🍦', menuOrder: 30 },
  toilet: { icon: '🚻', menuOrder: 40 },
  'trash-bin': { icon: '🗑️', menuOrder: 50 },
  'oasis-rest-stop': { icon: '🌴', menuOrder: 55 },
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
  'harbour-cafe': { icon: '🍹', menuOrder: 110 },
} as const

const GLACIER_AURORA_SHARED_FACILITIES = splitFacilityDefinitions(
  FACILITY_DEFINITIONS,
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
      name: '极地旋转木马',
      description: '蓝冰环绕的圆顶木马，给游客一个轻松的第一站体验。',
      accentColor: '#9dc5eb',
    },
    bench: {
      name: '极地休息椅',
      description: '面向游客的极地休闲坐凳，适合短暂停留和御风观景。',
      accentColor: '#90b6bd',
    },
    'ice-cream-shop': {
      name: '极地冰淇淋站',
      description: '高热量雪地口味，为游客补充体力。',
      accentColor: '#9dc5eb',
    },
    toilet: {
      name: '极地洗手间',
      description: '透明防风围护的公共洗手间，兼顾通风与保暖。',
      accentColor: '#7fb7c2',
    },
    'trash-bin': {
      name: '极地垃圾桶',
      description: '冷色金属桶，保持游客停留区保持整洁。',
      accentColor: '#9fb5ae',
    },
    'oasis-rest-stop': {
      name: '北境遮阳亭',
      description: '风雪环境下的简易休憩点，提供半封闭等待空间。',
      accentColor: '#7d9ba4',
    },
    'clock-tower': {
      name: '冰原钟楼',
      description: '可远观的极地钟楼，夜间亮灯后是营地主要地标。',
      accentColor: '#b8c5c9',
    },
    'cottage-cluster': {
      name: '科考小屋群',
      description: '三栋拼接式服务小屋，组成补给与应急补给站。',
      accentColor: '#b2a27b',
    },
    'ferris-wheel': {
      name: '极地摩天轮',
      description: '高空缓慢旋转，全景巡游冰海与远岸。',
      accentColor: '#7ca7ff',
    },
    'roller-coaster': {
      name: '极地过山车',
      description: '沿岩岸脊线起伏的家庭向冲浪过山车。',
      accentColor: '#6b8fd9',
    },
    'drop-tower': {
      name: '极地跳楼塔',
      description: '从高空俯冲下落再安全归位，给游客一段强刺激时刻。',
      accentColor: '#8f95ff',
    },
    'water-ride': {
      name: '极地激流勇进',
      description: '沿冰川切面开凿的流道中穿越起伏浪花。',
      accentColor: '#6dbbe0',
    },
    paragliding: {
      name: '极地滑翔伞',
      description: '从高地起飞，绕营地低空飞行一圈。',
      accentColor: '#8db5d6',
    },
    'observation-tower': {
      name: '极地观景塔',
      description: '升降到高处一览整个冰原与海湾分界。',
      accentColor: '#9ea9ff',
    },
    'hot-air-balloon': {
      name: '极地热气球',
      description: '慢速漂浮观察冰原风场与岸线地貌。',
      accentColor: '#dca6b8',
    },
    'harbour-cafe': {
      name: '冰原补给亭',
      description: '供应热饮与高热量小点的快速补给点。',
      accentColor: '#b18e66',
    },
    'glacier-helicopter': {
      name: '北极直升机',
      description: '从营地起飞绕场一圈，让游客快速浏览整片冰海。',
      accentColor: '#6eb4ef',
    },
    'biplane-runway': {
      name: '极地双翼机',
      description: '短跑道起降的复古观光双翼机，带游客完成一圈高空环线。',
      accentColor: '#7aa1d1',
    },
  },
})
