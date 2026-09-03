import type { FacilityDefinition } from '../domain/facilities/Facility'
import { M3_FACILITY_DEFINITIONS } from './m3Facilities'

const M1_FACILITY_DEFINITIONS = {
  carousel: {
    id: 'carousel',
    type: 'carousel',
    category: 'ride',
    name: '欢乐旋转木马',
    description: '适合小朋友和家庭游客的第一座游乐设施。',
    buildCost: 100,
    refundRate: 0.8,
    footprint: { width: 4, height: 4 },
    entranceOffset: { x: 1, y: 4 },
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
    entranceOffset: { x: 0, y: 1 },
    capacity: 2,
    cycleDurationSeconds: 12,
    ticketPrice: 0,
    excitement: 0,
    scenery: 5,
    familyFriendly: 85,
    unlockLevel: 1,
    modelKey: 'bench-colorful-low-poly',
  },
  'ice-cream-shop': {
    id: 'ice-cream-shop',
    type: 'ice-cream-shop',
    category: 'shop',
    name: '港湾冰淇淋店',
    description: '售卖清凉甜筒，帮助饥饿的游客恢复心情。',
    buildCost: 80,
    refundRate: 0.8,
    footprint: { width: 2, height: 2 },
    entranceOffset: { x: 0, y: 2 },
    capacity: 2,
    cycleDurationSeconds: 4,
    ticketPrice: 6,
    excitement: 5,
    scenery: 10,
    familyFriendly: 95,
    unlockLevel: 1,
    modelKey: 'ice-cream-kiosk-low-poly',
  },
  toilet: {
    id: 'toilet',
    type: 'toilet',
    category: 'public-facility',
    name: '考拉洗手间',
    description: '干净明亮的公共洗手间。',
    buildCost: 100,
    refundRate: 0.8,
    footprint: { width: 2, height: 2 },
    entranceOffset: { x: 0, y: 2 },
    capacity: 2,
    cycleDurationSeconds: 6,
    ticketPrice: 0,
    excitement: 0,
    scenery: 0,
    familyFriendly: 90,
    unlockLevel: 1,
    modelKey: 'toilet-koala-low-poly',
  },
  'trash-bin': {
    id: 'trash-bin',
    type: 'trash-bin',
    category: 'public-facility',
    name: '环保垃圾桶',
    description: '保持道路和游乐区域干净整洁。',
    buildCost: 10,
    refundRate: 0.8,
    footprint: { width: 1, height: 1 },
    entranceOffset: { x: 0, y: 1 },
    capacity: 0,
    cycleDurationSeconds: 0,
    ticketPrice: 0,
    excitement: 0,
    scenery: 2,
    familyFriendly: 90,
    unlockLevel: 1,
    modelKey: 'trash-bin-low-poly',
  },
  'clock-tower': {
    id: 'clock-tower',
    type: 'clock-tower',
    category: 'public-facility',
    name: '广场钟楼',
    description: '园区广场的报时钟楼，四面钟盘入夜后会亮起，是全园的方位地标。',
    buildCost: 220,
    refundRate: 0.8,
    footprint: { width: 2, height: 2 },
    entranceOffset: { x: 0, y: 2 },
    capacity: 0,
    cycleDurationSeconds: 0,
    ticketPrice: 0,
    excitement: 0,
    // The tallest thing a player can build outside the big rides, and the
    // only one meant to be seen from across the park — priced and scored as
    // a landmark rather than as amenity plumbing.
    scenery: 30,
    familyFriendly: 60,
    unlockLevel: 1,
    modelKey: 'clock-tower-low-poly',
  },
  'cottage-cluster': {
    id: 'cottage-cluster',
    type: 'cottage-cluster',
    category: 'public-facility',
    name: '彩色小屋',
    description: '四栋彩色尖顶小屋和几株小树组成的街角，每建一处配色都不一样。',
    buildCost: 260,
    refundRate: 0.8,
    // Was 3×2 — read as a toy next to the Egypt village landmarks it's meant
    // to echo (`努比亚河西村落` in createEgyptWorld.ts). Bumped to 4×3 to give
    // the row room to actually look like a street rather than a diorama.
    footprint: { width: 4, height: 3 },
    entranceOffset: { x: 2, y: 3 },
    capacity: 0,
    cycleDurationSeconds: 0,
    ticketPrice: 0,
    excitement: 0,
    // Pure scenery: it exists to break up empty ground along a path, which
    // 建模视觉升级实施计划 §10 lists as a product-review failure ("没有连续
    // 大面积空草地").
    scenery: 40,
    familyFriendly: 70,
    unlockLevel: 1,
    modelKey: 'cottage-cluster-low-poly',
  },
  'oasis-rest-stop': {
    id: 'oasis-rest-stop',
    type: 'oasis-rest-stop',
    category: 'public-facility',
    name: '树荫驿站',
    description: '树荫与遮阳篷围出的纳凉点，供游客多停留一会儿。',
    buildCost: 60,
    refundRate: 0.8,
    footprint: { width: 2, height: 2 },
    entranceOffset: { x: 0, y: 2 },
    capacity: 3,
    cycleDurationSeconds: 14,
    ticketPrice: 0,
    excitement: 0,
    scenery: 18,
    familyFriendly: 90,
    unlockLevel: 1,
    modelKey: 'oasis-rest-stop-low-poly',
  },
} as const satisfies Record<
  | 'carousel'
  | 'bench'
  | 'ice-cream-shop'
  | 'toilet'
  | 'trash-bin'
  | 'oasis-rest-stop'
  | 'clock-tower'
  | 'cottage-cluster',
  FacilityDefinition
>

export const FACILITY_DEFINITIONS = {
  ...M1_FACILITY_DEFINITIONS,
  ...M3_FACILITY_DEFINITIONS,
} as const satisfies Record<string, FacilityDefinition>

export type AvailableFacilityDefinitionId = keyof typeof FACILITY_DEFINITIONS

export function getFacilityDefinition(id: AvailableFacilityDefinitionId): FacilityDefinition {
  return FACILITY_DEFINITIONS[id]
}
