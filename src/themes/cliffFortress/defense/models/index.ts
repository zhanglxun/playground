import { createWreckage } from './wreckage'
import { autocannon, howitzer, torpedo } from './tierBranches'
import { horn, commandpost, opscenter, jammer, obsballoon, airstrip, helipad, ourbiplane, ourheli, gunheli, seabomber, rocketboat, jamship, submarine } from './modernForces'
import { guardboat, gunsloop, torpedoboat, militia, musketeers, mgsquad, workshop, engineers, sappercamp, SOLDIERS } from './mobileForces'
import { firearrow, naphtha, hotshot, incendiary, stakes, chain, mine, smartmine, ram, sapper, smokeboat } from './fireObstacles'
import { kite, bomballoon, bombketch, volley, barrage } from './airRemote'
import { createEraMothership } from './motherships'
import { createPirateCrew } from './crew'
import { createEscort } from './escorts'
import { createTierModel } from './tiers'
import * as THREE from 'three'
import { createTowerModel } from './towers'
import { createBoatModel } from './boats'
import { createPolyforkLandingCraft } from './polyforkLandingCraft'
import { createFireshipModel } from './fireship'
import { createPatrolBoat, LOGISTICS_UNIT_BUILDERS } from './logisticsUnits'
import { paint } from './legacy'
import type { BoatModel, TowerModel } from './contract'

export const TOWER_MODELS: Record<string, () => TowerModel> = {
  arrow: () => createTowerModel('arrow'),
  ballista: () => createTowerModel('ballista'),
  cannon: () => createTowerModel('cannon'),
  machinegun: () => createTowerModel('machinegun'),
}
export const BOAT_MODELS: Record<string, () => BoatModel> = {
  bombketch,
  ram, sapper, smokeboat, guardboat, gunsloop, torpedoboat, lander: createPolyforkLandingCraft, rocketboat, jamship, submarine,
  skiff: () => createBoatModel('skiff'),
  longboat: () => createBoatModel('longboat'),
  gunboat: () => createBoatModel('gunboat'),
  raider: () => createBoatModel('raider'),
  transport: () => createBoatModel('transport'),
  fireship: createFireshipModel,
  patrolboat: createPatrolBoat,
}
/** Fallbacks keep a newly registered gameplay id runnable before its geometry is delivered. */
export function getTowerModel(id: string): TowerModel {
  const build = Object.hasOwn(TOWER_MODELS, id) ? TOWER_MODELS[id] : undefined
  if (build) return build()
  return {
    levels: [1, 2, 3].map(() => ({
      base: paint(new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 0), 0x888888),
      head: paint(new THREE.BoxGeometry(2, 0.5, 0.5).translate(0.5, 0.25, 0), 0x999999),
      headY: 1,
      muzzle: [1.5, 0.25, 0],
      footprint: 1.5,
    })) as unknown as TowerModel['levels'],
  }
}
export function getBoatModel(id: string): BoatModel {
  const build = Object.hasOwn(BOAT_MODELS, id) ? BOAT_MODELS[id] : undefined
  if (build) return build()
  return {
    geometry: paint(new THREE.BoxGeometry(3, 1, 1), 0x888888),
    length: 3,
    width: 1,
    mast: [0, 1, 0],
    wakeAnchor: [-1.5, 0, 0],
  }
}

/** Independent factory until the combat renderer adopts the new contract. */
export { createMothershipModel as MOTHERSHIP_MODEL } from './mothership'

/** P0-Ca: a distinct factory for each upgrade tier; old registries stay available. */
export const TIER_MODELS: Record<import('./tiers').TierId | 'volley' | 'barrage' | 'firearrow' | 'naphtha' | 'hotshot' | 'incendiary' | 'militia' | 'musketeers' | 'mgsquad' | 'workshop' | 'engineers' | 'sappercamp' | 'horn' | 'commandpost' | 'opscenter' | 'jammer' | 'obsballoon' | 'airstrip' | 'helipad' | 'autocannon' | 'howitzer' | 'torpedo', () => import('./contract').TierModel> = {
  volley,
  barrage,
  autocannon, howitzer, torpedo,
  firearrow, naphtha, hotshot, incendiary, militia, musketeers, mgsquad, workshop, engineers, sappercamp, horn, commandpost, opscenter, jammer, obsballoon, airstrip, helipad,
  arrow: () => createTierModel('arrow'),
  repeater: () => createTierModel('repeater'),
  musket: () => createTierModel('musket'),
  machinegun: () => createTierModel('machinegun'),
  trebuchet: () => createTierModel('trebuchet'),
  bronze: () => createTierModel('bronze'),
  cannon: () => createTierModel('cannon'),
  rocket: () => createTierModel('rocket'),
  ballista: () => createTierModel('ballista'),
  mortar: () => createTierModel('mortar'),
  coastal: () => createTierModel('coastal'),
  asm: () => createTierModel('asm'),
  watch: () => createTierModel('watch'),
  flak: () => createTierModel('flak'),
  sam: () => createTierModel('sam'),
  beacon: () => createTierModel('beacon'),
  lamp: () => createTierModel('lamp'),
  signal: () => createTierModel('signal'),
  radar: () => createTierModel('radar'),
  palisade: () => createTierModel('palisade'),
  stonewall: () => createTierModel('stonewall'),
  bunker: () => createTierModel('bunker'),
  fortress: () => createTierModel('fortress'),
  shed: () => createTierModel('shed'),
  warehouse: () => createTierModel('warehouse'),
  logistics: () => createTierModel('logistics'),
  pier: () => createTierModel('pier'),
  shipyard: () => createTierModel('shipyard'),
  portoffice: () => createTierModel('portoffice'),
}

/** B0.1 era-specific assets. Animation and era selection are owned by the renderer. */
export const MOTHERSHIP_MODELS: Record<1 | 2 | 3, () => import('./contract').MothershipModel> = {
  1: () => createEraMothership(1),
  2: () => createEraMothership(2),
  3: () => createEraMothership(3),
}
export const PIRATE_CREW = createPirateCrew
/** Cc: ground units and salvage props. Patrol boats use BOAT_MODELS instead. */
export const UNIT_MODELS = { ...LOGISTICS_UNIT_BUILDERS, wreckage: createWreckage }
export const ESCORT_MODELS: Record<1 | 2 | 3, () => import('./contract').BoatModel> = {
  1: () => createEscort(1),
  2: () => createEscort(2),
  3: () => createEscort(3),
}

export const AIR_MODELS: Record<string, () => import('./contract').AirUnitModel> = { kite, bomballoon, ourbiplane, ourheli, gunheli, seabomber }
export const OBSTACLE_MODELS: Record<string, () => import('./contract').SeaObstacleModel> = { stakes, chain, mine, smartmine }
export const SOLDIER_MODELS: Record<string, () => import('./contract').CrewModel> = SOLDIERS
