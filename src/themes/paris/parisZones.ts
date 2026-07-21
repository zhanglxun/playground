import type { FacilitySkinOverride, ZonePack } from '../types'

export const PARIS_ZONES = [
  {
    id: 'art-garden',
    name: '艺术花园',
    icon: '🎨',
    scope: 'paris',
    palette: 'limestone-gold',
    groundPavingKey: 'light-gravel',
    decorations: ['artist-easel', 'trimmed-shrub', 'garden-fountain', 'french-flowerbed'],
    facilitySkins: ['art-carousel'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
  {
    id: 'seine-riverside',
    name: '塞纳河畔',
    icon: '☕',
    scope: 'paris',
    palette: 'seine-cafe',
    groundPavingKey: 'cobblestone',
    decorations: ['cafe-table', 'green-bookstall', 'iron-streetlamp', 'riverside-flowerbox'],
    facilitySkins: ['riverside-wheel'],
    unlock: { requiredHappyStars: 1 },
    zoneDetection: { minCount: 3, adjacency: 8 },
  },
] as const satisfies readonly ZonePack[]

export const PARIS_FACILITY_SKINS = {
  'art-carousel': {
    id: 'art-carousel',
    baseFacilityType: 'carousel',
    zonePackId: 'art-garden',
    name: '巴黎艺术旋转木马',
    modelKey: 'carousel-low-poly',
    palette: 'limestone-gold',
  },
  'riverside-wheel': {
    id: 'riverside-wheel',
    baseFacilityType: 'ferris-wheel',
    zonePackId: 'seine-riverside',
    name: '河畔观景摩天轮',
    modelKey: 'ferris-wheel-harbour-low-poly',
    palette: 'seine-cafe',
  },
} as const satisfies Record<string, FacilitySkinOverride>
