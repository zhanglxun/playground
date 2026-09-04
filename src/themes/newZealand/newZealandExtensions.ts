import type { ThemeExtensionDefinition } from '../types'

export const NEW_ZEALAND_EXTENSIONS = [
  {
    id: 'south-island-sheep-flock',
    name: '南岛美利奴绵羊群',
    kind: 'animal-population',
    speciesId: 'merino-sheep',
    habitatElementId: 'south-island-pasture',
    habitatDecorationId: 'paddock-fence',
    minimumHabitatCells: 4,
    initialCount: 6,
    maximumCount: 14,
    movementRadius: 5,
    visitorAppeal: 10,
  },
  {
    id: 'south-island-dairy-herd',
    name: '南岛奶牛群',
    kind: 'animal-population',
    speciesId: 'dairy-cow',
    habitatElementId: 'south-island-pasture',
    habitatDecorationId: 'paddock-fence',
    minimumHabitatCells: 6,
    initialCount: 3,
    maximumCount: 7,
    movementRadius: 4,
    visitorAppeal: 8,
  },
  {
    id: 'waitomo-glowworms',
    name: '怀托摩萤火虫群',
    kind: 'animal-population',
    speciesId: 'glowworm',
    habitatElementId: 'waitomo-glowworm-grotto',
    initialCount: 24,
    maximumCount: 40,
    movementRadius: 3.5,
    visitorAppeal: 9,
  },
  {
    id: 'new-zealand-eco-season',
    name: '南北岛生态季节',
    kind: 'environmental-modifier',
    modifier: 'eco-season',
    targetElementIds: ['south-island-pasture', 'north-island-fern-forest'],
    intensity: 0.85,
  },
  // NOTE: This theme intentionally does NOT declare any `exploration-site`
  // extensions. It used to declare two (Tekapo starlight + Waitomo cave),
  // but nothing in the UI/input layer ever calls
  // `Game.discoverExplorationSite()` for them, so the 🧩 collection tab
  // showed two tasks players could see but never complete. Removed per
  // docs/planning/milestones/M9-新西兰新城市规划.md §11 R-1, option (a).
  // `ExplorationSiteSystem` / `generateExplorationCollectionTasks` remain
  // generic engine capabilities for a future theme that adds a real
  // discovery interaction entry point.
] as const satisfies readonly ThemeExtensionDefinition[]
