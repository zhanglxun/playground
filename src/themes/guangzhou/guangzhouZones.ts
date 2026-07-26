import type { FacilitySkinOverride, ZonePack } from '../types'

export const GUANGZHOU_ZONES = [
  {
    id: 'lingnan-water-town',
    name: '岭南水乡区',
    icon: '🏮',
    scope: 'guangzhou',
    palette: 'grey-brick-vermillion',
    groundPavingKey: 'grey-brick',
    decorations: [
      'arcade-facade',
      'lychee-tree',
      'koi-pond',
      'dragon-boat-display-stand',
      'stone-arch-bridge',
      'brick-planter',
    ],
    facilitySkins: ['water-town-ice-cream-kiosk'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
  {
    id: 'lion-dance-playground',
    name: '醒狮童趣区',
    icon: '🦁',
    scope: 'guangzhou',
    palette: 'red-gold',
    groundPavingKey: 'red-gold-tile',
    decorations: [
      'lion-dance-head',
      'lantern-string',
      'lion-dance-drum',
      'kapok-flowerbed',
      'red-gold-gate',
      'paper-cut-ornament',
    ],
    facilitySkins: ['lion-dance-carousel'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
] as const satisfies readonly ZonePack[]

export const GUANGZHOU_FACILITY_SKINS = {
  'water-town-ice-cream-kiosk': {
    id: 'water-town-ice-cream-kiosk',
    baseFacilityType: 'ice-cream-shop',
    zonePackId: 'lingnan-water-town',
    name: '水乡雪糕亭',
    modelKey: 'ice-cream-kiosk-low-poly',
    palette: 'grey-brick-vermillion',
  },
  'lion-dance-carousel': {
    id: 'lion-dance-carousel',
    baseFacilityType: 'carousel',
    zonePackId: 'lion-dance-playground',
    name: '醒狮旋转木马',
    modelKey: 'carousel-low-poly',
    palette: 'red-gold',
  },
} as const satisfies Record<string, FacilitySkinOverride>
