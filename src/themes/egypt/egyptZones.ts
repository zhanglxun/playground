import type { FacilitySkinOverride, ZonePack } from '../types'

export const EGYPT_ZONES = [
  {
    id: 'pyramid-exploration',
    name: '古埃及探险区',
    icon: '🐫',
    scope: 'egypt',
    palette: 'sand-lapis',
    groundPavingKey: 'sand',
    decorations: [
      'obelisk',
      'mini-sphinx-statue',
      'palm-oasis-cluster',
      'camel-statue',
      'hieroglyph-stele',
    ],
    facilitySkins: ['desert-observation-tower'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
  {
    id: 'market-oasis',
    name: '集市绿洲区',
    icon: '🏺',
    scope: 'egypt',
    palette: 'terracotta-camel',
    groundPavingKey: 'woven-rug',
    decorations: ['market-tent', 'well', 'camel-post', 'spice-stall', 'stacked-jars'],
    facilitySkins: ['market-carousel'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
] as const satisfies readonly ZonePack[]

export const EGYPT_FACILITY_SKINS = {
  'desert-observation-tower': {
    id: 'desert-observation-tower',
    baseFacilityType: 'observation-tower',
    zonePackId: 'pyramid-exploration',
    name: '沙漠观景塔',
    modelKey: 'observation-tower-low-poly',
    palette: 'sand-lapis',
  },
  'market-carousel': {
    id: 'market-carousel',
    baseFacilityType: 'carousel',
    zonePackId: 'market-oasis',
    name: '集市骆驼旋转木马',
    modelKey: 'carousel-low-poly',
    palette: 'terracotta-camel',
  },
} as const satisfies Record<string, FacilitySkinOverride>
