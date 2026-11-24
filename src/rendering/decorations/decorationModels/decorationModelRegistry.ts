import { CARNIVAL_STREETSCAPE_MODELS } from './carnivalStreetscapeModels'
import * as THREE from 'three'

import { ATOLL_BAY_RESORT_DECORATION_MODELS } from './atollBayResortModels'
import { ATOLL_CORAL_DECORATION_MODELS } from './atollCoralModels'
import { GUANGZHOU_LION_DANCE_DECORATION_MODELS } from './guangzhouLionDanceModels'
import { EGYPT_EXPLORATION_DECORATION_MODELS } from './egyptExplorationModels'
import { EGYPT_MARKET_OASIS_DECORATION_MODELS } from './egyptMarketOasisModels'
import { GUANGZHOU_WATER_TOWN_DECORATION_MODELS } from './guangzhouWaterTownModels'
import { GLACIER_AURORA_DECORATION_MODELS } from './glacierAuroraModels'
import { NEW_ZEALAND_FOREST_DECORATION_MODELS } from './newZealandForestModels'
import { NEW_ZEALAND_PASTURE_DECORATION_MODELS } from './newZealandPastureModels'
import { SYDNEY_BUSH_DECORATION_MODELS } from './sydneyBushModels'
import { SYDNEY_HARBOUR_DECORATION_MODELS } from './sydneyHarbourModels'
import { SYDNEY_HARBOUR_KIT_MODELS } from '../../../themes/sydney/harbourKit/harbourKitModels'

/**
 * A decoration model instance built by a registry builder. `update` is
 * optional — only decorations flagged `animated`/`nightGlow` on their
 * `DecorationDefinition` need one; static decorations omit it.
 */
export interface DecorationModelInstance {
  readonly group: THREE.Group
  dispose(): void
  /** `daylight` is 0 at deep night, 1 at noon — see `WeatherState.daylight`. */
  update?(elapsedGameSeconds: number, daylight: number): void
}

export type DecorationModelBuilder = () => DecorationModelInstance

/**
 * modelKey -> builder. Each theme's decoration model file (e.g.
 * `sydneyHarbourModels.ts`) exports its own `Record<string, DecorationModelBuilder>`,
 * merged in here explicitly (no side-effect self-registration) so it's always
 * clear from this one file which models exist and where they come from.
 *
 * `PlacedDecorationRenderer` checks this registry first; a `modelKey` not
 * found here falls back to the legacy inline chain in
 * `PlacedDecorationRenderer.create()` (currently Paris's original 8
 * decorations only).
 */
export const DECORATION_MODEL_REGISTRY: Record<string, DecorationModelBuilder> = {
  ...CARNIVAL_STREETSCAPE_MODELS,
  ...SYDNEY_HARBOUR_DECORATION_MODELS,
  ...SYDNEY_HARBOUR_KIT_MODELS,
  ...SYDNEY_BUSH_DECORATION_MODELS,
  ...GUANGZHOU_WATER_TOWN_DECORATION_MODELS,
  ...GUANGZHOU_LION_DANCE_DECORATION_MODELS,
  ...EGYPT_EXPLORATION_DECORATION_MODELS,
  ...EGYPT_MARKET_OASIS_DECORATION_MODELS,
  ...NEW_ZEALAND_PASTURE_DECORATION_MODELS,
  ...NEW_ZEALAND_FOREST_DECORATION_MODELS,
  ...ATOLL_CORAL_DECORATION_MODELS,
  ...ATOLL_BAY_RESORT_DECORATION_MODELS,
  ...GLACIER_AURORA_DECORATION_MODELS,
}
