import type { FacilitySkinOverride, ZonePack } from '../types'

export const SYDNEY_ZONES = [
  {
    id: 'harbour-ocean',
    name: '海港海洋区',
    icon: '⚓',
    scope: 'sydney',
    palette: 'navy-white',
    groundPavingKey: 'wood-boardwalk',
    decorations: [
      'mini-lighthouse',
      'anchor-sculpture',
      'dolphin-fountain',
      'shell-bench',
      'mooring-bollard-cluster',
      'fishing-net-rack',
      'telescope-viewpoint',
      'harbour-master-hut',
      'promenade-shelter',
      'boardwalk-railing',
    ],
    facilitySkins: ['ocean-ferris-wheel'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
  {
    id: 'australian-bush',
    name: '澳洲丛林区',
    icon: '🐨',
    scope: 'sydney',
    palette: 'terracotta-eucalyptus',
    groundPavingKey: 'red-dirt',
    decorations: [
      'koala-tree-hug',
      'kangaroo-fence',
      'eucalyptus-grove',
      'bark-hut',
      'picnic-shade-sail',
    ],
    facilitySkins: ['jungle-carousel'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
] as const satisfies readonly ZonePack[]

export const SYDNEY_FACILITY_SKINS = {
  'ocean-ferris-wheel': {
    id: 'ocean-ferris-wheel',
    baseFacilityType: 'ferris-wheel',
    zonePackId: 'harbour-ocean',
    name: '海洋主题摩天轮',
    modelKey: 'ferris-wheel-harbour-low-poly',
    palette: 'navy-white',
  },
  'jungle-carousel': {
    id: 'jungle-carousel',
    baseFacilityType: 'carousel',
    zonePackId: 'australian-bush',
    name: '丛林旋转木马',
    modelKey: 'carousel-low-poly',
    palette: 'terracotta-eucalyptus',
  },
} as const satisfies Record<string, FacilitySkinOverride>
