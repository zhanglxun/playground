import type { VehicleForm } from '../toyCatalog'
import { AUTOBOT_CARS } from './autobotCars'
import { AUTOBOT_HEROES } from './autobotHeroes'
import { DINOBOTS } from './dinobots'
import { MOVIE_AND_TRIPLE_CHANGERS } from './movieAndTripleChangers'
import { SEEKERS_AND_SHOCKWAVE } from './seekersAndShockwave'
import type { CustomRobotSpec, RobotGroupBundle, VehicleFormBuilder } from './types'

const BUNDLES: readonly RobotGroupBundle[] = [
  SEEKERS_AND_SHOCKWAVE,
  MOVIE_AND_TRIPLE_CHANGERS,
  AUTOBOT_CARS,
  DINOBOTS,
  AUTOBOT_HEROES,
]

export const CUSTOM_ROBOTS: Readonly<Record<string, CustomRobotSpec>> = Object.assign(
  {},
  ...BUNDLES.map((bundle) => bundle.robots),
)

export const CUSTOM_VEHICLES: Partial<Record<VehicleForm, VehicleFormBuilder>> = Object.assign(
  {},
  ...BUNDLES.map((bundle) => bundle.vehicles),
)
