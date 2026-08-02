import type { FacilitySkinOverride, ZonePack } from '../types'

export const NEW_ZEALAND_ZONES = [
  {
    id: 'pastoral-pasture',
    name: '田园牧场区',
    icon: '🐑',
    scope: 'new-zealand',
    palette: 'pasture-green',
    groundPavingKey: 'wildflower-meadow',
    decorations: [
      'windmill',
      'hay-bale',
      'paddock-fence',
      'sheepdog-statue',
      'milk-churn-cart',
      'tekapo-observatory',
    ],
    facilitySkins: ['pasture-carousel', 'windmill-observation-tower'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
  {
    id: 'fern-forest',
    name: '精灵森林区',
    icon: '🧚',
    scope: 'new-zealand',
    palette: 'forest-glow',
    groundPavingKey: 'moss-steps',
    decorations: [
      'glowing-mushroom-cluster',
      'silver-fern-cluster',
      'fairy-hut',
      'misty-pool',
      'wish-bells',
    ],
    facilitySkins: ['fern-forest-ferris-wheel', 'mushroom-drop-tower'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
] as const satisfies readonly ZonePack[]

export const NEW_ZEALAND_FACILITY_SKINS = {
  'pasture-carousel': {
    id: 'pasture-carousel',
    baseFacilityType: 'carousel',
    zonePackId: 'pastoral-pasture',
    name: '羊毛卷旋转木马',
    modelKey: 'carousel-low-poly',
    palette: 'pasture-green',
  },
  'windmill-observation-tower': {
    id: 'windmill-observation-tower',
    baseFacilityType: 'observation-tower',
    zonePackId: 'pastoral-pasture',
    name: '风车观景塔',
    modelKey: 'observation-tower-low-poly',
    palette: 'pasture-green',
  },
  'fern-forest-ferris-wheel': {
    id: 'fern-forest-ferris-wheel',
    baseFacilityType: 'ferris-wheel',
    zonePackId: 'fern-forest',
    name: '精灵森林摩天轮',
    modelKey: 'ferris-wheel-harbour-low-poly',
    palette: 'forest-glow',
  },
  'mushroom-drop-tower': {
    id: 'mushroom-drop-tower',
    baseFacilityType: 'drop-tower',
    zonePackId: 'fern-forest',
    name: '蘑菇云霄塔',
    modelKey: 'drop-tower-low-poly',
    palette: 'forest-glow',
  },
} as const satisfies Record<string, FacilitySkinOverride>
