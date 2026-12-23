import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { WATER_FACILITY_IDS } from '../../data/waterFacilities'
import type { ParkEventDefinition, ParkEventType } from '../../domain/events/ParkEvent'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'
import { withWaterFacilities } from '../withWaterFacilities'

/**
 * 鲸屿的设施目录：规则与模型沿用共享设施 + 三种水上设施（嘉年华共享件由主题包外层注入），
 * 展示文案按本主题重写。口气是"住在鲸背上的人"写的，但苏醒之前不说破岛是什么。
 */
const MENU_METADATA = {
  carousel: { icon: '🎠', menuOrder: 10, followable: true },
  bench: { icon: '🪑', menuOrder: 20 },
  'ice-cream-shop': { icon: '🍦', menuOrder: 30 },
  toilet: { icon: '🚻', menuOrder: 40 },
  'trash-bin': { icon: '🗑️', menuOrder: 50 },
  'oasis-rest-stop': { icon: '🛖', menuOrder: 55 },
  'clock-tower': { icon: '🕰️', menuOrder: 58 },
  'cottage-cluster': { icon: '🏘️', menuOrder: 59 },
  'ferris-wheel': { icon: '🎡', menuOrder: 60, followable: true },
  'roller-coaster': { icon: '🎢', menuOrder: 70, followable: true },
  'drop-tower': { icon: '🗼', menuOrder: 80, followable: true },
  'water-ride': { icon: '🛶', menuOrder: 90, followable: true },
  paragliding: { icon: '🪂', menuOrder: 95, followable: true },
  'observation-tower': { icon: '🔭', menuOrder: 100, followable: true },
  'hot-air-balloon': { icon: '🎈', menuOrder: 105, followable: true },
  'glacier-helicopter': { icon: '🚁', menuOrder: 107, followable: true },
  'biplane-runway': { icon: '✈️', menuOrder: 108, followable: true },
  'harbour-cafe': { icon: '🍵', menuOrder: 110 },
} as const

const SHARED = splitFacilityDefinitions(FACILITY_DEFINITIONS, MENU_METADATA)

const BASE_CATALOG = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '商店', icon: '🍵', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: SHARED.rules,
  sharedPresentations: SHARED.presentations,
  presentationOverrides: {
    carousel: {
      name: '海风旋转木马',
      description: '木马漆成海豚、海龟和小章鱼，转起来的时候，脚下好像也跟着轻轻一晃。',
      accentColor: '#e58fa8',
    },
    bench: {
      name: '浮木长椅',
      description: '漂上岸的老木头钉成的长椅。坐久了会觉得，这座岛在慢慢地呼吸。',
      accentColor: '#a9815a',
    },
    'ice-cream-shop': {
      name: '樱花冰淇淋屋',
      description: '卖樱花味和海盐味的冰淇淋，坡上的花瓣有时会自己飘进杯子里。',
      accentColor: '#f7bfd0',
    },
    toilet: {
      name: '贝壳洗手间',
      description: '屋顶像一枚扣着的扇贝，门口有一排冲沙子的水龙头。',
      accentColor: '#8fc7c9',
    },
    'trash-bin': {
      name: '分类回收桶',
      description: '漂来的塑料瓶和旧渔网放这里，海干净了，岛也舒服。',
      accentColor: '#5f9a78',
    },
    'oasis-rest-stop': {
      name: '草顶凉棚',
      description: '铺着草席的小凉棚，躺下来贴着地面，能听见很低很低的咚咚声。',
      accentColor: '#c9a96a',
    },
    'clock-tower': {
      name: '听潮钟楼',
      description: '每到整点敲一声。村里人说，敲完再等一会儿，海里会有回音。',
      accentColor: '#d9b27a',
    },
    'cottage-cluster': {
      name: '渔家小院',
      description: '三间暖色屋顶的小房子挨在一起，晾着衣服、晒着渔网，每建一处配色都不一样。',
      accentColor: '#d9785a',
    },
    'ferris-wheel': {
      name: '望海摩天轮',
      description: '升到最高处往下看，这座岛的轮廓弯弯的，好像在哪里见过。',
      accentColor: '#ee8f6a',
    },
    'roller-coaster': {
      name: '海浪过山车',
      description: '一起一伏像坐在浪尖上，冲下坡时海风灌满袖子。',
      accentColor: '#3f8fb0',
    },
    'drop-tower': {
      name: '潜水跳楼塔',
      description: '慢慢升到塔顶深吸一口气，再像潜水一样一头扎下来。',
      accentColor: '#2f6f96',
    },
    'water-ride': {
      name: '溪谷激流',
      description: '小船从林坡上冲下来，哗地溅起一大片水花，前排的人一定会湿。',
      accentColor: '#4fb3c4',
    },
    paragliding: {
      name: '山脊滑翔伞',
      description: '从樱花林后面的山脊起飞，绕过灯塔，再轻轻落回草地。',
      accentColor: '#f0b66e',
    },
    'observation-tower': {
      name: '瞭望塔',
      description: '缓缓升起的观景平台，往前能看到灯塔，往后能看到岛尾那块月牙形的石头。',
      accentColor: '#8fa7b0',
    },
    'hot-air-balloon': {
      name: '云朵热气球',
      description: '慢慢升上去，看整座岛弯在海面上，傍晚时一半金、一半紫。',
      accentColor: '#e58fa8',
    },
    'glacier-helicopter': {
      name: '环岛直升机',
      description: '垂直升空绕岛一圈，看看岛的另一面是什么样子。',
      accentColor: '#4c89a8',
    },
    'biplane-runway': {
      name: '海风双翼机',
      description: '沿着草地滑跑起飞，掠过渔村的屋顶和海湾，再稳稳落回来。',
      accentColor: '#d9785a',
    },
    'harbour-cafe': {
      name: '渔港茶铺',
      description: '热茶配刚烤好的小鱼干，窗边的位子看得见渔船和整片海湾。',
      accentColor: '#b98a5a',
    },
  },
})

const WATER_COPY: Record<
  (typeof WATER_FACILITY_IDS)[number],
  { name: string; description: string }
> = {
  'jet-ski': {
    name: '追浪水上摩托',
    description: '三台水上摩托错开出港，在海湾外兜一大圈，追着白浪跑回来。',
  },
  'parasail-tow': {
    name: '海湾拖曳伞',
    description: '快艇把滑翔伞慢慢拉上高空，从半空看这座弯弯的岛，再把伞收回艇尾。',
  },
  seaplane: {
    name: '环岛水上飞机',
    description: '在码头外的水面滑跑起飞，绕着整座岛飞一圈，再落回水面。',
  },
}

function withWhaleWaterCopy(
  catalog: ReturnType<typeof withWaterFacilities>,
): ReturnType<typeof withWaterFacilities> {
  const definitions = { ...catalog.definitions }
  const presentations = { ...catalog.presentations }
  for (const id of WATER_FACILITY_IDS) {
    definitions[id] = { ...definitions[id]!, ...WATER_COPY[id] }
    presentations[id] = { ...presentations[id]!, ...WATER_COPY[id] }
  }
  return { ...catalog, definitions, presentations }
}

export const WHALE_ISLE_FACILITY_CATALOG = withWhaleWaterCopy(withWaterFacilities(BASE_CATALOG))

/**
 * 事件只换名字与手感：海上的雨一阵一阵，靠过来的客船最热闹。
 */
export const WHALE_ISLE_EVENT_DEFINITIONS = {
  'rain-shower': {
    id: 'rain-shower',
    name: '海上阵雨',
    kind: 'timed',
    activeLabel: '游客步行减速',
    effects: { walkingSpeedMultiplier: 0.78 },
    durationSeconds: 40,
    cooldownSeconds: 140,
    weight: 3,
  },
  'visitor-surge': {
    id: 'visitor-surge',
    name: '客船靠岸',
    kind: 'timed',
    activeLabel: '入园上限 +10',
    effects: { visitorTargetBonus: 10 },
    durationSeconds: 60,
    cooldownSeconds: 150,
    weight: 4,
  },
  'facility-breakdown': {
    id: 'facility-breakdown',
    name: '设施故障',
    kind: 'facility-breakdown',
    activeLabel: '正在维修',
    effects: {},
    durationSeconds: 0,
    cooldownSeconds: 180,
    weight: 2,
  },
} as const satisfies Record<ParkEventType, ParkEventDefinition>
