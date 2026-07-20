import type { FacilityDefinition } from '../domain/facilities/Facility'

/**
 * M3 大型游乐设施定义。
 *
 * 该表刻意与基础设施表分离，运行时可在解锁系统完成后通过
 * `{ ...FACILITY_DEFINITIONS, ...M3_FACILITY_DEFINITIONS }` 合并注册。
 */
export const M3_FACILITY_DEFINITIONS = {
  'ferris-wheel': {
    id: 'ferris-wheel',
    type: 'ferris-wheel',
    category: 'ride',
    name: '悉尼港摩天轮',
    description: '缓缓升空俯瞰海港，适合全家一起乘坐。',
    buildCost: 420,
    refundRate: 0.8,
    footprint: { width: 6, height: 3 },
    entranceOffset: { x: 2, y: 3 },
    capacity: 12,
    cycleDurationSeconds: 34,
    ticketPrice: 14,
    excitement: 45,
    scenery: 80,
    familyFriendly: 90,
    unlockLevel: 2,
    modelKey: 'ferris-wheel-harbour-low-poly',
  },
  'roller-coaster': {
    id: 'roller-coaster',
    type: 'roller-coaster',
    category: 'ride',
    name: '海港冲浪过山车',
    description: '沿固定轨道翻越浪花坡道的家庭过山车。',
    buildCost: 750,
    refundRate: 0.8,
    footprint: { width: 8, height: 6 },
    entranceOffset: { x: 3, y: 6 },
    capacity: 8,
    cycleDurationSeconds: 28,
    ticketPrice: 18,
    excitement: 85,
    scenery: 55,
    familyFriendly: 68,
    unlockLevel: 3,
    modelKey: 'harbour-coaster-fixed-track-low-poly',
  },
} as const satisfies Record<'ferris-wheel' | 'roller-coaster', FacilityDefinition>

export type M3FacilityDefinitionId = keyof typeof M3_FACILITY_DEFINITIONS

export function getM3FacilityDefinition(id: M3FacilityDefinitionId): FacilityDefinition {
  return M3_FACILITY_DEFINITIONS[id]
}
