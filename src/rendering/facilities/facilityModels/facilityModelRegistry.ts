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
 * Populated one facility at a time (see
 * docs/planning/L2-设施模型注册表化-实施计划.md §5). A `modelKey` not found
 * here falls back to the inline `if/else` chain in
 * `PlacedFacilityRenderer.createRendered()`, exactly as
 * `PlacedDecorationRenderer` still falls back for Paris's original eight
 * decorations. That fallback is what lets the 12 inline builders migrate
 * individually with every step staying green; it gets deleted once the
 * registry is complete.
 *
 * The two M3 large rides (`ferris-wheel-harbour-low-poly`,
 * `harbour-coaster-fixed-track-low-poly`) are deliberately absent: they
 * already live in `m3/LargeRideModels.ts` in an equivalent shape and are
 * resolved through `createM3LargeRideModel` instead.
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
