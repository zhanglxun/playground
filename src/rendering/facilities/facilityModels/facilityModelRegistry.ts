import { BENCH_FACILITY_MODELS } from './benchModel'
import { CAROUSEL_FACILITY_MODELS } from './carouselModel'
import { HOT_AIR_BALLOON_FACILITY_MODELS } from './hotAirBalloonModel'
import { TRASH_BIN_FACILITY_MODELS } from './trashBinModel'
import { TOILET_FACILITY_MODELS } from './toiletModel'
import { PARAGLIDING_FACILITY_MODELS } from './paraglidingModel'
import { OBSERVATION_TOWER_FACILITY_MODELS } from './observationTowerModel'
import { ICE_CREAM_SHOP_FACILITY_MODELS } from './iceCreamShopModel'
import { OASIS_REST_STOP_FACILITY_MODELS } from './oasisRestStopModel'
import { WATER_RIDE_FACILITY_MODELS } from './waterRideModel'
import { DROP_TOWER_FACILITY_MODELS } from './dropTowerModel'
import { HARBOUR_CAFE_FACILITY_MODELS } from './harbourCafeModel'
import type { FacilityModelBuilder } from './facilityModelTypes'

/**
 * `modelKey` → builder, the facility-side counterpart of
 * `DECORATION_MODEL_REGISTRY`.
 *
 * Complete as of L2 phase two: all twelve former inline builders of
 * `PlacedFacilityRenderer` now live here, and the inline `if/else` fallback
 * chain is gone. Each theme's models are merged in explicitly (no
 * side-effect self-registration) so it is always clear from this one file
 * which models exist and where they come from.
 *
 * The two M3 large rides (`ferris-wheel-harbour-low-poly`,
 * `harbour-coaster-fixed-track-low-poly`) are deliberately absent: they
 * predate the registry, already live in `m3/LargeRideModels.ts` in an
 * equivalent shape, and drive their own per-frame update, so
 * `PlacedFacilityRenderer` resolves them through `createM3LargeRideModel`
 * instead. `facilityModelRegistry.test.ts` asserts that they are the *only*
 * two outside this table — with the fallback chain gone, a facility that
 * resolves to neither would render as nothing, silently.
 */
export const FACILITY_MODEL_REGISTRY: Record<string, FacilityModelBuilder> = {
  ...TRASH_BIN_FACILITY_MODELS,
  ...BENCH_FACILITY_MODELS,
  ...CAROUSEL_FACILITY_MODELS,
  ...HOT_AIR_BALLOON_FACILITY_MODELS,
  ...TOILET_FACILITY_MODELS,
  ...PARAGLIDING_FACILITY_MODELS,
  ...OBSERVATION_TOWER_FACILITY_MODELS,
  ...ICE_CREAM_SHOP_FACILITY_MODELS,
  ...OASIS_REST_STOP_FACILITY_MODELS,
  ...WATER_RIDE_FACILITY_MODELS,
  ...DROP_TOWER_FACILITY_MODELS,
  ...HARBOUR_CAFE_FACILITY_MODELS,
}
