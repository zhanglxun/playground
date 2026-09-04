import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'
import type { FacilitySkinOverride } from '../types'

/**
 * 热带环礁乐园的设施目录（M12 批次 D）。
 *
 * 从 `atollLagoonTheme.ts` 里内联的 `MENU` 常量搬过来，结构对齐
 * `newZealandFacilities.ts`：共享设施的**经济参数**继续来自 `FACILITY_DEFINITIONS`
 * （新增主题检查清单 §5 第一条：不复制经济数值），主题只覆盖展示层。
 */

/**
 * 菜单元数据必须覆盖 `FACILITY_DEFINITIONS` 的每一项——`splitFacilityDefinitions`
 * 对缺项直接抛错，这是刻意的：新增共享设施时不希望某个主题静默漏掉一格。
 */
const ATOLL_LAGOON_FACILITY_MENU_METADATA = {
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

const ATOLL_LAGOON_SHARED_FACILITIES = splitFacilityDefinitions(
  FACILITY_DEFINITIONS,
  ATOLL_LAGOON_FACILITY_MENU_METADATA,
)

export const ATOLL_LAGOON_FACILITY_CATALOG = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '商店', icon: '🍦', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: ATOLL_LAGOON_SHARED_FACILITIES.rules,
  sharedPresentations: ATOLL_LAGOON_SHARED_FACILITIES.presentations,
  /**
   * **全部 16 项都要覆盖**，一项都不能省。共享默认文案里混着别的城市的残留：
   * `oasis-rest-stop` 默认叫「树荫驿站」但图标沿用埃及绿洲、`harbour-cafe` 是悉尼的
   * 「港湾咖啡亭」、`toilet` 是「考拉洗手间」、`ferris-wheel` 直接写着「悉尼港摩天轮」。
   * 检查清单 §5「主题设施名称、描述、颜色和图标没有遗留其他城市文案」查的就是这个，
   * 而设施名会出现在建造菜单、对象详情和任务目标三处，漏一个就穿帮。
   *
   * 配色统一走热带海岛四色：礁湖青绿 `#2f…a6` 系、珊瑚粉 `#f4…6b` 系、
   * 沙金 `#e8c98a` 系、柚木 `#8b5e3c` 系。**不要**掺沙漠土黄或牧场草绿，
   * 那两套是埃及和新西兰的主色，混进来整片建造菜单就读不出海岛了。
   */
  presentationOverrides: {
    'biplane-runway': {
      name: '环礁观光双翼机',
      description: '贴着礁湖滑跑起飞，绕环礁飞一圈看透深浅水色，再回场降落。',
      accentColor: '#4fb3b8',
    },
    'glacier-helicopter': {
      name: '环礁观光直升机',
      description: '从礁湖边垂直升空，绕环礁一圈看透深浅水色，再落回停机坪。',
      accentColor: '#57c4c9',
    },
    carousel: {
      name: '海龟旋转木马',
      description: '坐骑做成小海龟与热带鱼造型的旋转木马，转起来像一圈游过的鱼群。',
      accentColor: '#2fb7a6',
    },
    bench: {
      name: '浮木长椅',
      description: '用漂流木和帆布拼成的沙滩长椅，让两位游客歇脚看海。',
      accentColor: '#a9744f',
    },
    'ice-cream-shop': {
      name: '椰子冰沙屋',
      description: '用椰壳盛装的鲜果冰沙小屋，是环礁最解暑的一站。',
      accentColor: '#e8c98a',
    },
    toilet: {
      name: '贝壳洗手间',
      description: '扇贝造型屋顶的公共洗手间，明亮通风。',
      accentColor: '#f4a6a0',
    },
    'trash-bin': {
      name: '藤编垃圾桶',
      description: '棕榈叶编织外壳的垃圾桶，保持沙滩与栈道整洁。',
      accentColor: '#8a6a4a',
    },
    'oasis-rest-stop': {
      name: '棕榈驿站',
      description: '棕榈叶顶棚围出的阴凉角落，游客会在这里多停留一会儿。',
      accentColor: '#2e9c86',
    },
    'clock-tower': {
      name: '礁湖钟塔',
      description: '白色礁石砌成的报时钟塔，入夜后钟盘亮起，是全岛的方位地标。',
      accentColor: '#f2d9a8',
    },
    'cottage-cluster': {
      name: '水上小屋群',
      description: '架在浅滩木桩上的三栋茅草顶小屋，每建一处配色都不一样。',
      accentColor: '#a9744f',
    },
    'ferris-wheel': {
      name: '海湾摩天轮',
      description: '座舱做成贝壳造型，升到高处能一眼看遍整圈礁湖与外海。',
      accentColor: '#ff9a76',
    },
    'roller-coaster': {
      name: '浪花过山车',
      description: '沿着浪花坡道起伏翻越的固定轨道家庭过山车。',
      accentColor: '#3fc2b8',
    },
    'drop-tower': {
      name: '珊瑚潜水跳楼塔',
      description: '从塔顶俯冲下潜，像一头扎进脚下的珊瑚礁。',
      accentColor: '#f4796b',
    },
    'water-ride': {
      name: '礁湖激流',
      description: '在透明浅海水道里穿过浪花与坍道的清凉设施。',
      accentColor: '#2fb7a6',
    },
    paragliding: {
      name: '海岸滑翔伞',
      description: '从礁石崖顶发射台起飞，绕礁湖与外岛上空滑翔一圈后返回。',
      accentColor: '#e8c98a',
    },
    'observation-tower': {
      name: '灯塔观景台',
      description: '仿礁湖灯塔造型的升降观景平台，塔顶可以望到三座外岛。',
      accentColor: '#f0e6cf',
    },
    'hot-air-balloon': {
      name: '环礁热气球',
      description: '缓缓升空俯瞰整圈环礁与深蓝外海，再降回沙滩上的停机坪。',
      accentColor: '#ff8a72',
    },
    'harbour-cafe': {
      name: '礁湖鸡尾酒吧',
      description: '茅草顶吧台，供应鲜果冰饮、椰奶和无酒精鸡尾酒。',
      accentColor: '#b5713f',
    },
  },
})

/**
 * 两个首发主题区的设施皮肤（M12 §6.1 / §6.2）。
 *
 * `zonePackId` 用的是已经拍板的两个 id：`coral-discovery`（珊瑚探秘区）与
 * `bay-resort`（海湾度假区）；`palette` 分别是 `'coral-reef'` 与 `'bay-resort'`。
 *
 * `modelKey` **沿用对应基础设施的模型键**，和新西兰的做法一致：皮肤在首发阶段只换
 * 名字和配色，不引入新模型，否则 `models.facilityModelKeys` 与模型注册表都要跟着改，
 * 而那属于建模批次而不是内容包批次。
 */
export const ATOLL_LAGOON_FACILITY_SKINS = {
  'coral-dive-drop-tower': {
    id: 'coral-dive-drop-tower',
    baseFacilityType: 'drop-tower',
    zonePackId: 'coral-discovery',
    name: '珊瑚潜水跳楼塔',
    modelKey: 'drop-tower-low-poly',
    palette: 'coral-reef',
  },
  'turtle-carousel': {
    id: 'turtle-carousel',
    baseFacilityType: 'carousel',
    zonePackId: 'coral-discovery',
    name: '海龟旋转木马',
    modelKey: 'carousel-low-poly',
    palette: 'coral-reef',
  },
  'palm-cafe': {
    id: 'palm-cafe',
    baseFacilityType: 'harbour-cafe',
    zonePackId: 'bay-resort',
    name: '棕榈咖啡亭',
    modelKey: 'harbour-cafe-low-poly',
    palette: 'bay-resort',
  },
  'bay-ferris-wheel': {
    id: 'bay-ferris-wheel',
    baseFacilityType: 'ferris-wheel',
    zonePackId: 'bay-resort',
    name: '海湾摩天轮',
    modelKey: 'ferris-wheel-harbour-low-poly',
    palette: 'bay-resort',
  },
} as const satisfies Record<string, FacilitySkinOverride>
