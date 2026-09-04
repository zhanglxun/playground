import type { LargeRideModel } from '../m3/LargeRideModels'
import { createFacilityModelParts } from './facilityModelCtx'
import type { FacilityModelParts } from './facilityModelTypes'

/**
 * Presents a self-driving `LargeRideModel` through the `FacilityModelParts`
 * contract, so the model gallery can lay the ferris wheel and roller coaster
 * out beside every other facility.
 *
 * **This is not a pattern to copy.** The two M3 large rides are the only
 * models in the park that implement their own animation inside a closure
 * instead of describing it as `RideAnimation` data — see
 * docs/planning/milestones/L2-设施模型注册表化-实施计划.md §10 for the standing rule that
 * every new model must use the registry style. The adapter exists because
 * they predate the registry, not because the shape is worth repeating.
 *
 * The returned parts deliberately carry **no** geometries or materials: the
 * `LargeRideModel` owns and disposes its own resources. Callers must keep the
 * model itself and both drive (`model.update`) and release (`model.dispose`)
 * it alongside `tickFacilityModel` / `disposeFacilityModelParts` — exactly
 * what `PlacedFacilityRenderer.update()` and `removeRendered()` already do
 * for the in-game copies.
 */
export function wrapLargeRideModel(model: LargeRideModel, name: string): FacilityModelParts {
  const parts = createFacilityModelParts(name)
  parts.group.add(model.group)
  // `animatedRoot`/`animation` stay null: the motion lives in the model's own
  // update closure, so `tickFacilityModel` has nothing to drive here. The
  // follow target is still surfaced, so the gallery marks it like any other
  // ride.
  parts.followTarget = model.followTarget
  return parts
}
