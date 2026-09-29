import type { FacilityDefinition } from '../domain/facilities/Facility'

/**
 * 翡翠孤峰阶段 D 的三种水上设施（"岸上基座 + 水面动作"）。
 *
 * **刻意不放进共享的 `FACILITY_DEFINITIONS`**：那张表要求每个主题的菜单元数据逐项覆盖
 * （`splitFacilityDefinitions` 缺项即抛错），而这三种设施离开有潟湖的海岛就建不了——
 * 放进去等于逼九个主题各写一行永远用不上的菜单。它们由翡翠孤峰、珊瑚秘湾等支持水上建设的主题显式接入。
 *
 * 三者按解锁顺序排：水上摩托便宜、早开；拖曳伞居中；水上飞机是旗舰，票价与造价都对标
 * 跑道双翼机（900 / 25）而略高——它多了一整条码头。
 *
 * 占地只是岸上的售票小屋和排队区；码头、航道都在可建带以外，不占玩家的格子。入口统一
 * 放在 +Z 边中间：玩家把设施贴着海岸摆、入口朝向道路，码头朝哪边伸由地形决定。
 */
export const WATER_FACILITY_DEFINITIONS = {
  'jet-ski': {
    id: 'jet-ski',
    type: 'jet-ski',
    category: 'ride',
    name: '潟湖水上摩托',
    description: '三台水上摩托错开出港，冲出礁环到外海兜一大圈，绕过浮标再飙回来。',
    buildCost: 320,
    refundRate: 0.8,
    footprint: { width: 3, height: 3 },
    entranceOffset: { x: 1, y: 3 },
    capacity: 3,
    // 2026-09-29 远足：越过礁环开到外海再横向走，一轮 50 秒，票价跟着涨。
    cycleDurationSeconds: 50,
    ticketPrice: 18,
    excitement: 62,
    scenery: 45,
    familyFriendly: 55,
    unlockLevel: 2,
    modelKey: 'jet-ski-dock-low-poly',
    waterfront: {
      maxPierLength: 34,
      dockReach: 5,
      lane: { length: 24, minX: -7, maxX: 7 },
      excursion: { offsetMin: 18, offsetMax: 50, bandInner: 11, bandOuter: 5, maxSweep: 1.1 },
    },
  },
  'parasail-tow': {
    id: 'parasail-tow',
    type: 'parasail-tow',
    category: 'ride',
    name: '摩托艇拖曳伞',
    description: '快艇出港慢慢把滑翔伞拉上高空，开到外海远远地兜一趟，再把伞缓缓收回艇尾停回码头。',
    buildCost: 560,
    refundRate: 0.8,
    footprint: { width: 4, height: 3 },
    entranceOffset: { x: 1, y: 3 },
    capacity: 2,
    cycleDurationSeconds: 70,
    ticketPrice: 26,
    excitement: 72,
    scenery: 80,
    familyFriendly: 50,
    unlockLevel: 3,
    modelKey: 'parasail-tow-low-poly',
    waterfront: {
      maxPierLength: 34,
      dockReach: 5,
      // 跑道形大圈只往 -X 一侧绕，所以横向不对称；2026-09-28 加大，伞要飞得够久。
      lane: { length: 40, minX: -20, maxX: 3 },
      excursion: { offsetMin: 22, offsetMax: 58, bandInner: 13, bandOuter: 6, maxSweep: 1.1 },
    },
  },
  seaplane: {
    id: 'seaplane',
    type: 'seaplane',
    category: 'ride',
    name: '潟湖水上飞机',
    description: '在码头外的水面滑跑起飞，绕整座孤峰飞一圈看礁环与潟湖，再落回水面滑到岸边。',
    buildCost: 950,
    refundRate: 0.8,
    footprint: { width: 4, height: 4 },
    entranceOffset: { x: 1, y: 4 },
    capacity: 6,
    cycleDurationSeconds: 34,
    ticketPrice: 28,
    excitement: 74,
    scenery: 92,
    familyFriendly: 62,
    unlockLevel: 5,
    modelKey: 'seaplane-dock-low-poly',
    flightRange: 56,
    waterfront: {
      maxPierLength: 36,
      dockReach: 5,
      lane: { length: 34, minX: -3.5, maxX: 3.5 },
    },
  },
} as const satisfies Record<string, FacilityDefinition>

export type WaterFacilityId = keyof typeof WATER_FACILITY_DEFINITIONS
export const WATER_FACILITY_IDS = Object.keys(WATER_FACILITY_DEFINITIONS) as WaterFacilityId[]
