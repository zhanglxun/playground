import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { WATER_FACILITY_IDS } from '../../data/waterFacilities'
import type { ParkEventDefinition, ParkEventType } from '../../domain/events/ParkEvent'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'
import { withWaterFacilities } from '../withWaterFacilities'

/**
 * 潮汐滩涂的设施目录：规则、模型与黑沙火山岸完全相同（共享设施 + 三种水上设施，嘉年华
 * 共享件由主题包外层注入），**只重写展示文案**——立项时整套借了黑沙岸，建造菜单里是
 * 「熔岩过山车」「间歇泉跳楼塔」，新增主题检查清单 §5 查的就是这种串场。
 *
 * 配色取设计稿 §4.2 的固定色：碱蓬绯红 `#a3303a`、芦苇稻草金 `#c6a76a`、湿泥褐
 * `#8a7a68`、灰玉近海 `#4e7a74`、风化竹桩银灰 `#8c8478`、高地鼠尾草绿 `#7f9a5c`、
 * 黄金时刻 `#f0b66e`。
 */
const MENU_METADATA = {
  carousel: { icon: '🦀', menuOrder: 10, followable: true },
  bench: { icon: '🪑', menuOrder: 20 },
  'ice-cream-shop': { icon: '🍦', menuOrder: 30 },
  toilet: { icon: '🚻', menuOrder: 40 },
  'trash-bin': { icon: '🗑️', menuOrder: 50 },
  'oasis-rest-stop': { icon: '🛖', menuOrder: 55 },
  'clock-tower': { icon: '🕰️', menuOrder: 58 },
  'cottage-cluster': { icon: '🏘️', menuOrder: 59 },
  'ferris-wheel': { icon: '🎡', menuOrder: 60, followable: true },
  'roller-coaster': { icon: '🎢', menuOrder: 70, followable: true },
  'drop-tower': { icon: '🌊', menuOrder: 80, followable: true },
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
      name: '海边旋转木马',
      description: '木马漆成海鸥、螃蟹和小海豹，转起来像一群滩涂上的小伙伴在绕圈。',
      accentColor: '#4e7a74',
    },
    bench: {
      name: '竹桩长椅',
      description: '用退役的养殖竹桩钉成的长椅，坐下正好望见潮水一点点退远。',
      accentColor: '#8c8478',
    },
    'ice-cream-shop': {
      name: '海盐冰淇淋屋',
      description: '卖撒了一小撮海盐的奶油冰淇淋，咸咸甜甜，赶完海正好来一支。',
      accentColor: '#efe9dc',
    },
    toilet: {
      name: '冲脚洗手间',
      description: '门口有一排冲脚的水龙头，从泥滩上回来先把脚上的泥冲干净。',
      accentColor: '#7f9a5c',
    },
    'trash-bin': {
      name: '分类回收桶',
      description: '赶海捡到的塑料瓶、旧渔网放这里，别让它们再被潮水带回海里。',
      accentColor: '#4e7a74',
    },
    'oasis-rest-stop': {
      name: '芦苇凉棚',
      description: '芦苇秆扎成顶棚的小凉棚，晒累了进来歇一会儿，听风吹芦苇沙沙响。',
      accentColor: '#c6a76a',
    },
    'clock-tower': {
      name: '潮汐钟楼',
      description: '钟面旁边多一个潮位盘，指针告诉大家下一次退潮还有多久。',
      accentColor: '#8c8478',
    },
    'cottage-cluster': {
      name: '渔家小院',
      description: '三间矮墙灰瓦的渔家小屋挨在一起，院子里晒着渔网，每建一处配色都不一样。',
      accentColor: '#8a7a68',
    },
    'ferris-wheel': {
      name: '滩涂摩天轮',
      description: '升到最高处往海那边看，退潮后的潮沟像一棵棵平铺在泥上的大树。',
      accentColor: '#a3303a',
    },
    'roller-coaster': {
      name: '浪花过山车',
      description: '轨道像一道道涌上来的浪，一起一伏，冲下坡时像被潮水推着走。',
      accentColor: '#4e7a74',
    },
    'drop-tower': {
      name: '大潮跳楼塔',
      description: '座舱像涨大潮一样慢慢升到塔顶，停一下，再像退潮一样猛地落回地面。',
      accentColor: '#294f60',
    },
    'water-ride': {
      name: '潮沟激流',
      description: '小船顺着弯弯曲曲的水道冲下去，就像退潮时跟着潮沟里的水流向大海。',
      accentColor: '#7d7a5c',
    },
    paragliding: {
      name: '海堤滑翔伞',
      description: '从海堤后面的高地起飞，飞过红色盐沼和泥滩上空，再落回草地。',
      accentColor: '#f0b66e',
    },
    'observation-tower': {
      name: '观潮塔',
      description: '缓缓升起的观景平台，塔顶看得见潮水怎样一寸寸漫过泥滩，又一寸寸退回去。',
      accentColor: '#8c8478',
    },
    'hot-air-balloon': {
      name: '盐沼热气球',
      description: '慢慢升空，从绯红的碱蓬滩正上方飘过，傍晚时整片滩涂都映着天光。',
      accentColor: '#a3303a',
    },
    'glacier-helicopter': {
      name: '海湾观光直升机',
      description: '垂直升空绕着海湾飞一圈，看两边的岬角、礁石小岛和灯塔，再落回停机坪。',
      accentColor: '#4e7a74',
    },
    'biplane-runway': {
      name: '海堤观光双翼机',
      description: '沿着海堤后面的草地跑道起飞，顺着弯弯的海岸线飞一圈再回场。',
      accentColor: '#c6a76a',
    },
    'harbour-cafe': {
      name: '渔港茶铺',
      description: '一间小茶铺，卖热茶和刚出锅的海蛎煎，坐在窗边能看到渔船回港。',
      accentColor: '#8a7a68',
    },
  },
})

const WATER_COPY: Record<
  (typeof WATER_FACILITY_IDS)[number],
  { name: string; description: string }
> = {
  'jet-ski': {
    name: '涨潮水上摩托',
    description: '潮水涨满海湾时，三台水上摩托错开出港，绕着礁石小岛兜一大圈再飙回来。',
  },
  'parasail-tow': {
    name: '海湾拖曳伞',
    description: '快艇出港把滑翔伞慢慢拉上高空，从半空看潮沟和盐沼，再把伞收回艇尾。',
  },
  seaplane: {
    name: '海湾水上飞机',
    description: '在码头外的水面滑跑起飞，绕灯塔小岛飞一圈，低低掠过泥滩，再落回水面。',
  },
}

function withTidalWaterCopy(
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

export const TIDAL_FLATS_FACILITY_CATALOG = withTidalWaterCopy(withWaterFacilities(BASE_CATALOG))

/**
 * 事件只换名字与手感：海边的过境雨来得急去得快，大潮日赶海的人最多。
 */
export const TIDAL_FLATS_EVENT_DEFINITIONS = {
  'rain-shower': {
    id: 'rain-shower',
    name: '过境阵雨',
    kind: 'timed',
    activeLabel: '游客步行减速',
    effects: { walkingSpeedMultiplier: 0.78 },
    durationSeconds: 40,
    cooldownSeconds: 140,
    weight: 3,
  },
  'visitor-surge': {
    id: 'visitor-surge',
    name: '大潮赶海日',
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
