import { WATER_FACILITY_DEFINITIONS, WATER_FACILITY_IDS } from '../../data/waterFacilities'
import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import type { ThemeFacilityCatalog } from '../createThemeFacilityCatalog'

/**
 * 翡翠孤峰的设施目录 = 热带环礁的共享目录 + 三种水上设施（阶段 D 的专属玩法）。
 *
 * 水上设施的经济参数直接来自 `WATER_FACILITY_DEFINITIONS`，这里只挂菜单展示；
 * 它们是**主题专属**设施（`themeSpecificFacilityIds`），不会出现在别的主题里。
 */
const WATER_MENU = {
  'jet-ski': { icon: '🚤', menuOrder: 111, followable: true, accentColor: '#f2c14e' },
  'parasail-tow': { icon: '🪂', menuOrder: 112, followable: true, accentColor: '#e8573f' },
  seaplane: { icon: '🛩️', menuOrder: 113, followable: true, accentColor: '#2a9d95' },
} as const

function withWaterFacilities(base: ThemeFacilityCatalog): ThemeFacilityCatalog {
  for (const id of WATER_FACILITY_IDS)
    if (base.definitions[id]) throw new Error(`水上设施 ID 冲突: ${id}`)
  const definitions = { ...base.definitions }
  const presentations = { ...base.presentations }
  const menuItems = [...base.menuItems]
  for (const id of WATER_FACILITY_IDS) {
    const source = WATER_FACILITY_DEFINITIONS[id]
    definitions[id] = {
      ...source,
      footprint: { ...source.footprint },
      entranceOffset: { ...source.entranceOffset },
      waterfront: { ...source.waterfront, lane: { ...source.waterfront.lane } },
    }
    presentations[id] = {
      name: source.name,
      description: source.description,
      modelKey: source.modelKey,
      ...WATER_MENU[id],
    }
    menuItems.push({ definitionId: id, icon: WATER_MENU[id].icon, order: WATER_MENU[id].menuOrder })
  }
  return {
    ...base,
    definitions,
    presentations,
    menuItems: menuItems.sort((a, b) => a.order - b.order),
    themeSpecificFacilityIds: [...base.themeSpecificFacilityIds, ...WATER_FACILITY_IDS],
  }
}

export const JADE_PEAK_FACILITY_CATALOG = withWaterFacilities(ATOLL_LAGOON_THEME.facilities)

export const JADE_PEAK_FACILITY_MODEL_KEYS = [
  ...ATOLL_LAGOON_THEME.models.facilityModelKeys,
  ...WATER_FACILITY_IDS.map((id) => WATER_FACILITY_DEFINITIONS[id].modelKey),
]

/**
 * 引导任务：看岛 → 水上摩托 → 拖曳伞 → 水上飞机。
 *
 * **翡翠孤峰保持全开放**（所有设施开局可建），不走"任务解锁 + 收尾 `unlockFreeBuild`"：
 * 那条奖励会让之后的建造全部免费，本主题上线以来一直是正常收费的，不为加三台水上设施
 * 顺手改经济。分层靠造价自然形成——开局 500 金币只够水上摩托（320），拖曳伞（560）
 * 和水上飞机（950）要靠前面的任务和门票攒。
 *
 * 第一条沿用上线时的 id，已有存档的完成记录不会失效。
 */
export const JADE_PEAK_MISSIONS = [
  {
    id: 'jade-look-around',
    title: '认识翡翠孤峰',
    rewardLabel: '观察孤峰与礁环',
    reward: { coins: 0 },
    objectives: [
      {
        id: 'jade-camera',
        label: '缩放镜头，看清孤峰、潟湖与外围礁环',
        metric: MISSION_METRICS.cameraZoomed,
        target: 1,
      },
    ],
  },
  {
    id: 'jade-first-wake',
    title: '潟湖第一道白浪',
    rewardLabel: '奖励：150 金币',
    reward: { coins: 150 },
    objectives: [
      {
        id: 'build-jet-ski',
        label: '贴着海岸建一座潟湖水上摩托',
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
    id: 'jade-tow-sky',
    title: '被快艇拉上天',
    rewardLabel: '奖励：250 金币、1 颗快乐星星',
    reward: { coins: 250, happyStars: 1 },
    objectives: [
      {
        id: 'ride-parasail',
        label: '让 4 位游客坐上摩托艇拖曳伞',
        metric: MISSION_METRICS.facilityUsed('parasail-tow'),
        target: 4,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'jade-seaplane-landing',
    title: '海上起降',
    rewardLabel: '奖励：400 金币、2 颗快乐星星',
    reward: { coins: 400, happyStars: 2 },
    objectives: [
      {
        id: 'ride-seaplane',
        label: '让 6 位游客乘水上飞机看孤峰与礁环',
        metric: MISSION_METRICS.facilityUsed('seaplane'),
        target: 6,
        progress: 'fraction',
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]
