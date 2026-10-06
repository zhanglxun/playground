import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { WATER_FACILITY_DEFINITIONS, WATER_FACILITY_IDS } from '../../data/waterFacilities'
import type { ParkEventDefinition, ParkEventType } from '../../domain/events/ParkEvent'
import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'
import { withWaterFacilities } from '../withWaterFacilities'

/**
 * 黑沙火山岸的设施目录：共享设施 + 三种水上设施（嘉年华共享件由主题包外层
 * `withCarnivalFacilities` 注入），和翡翠孤峰同一套玩法。
 *
 * **展示文案全部重写**：原先直接借环礁目录，建造菜单里是「海龟旋转木马」「椰子冰沙屋」
 * 「水上小屋群」，水上设施写着「潟湖」「孤峰」——新增主题检查清单 §5 查的就是这种串场。
 * 配色走本岛四色：苔原绿 `#84a060`、玄武岩灰 `#4a4d52`、熔岩橙 `#e0663a`、冷海青 `#2a8fb0`，
 * 外加小教堂的红顶 `#943c35`。
 */
const MENU_METADATA = {
  carousel: { icon: '🐴', menuOrder: 10, followable: true },
  bench: { icon: '🪑', menuOrder: 20 },
  'ice-cream-shop': { icon: '🍦', menuOrder: 30 },
  toilet: { icon: '🚻', menuOrder: 40 },
  'trash-bin': { icon: '🗑️', menuOrder: 50 },
  'oasis-rest-stop': { icon: '🪨', menuOrder: 55 },
  'clock-tower': { icon: '🕰️', menuOrder: 58 },
  'cottage-cluster': { icon: '🛖', menuOrder: 59 },
  'ferris-wheel': { icon: '🎡', menuOrder: 60, followable: true },
  'roller-coaster': { icon: '🎢', menuOrder: 70, followable: true },
  'drop-tower': { icon: '⛲', menuOrder: 80, followable: true },
  'water-ride': { icon: '🌊', menuOrder: 90, followable: true },
  paragliding: { icon: '🪂', menuOrder: 95, followable: true },
  'observation-tower': { icon: '🌋', menuOrder: 100, followable: true },
  'hot-air-balloon': { icon: '🎈', menuOrder: 105, followable: true },
  'glacier-helicopter': { icon: '🚁', menuOrder: 107, followable: true },
  'biplane-runway': { icon: '✈️', menuOrder: 108, followable: true },
  'harbour-cafe': { icon: '☕', menuOrder: 110 },
} as const

const SHARED = splitFacilityDefinitions(FACILITY_DEFINITIONS, MENU_METADATA)

const BASE_CATALOG = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '商店', icon: '☕', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: SHARED.rules,
  sharedPresentations: SHARED.presentations,
  presentationOverrides: {
    carousel: {
      name: '冰岛马旋转木马',
      description: '坐骑做成矮壮长鬃的冰岛马，转起来像一群小马在苔原上小跑。',
      accentColor: '#84a060',
    },
    bench: {
      name: '玄武岩长椅',
      description: '一块平顶的六棱石柱横放成椅，让两位游客坐下看浪。',
      accentColor: '#4a4d52',
    },
    'ice-cream-shop': {
      name: '苔原冰淇淋屋',
      description: '北方人冬天也吃冰淇淋：草皮顶小屋里卖奶油冰淇淋和甘草糖碎。',
      accentColor: '#e7e4d9',
    },
    toilet: {
      name: '草皮顶洗手间',
      description: '屋顶铺着厚厚一层草皮的公共洗手间，暖和又挡风。',
      accentColor: '#6f8c4a',
    },
    'trash-bin': {
      name: '木桶垃圾箱',
      description: '旧渔桶改的垃圾箱，保持苔原和步道干净。',
      accentColor: '#7a5a3e',
    },
    'oasis-rest-stop': {
      name: '避风石屋',
      description: '火山石垒起来的矮墙围成一圈，游客躲进来避一阵海风再走。',
      accentColor: '#5e6368',
    },
    'clock-tower': {
      name: '红顶钟楼',
      description: '和海岸小教堂一样白墙红顶的报时钟楼，入夜后钟盘亮起。',
      accentColor: '#943c35',
    },
    'cottage-cluster': {
      name: '草皮屋群',
      description: '三栋白山墙、草皮顶的北方农舍挨在一起，每建一处屋墙配色都不一样。',
      accentColor: '#84a060',
    },
    'ferris-wheel': {
      name: '海岸摩天轮',
      description: '升到最高处，北边是火山口，南边是一弯黑沙滩和白浪。',
      accentColor: '#2a8fb0',
    },
    'roller-coaster': {
      name: '熔岩过山车',
      description: '轨道漆成熔岩的橙红，沿着黑色火山岩坡道起伏翻越。',
      accentColor: '#e0663a',
    },
    'drop-tower': {
      name: '间歇泉跳楼塔',
      description: '像间歇泉喷发一样猛地把座舱冲上塔顶，再落回地面。',
      accentColor: '#7fc4d6',
    },
    'water-ride': {
      name: '冰川河激流',
      description: '顺着灰白的冰川融水河道冲下，溅起一身冷水花。',
      accentColor: '#7fc4d6',
    },
    paragliding: {
      name: '火山坡滑翔伞',
      description: '从火山南坡起飞，绕过火山口和黑沙滩上空，再落回苔原。',
      accentColor: '#e8c98a',
    },
    'observation-tower': {
      name: '熔岩观景塔',
      description: '缓缓升起的观景平台，塔顶望得见东岸熔岩流进冷海、冒起白汽，入夜后更亮。',
      accentColor: '#e0663a',
    },
    'hot-air-balloon': {
      name: '火山热气球',
      description: '缓缓升空，从火山口正上方飘过，再降回苔原上的草场。',
      accentColor: '#e0663a',
    },
    'glacier-helicopter': {
      name: '火山观光直升机',
      description: '垂直升空绕火山口一圈，再沿东岸看熔岩入海，落回停机坪。',
      accentColor: '#2a8fb0',
    },
    'biplane-runway': {
      name: '海岸观光双翼机',
      description: '在苔原跑道上滑跑起飞，沿黑沙滩和石柱岬角飞一圈再回场。',
      accentColor: '#943c35',
    },
    'harbour-cafe': {
      name: '海鹦咖啡屋',
      description: '屋檐上画着海鹦的小咖啡屋，供应热可可和肉桂卷。',
      accentColor: '#7a5a3e',
    },
  },
})

const WATER_COPY: Record<
  (typeof WATER_FACILITY_IDS)[number],
  { name: string; description: string }
> = {
  'jet-ski': {
    name: '冷海水上摩托',
    description: '三台水上摩托错开出港，冲过白色碎浪到外海兜一大圈，绕过浮标再飙回来。',
  },
  'parasail-tow': {
    name: '摩托艇拖曳伞',
    description: '快艇出港把滑翔伞慢慢拉上高空，从半空看黑沙滩与白浪，再把伞收回艇尾。',
  },
  seaplane: {
    name: '海岸水上飞机',
    description: '在码头外的水面滑跑起飞，绕火山飞一圈，掠过东岸的熔岩入海，再落回水面。',
  },
}

function withBlackSandWaterCopy(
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

export const BLACK_SAND_FACILITY_CATALOG = withBlackSandWaterCopy(withWaterFacilities(BASE_CATALOG))

export const BLACK_SAND_FACILITY_MODEL_KEYS = [
  ...Object.values(FACILITY_DEFINITIONS).map(({ modelKey }) => modelKey),
  ...WATER_FACILITY_IDS.map((id) => WATER_FACILITY_DEFINITIONS[id].modelKey),
]

/** 预置的熔岩观景塔：东岸苔原边，正对熔岩三角洲。不可移动、不可拆——任务链靠它。 */
export const LAVA_TOWER_ID = 'black-sand-lava-tower'

/**
 * 引导任务：看海岸 → 修路去熔岩观景塔 → 水上摩托 → 水上飞机。
 *
 * 熔岩是这座岛的招牌，但它在不可建的东岸，玩家原本没有任何理由往那边走。预置一座
 * 观景塔、第二条任务就让玩家把路修过去，游客登塔看熔岩——这是熔岩和经营挂钩的地方。
 * 全开放、正常收费，同翡翠孤峰：开局 500 金币，修过去的路约 60 格（120 金币）。
 *
 * 第一条沿用接入时的 id，已有存档的完成记录不会失效。
 */
export const BLACK_SAND_MISSIONS = [
  {
    id: 'black-sand-look-around',
    title: '认识黑沙海岸',
    rewardLabel: '看一看黑沙滩上的浪',
    reward: { coins: 0 },
    objectives: [
      {
        id: 'black-sand-camera',
        label: '缩放镜头，看浪推上黑沙滩',
        metric: MISSION_METRICS.cameraZoomed,
        target: 1,
      },
    ],
  },
  {
    id: 'black-sand-lava-road',
    title: '去看熔岩入海',
    rewardLabel: '奖励：200 金币、1 颗快乐星星',
    reward: { coins: 200, happyStars: 1 },
    objectives: [
      {
        id: 'connect-lava-tower',
        label: '沿苔原修一条路，把入口连到东岸的熔岩观景塔',
        metric: MISSION_METRICS.facilityConnected('observation-tower'),
        target: 1,
      },
      {
        id: 'ride-lava-tower',
        label: '让 6 位游客登塔看熔岩',
        metric: MISSION_METRICS.facilityUsed('observation-tower'),
        target: 6,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'black-sand-first-wake',
    title: '冷海上的第一道白浪',
    rewardLabel: '奖励：150 金币',
    reward: { coins: 150 },
    objectives: [
      {
        id: 'build-jet-ski',
        label: '在沙滩后的苔原边建一座水上摩托',
        metric: MISSION_METRICS.facilityBuilt('jet-ski'),
        target: 1,
      },
      {
        id: 'connect-jet-ski',
        label: '修路把它连到入口',
        metric: MISSION_METRICS.facilityConnected('jet-ski'),
        target: 1,
      },
    ],
  },
  {
    id: 'black-sand-lava-flight',
    title: '从空中看熔岩入海',
    rewardLabel: '奖励：300 金币、1 颗快乐星星',
    reward: { coins: 300, happyStars: 1 },
    objectives: [
      {
        id: 'build-seaplane',
        label: '建一座水上飞机，带游客飞过东岸的熔岩',
        metric: MISSION_METRICS.facilityBuilt('seaplane'),
        target: 1,
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]

/** 事件只换名字与手感：冷雨比热带阵雨更拖慢步行，夜里看熔岩的人潮是这座岛的旺季。 */
export const BLACK_SAND_EVENT_DEFINITIONS = {
  'rain-shower': {
    id: 'rain-shower',
    name: '北大西洋冷雨',
    kind: 'timed',
    activeLabel: '游客步行减速',
    effects: { walkingSpeedMultiplier: 0.72 },
    durationSeconds: 45,
    cooldownSeconds: 140,
    weight: 3,
  },
  'visitor-surge': {
    id: 'visitor-surge',
    name: '熔岩夜光观赏潮',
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
