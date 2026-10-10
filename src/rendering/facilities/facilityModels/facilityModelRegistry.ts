import { CARNIVAL_FACILITY_MODELS } from './carnivalFacilityModels'
import { BENCH_FACILITY_MODELS } from './benchModel'
import { CAROUSEL_FACILITY_MODELS } from './carouselModel'
import { BIPLANE_RUNWAY_FACILITY_MODELS } from './biplaneRunwayModel'
import { GLACIER_HELICOPTER_FACILITY_MODELS } from './glacierHelicopterModel'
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
import { CLOCK_TOWER_FACILITY_MODELS } from './clockTowerModel'
import { COTTAGE_CLUSTER_FACILITY_MODELS } from './cottageClusterModel'
import { JET_SKI_DOCK_FACILITY_MODELS } from './jetSkiDockModel'
import { PARASAIL_TOW_FACILITY_MODELS } from './parasailTowModel'
import { SEAPLANE_DOCK_FACILITY_MODELS } from './seaplaneDockModel'
import { ALPINE_TRANSIT_FACILITY_MODELS } from './alpineTransitModels'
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
 *
 * ## 新增设施时的规矩（管理员 2026-09-01 拍板）
 *
 * **每一个新模型都走这张表**：写一个纯建造的 `FacilityModelBuilder`，动画用
 * `RideAnimation` 数据描述、交给共享的 `tickFacilityModel` 驱动。**不要再增加
 * 第三个自驱动闭包模型** —— m3 那两个是历史遗留，不是可以照抄的范式。这样做
 * 的好处是：往 `tickFacilityModel` 里加的任何公共行为（例如"故障时闪黄灯"），
 * 表里的模型全部自动获得，闭包模型则要逐个补写。
 *
 * 唯一的例外是某个动作确实无法用 `RideAnimation` 描述、必须写成闭包。那就必须
 * 登记到 docs/planning/milestones/L2-设施模型注册表化-实施计划.md §10 的例外表，写清为什么
 * ——好让日后维护的人知道这里有个特例，以及它存在的理由。
 */
export const FACILITY_MODEL_REGISTRY: Record<string, FacilityModelBuilder> = {
  ...CARNIVAL_FACILITY_MODELS,
  ...TRASH_BIN_FACILITY_MODELS,
  ...BENCH_FACILITY_MODELS,
  ...CAROUSEL_FACILITY_MODELS,
  ...HOT_AIR_BALLOON_FACILITY_MODELS,
  ...GLACIER_HELICOPTER_FACILITY_MODELS,
  ...BIPLANE_RUNWAY_FACILITY_MODELS,
  ...TOILET_FACILITY_MODELS,
  ...PARAGLIDING_FACILITY_MODELS,
  ...OBSERVATION_TOWER_FACILITY_MODELS,
  ...ICE_CREAM_SHOP_FACILITY_MODELS,
  ...OASIS_REST_STOP_FACILITY_MODELS,
  ...WATER_RIDE_FACILITY_MODELS,
  ...DROP_TOWER_FACILITY_MODELS,
  ...HARBOUR_CAFE_FACILITY_MODELS,
  ...CLOCK_TOWER_FACILITY_MODELS,
  ...COTTAGE_CLUSTER_FACILITY_MODELS,
  // 翡翠孤峰阶段 D：水上设施（岸上基座 + 码头 + 水面航道）。
  ...JET_SKI_DOCK_FACILITY_MODELS,
  ...PARASAIL_TOW_FACILITY_MODELS,
  ...SEAPLANE_DOCK_FACILITY_MODELS,
  // 金峰镜湖 S3：小火车与双峰索道（预置、按时刻表运行的观光交通）。
  ...ALPINE_TRANSIT_FACILITY_MODELS,
}
