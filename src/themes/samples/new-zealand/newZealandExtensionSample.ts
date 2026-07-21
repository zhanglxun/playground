import type { ThemeExtensionDefinition, ThemeSceneDefinition } from '../../types'

export const NEW_ZEALAND_EXTENSION_SCENE_SAMPLE = {
  landmarks: [
    {
      id: 'aoraki-viewpoint',
      name: '奥拉基雪山观景点',
      kind: 'natural',
      worldPosition: [0, 0, -38],
    },
  ],
  ambientElements: [
    { id: 'south-island-pasture', name: '南岛牧场', kind: 'vegetation' },
    { id: 'alpine-discovery-trail', name: '高山探索步道', kind: 'promenade' },
  ],
  protectedZones: [],
} as const satisfies ThemeSceneDefinition

export const NEW_ZEALAND_EXTENSION_SAMPLE = [
  {
    id: 'south-island-sheep-flock',
    name: '南岛绵羊群',
    kind: 'animal-population',
    speciesId: 'merino-sheep',
    habitatElementId: 'south-island-pasture',
    initialCount: 12,
    maximumCount: 28,
    movementRadius: 18,
    visitorAppeal: 35,
  },
  {
    id: 'pasture-season-cycle',
    name: '牧场生态季节',
    kind: 'environmental-modifier',
    modifier: 'eco-season',
    targetElementIds: ['south-island-pasture', 'alpine-discovery-trail'],
    durationSeconds: 180,
    intensity: 0.65,
  },
  {
    id: 'alpine-nature-discovery',
    name: '高山自然探索',
    kind: 'exploration-site',
    siteElementId: 'alpine-discovery-trail',
    discoveries: [
      { id: 'silver-fern', label: '发现银蕨' },
      { id: 'kea-trace', label: '找到啄羊鹦鹉活动痕迹' },
    ],
  },
] as const satisfies readonly ThemeExtensionDefinition[]
