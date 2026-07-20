import type { FacilityDefinition } from '../domain/facilities/Facility'

export const FACILITY_DEFINITIONS = {
  carousel: {
    id: 'carousel',
    type: 'carousel',
    category: 'ride',
    name: '欢乐旋转木马',
    description: '适合小朋友和家庭游客的第一座游乐设施。',
    buildCost: 100,
    refundRate: 0.8,
    footprint: { width: 4, height: 4 },
    capacity: 8,
    cycleDurationSeconds: 20,
    ticketPrice: 8,
    excitement: 25,
    scenery: 20,
    familyFriendly: 95,
    unlockLevel: 1,
    modelKey: 'carousel-low-poly',
  },
  bench: {
    id: 'bench',
    type: 'bench',
    category: 'public-facility',
    name: '彩色长椅',
    description: '让两位疲惫的游客坐下休息。',
    buildCost: 20,
    refundRate: 0.8,
    footprint: { width: 2, height: 1 },
    capacity: 2,
    cycleDurationSeconds: 12,
    ticketPrice: 0,
    excitement: 0,
    scenery: 5,
    familyFriendly: 85,
    unlockLevel: 1,
    modelKey: 'bench-colorful-low-poly',
  },
} as const satisfies Record<'carousel' | 'bench', FacilityDefinition>

export type AvailableFacilityDefinitionId = keyof typeof FACILITY_DEFINITIONS

export function getFacilityDefinition(id: AvailableFacilityDefinitionId): FacilityDefinition {
  return FACILITY_DEFINITIONS[id]
}
