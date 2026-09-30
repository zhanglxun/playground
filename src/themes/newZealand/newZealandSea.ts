import { CELL_SIZE, MAP_HEIGHT, MAP_WIDTH, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'
import { isNorthIslandLand, isSouthIslandLand } from './newZealandTerrain'
import {
  type CoastField,
  type CoastSea,
  coastSeaBedColour,
  coastShelfDepth,
  createCoastField,
  createCoastSea,
} from '../shared/coastSea'

/**
 * The sea, built the way Jade Peak's is: abyss, seabed, translucent surface and
 * two bands of surf, all driven by distance to the coast. The layers themselves
 * live in `shared/coastSea.ts`; this file only says where New Zealand's land is
 * and passes the numbers the sea was tuned with.
 *
 * It used to be one opaque box, two flat extruded rings for "beach" and "shallows"
 * and nine ring-shaped foam decals: the water was a colour, and the coast was an
 * outline.
 *
 * Every mesh is locked bit for bit by `newZealandSeaFingerprint.test.ts`.
 */

/** One sample per world unit, with this much open sea round the map. */
const PAD = 60

/** Distance beyond which the sea is simply the abyss. */
export const SEA_SHELF_END = 44
/** The beach: from the land edge to the waterline. */
export const SEA_BEACH_WIDTH = 6

let coastField: CoastField | undefined

function newZealandCoastField(): CoastField {
  coastField ??= createCoastField({
    // Land is the 2-unit cell grid; the field's blur rounds off its staircase.
    isLand: (worldX, worldZ) => {
      const cellX = Math.floor((worldX - ORIGIN_WORLD_X) / CELL_SIZE)
      const cellY = Math.floor((worldZ - ORIGIN_WORLD_Z) / CELL_SIZE)
      return isNorthIslandLand(cellX, cellY) || isSouthIslandLand(cellX, cellY)
    },
    x0: ORIGIN_WORLD_X - PAD,
    z0: ORIGIN_WORLD_Z - PAD,
    width: MAP_WIDTH * CELL_SIZE + PAD * 2,
    height: MAP_HEIGHT * CELL_SIZE + PAD * 2,
    step: 1,
    blurUntil: SEA_SHELF_END + 8,
  })
  return coastField
}

/** Distance from `(x, z)` to the coast in world units; 0 on land. */
export function coastDistanceAt(worldX: number, worldZ: number): number {
  return newZealandCoastField().distanceAt(worldX, worldZ)
}

/** Water depth below the surface at a given distance from the coast. Negative on the dry beach. */
export function seaDepthAt(distance: number, dryBeachTop: number): number {
  return coastShelfDepth(distance, dryBeachTop, SEA_BEACH_WIDTH, SEA_SHELF_END, 15)
}

/** Bed colour by depth, with a little patchy variation so the shelf is not a clean gradient. */
export const seaBedColour = coastSeaBedColour

export interface SeaOptions {
  groundY: number
  /** Height of the water surface. */
  waterY: number
}

export type Sea = CoastSea

export function createSea(options: SeaOptions): Sea {
  return createCoastSea({
    id: 'nz',
    groundY: options.groundY,
    waterY: options.waterY,
    field: newZealandCoastField(),
    // The country is 600 long, so ripples fade over a much larger radius than a
    // single island's: centred on the middle of the map, not the origin.
    centre: { x: 30, z: 0 },
    waveFade: [300, 620],
    surfaceEdge: [1500, 2300],
    shelfEnd: SEA_SHELF_END,
    beachWidth: SEA_BEACH_WIDTH,
    bedGrid: 3,
    depthAt: seaDepthAt,
    bedColour: seaBedColour,
    abyssDepth: 10.6,
    abyssColour: 0x2a7a96,
    surfaceColour: 0x3a9fb4,
    planeSize: 5200,
    surf: [
      { near: 2, far: 19, strength: 1, patchy: false },
      { near: 19, far: 35, strength: 0.8, patchy: true },
    ],
  })
}
