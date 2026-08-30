/**
 * Pure, framework-free motion math for large-ride decorative animation.
 * Kept separate from PlacedFacilityRenderer so each ride's rhythm can be
 * unit tested without touching Three.js. See docs/design/specs/设施动效规范.md.
 */

export const DROP_TOWER_CYCLE_SECONDS = 6
export const OBSERVATION_TOWER_CYCLE_SECONDS = 10
export const WATER_RIDE_CYCLE_SECONDS = 14
export const HOT_AIR_BALLOON_CYCLE_SECONDS = 13

function cyclePhase(elapsedSeconds: number, cycleSeconds: number): number {
  return (((elapsedSeconds % cycleSeconds) + cycleSeconds) % cycleSeconds) / cycleSeconds
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2
}

function easeInCubic(x: number): number {
  return x ** 3
}

/**
 * Height fraction (0 = resting on the base, 1 = mast top) for the drop
 * tower gondola: slow climb, a suspenseful hold, a fast drop, a small
 * landing bounce, then a hold before the next cycle.
 */
export function dropTowerHeightFraction(elapsedSeconds: number): number {
  const phase = cyclePhase(elapsedSeconds, DROP_TOWER_CYCLE_SECONDS)

  if (phase < 0.4) return easeInOutCubic(phase / 0.4)
  if (phase < 0.5) return 1
  if (phase < 0.62) return 1 - easeInCubic((phase - 0.5) / 0.12)
  if (phase < 0.68) return 0.06 * Math.sin(((phase - 0.62) / 0.06) * Math.PI)
  return 0
}

/**
 * Height fraction (0 = base, 1 = deck at full height) for the observation
 * tower: a slow, smooth rise and fall with a longer "viewing" hold at the
 * top and no drop-tower-style snap.
 */
export function observationTowerHeightFraction(elapsedSeconds: number): number {
  const phase = cyclePhase(elapsedSeconds, OBSERVATION_TOWER_CYCLE_SECONDS)

  if (phase < 0.4) return easeInOutCubic(phase / 0.4)
  if (phase < 0.65) return 1
  if (phase < 0.95) return 1 - easeInOutCubic((phase - 0.65) / 0.3)
  return 0
}

const HOT_AIR_BALLOON_SWAY_AMPLITUDE = 0.035
const HOT_AIR_BALLOON_SWAY_CYCLES = 3

/**
 * Height fraction (0 = landed, 1 = full altitude) for the tethered hot air
 * balloon: a slow climb, then — unlike the observation tower's flat hold —
 * a gentle multi-cycle sway around the top instead of a rigid pause, before
 * a slow, smooth descent and a hold on the ground. The sway briefly nudges
 * the fraction just past 1, the same "small overshoot from the resting
 * baseline" trick `dropTowerHeightFraction` uses for its landing bounce.
 */
export function hotAirBalloonHeightFraction(elapsedSeconds: number): number {
  const phase = cyclePhase(elapsedSeconds, HOT_AIR_BALLOON_CYCLE_SECONDS)

  if (phase < 0.35) return easeInOutCubic(phase / 0.35)
  if (phase < 0.75) {
    const holdPhase = (phase - 0.35) / 0.4
    return (
      1 +
      Math.sin(holdPhase * Math.PI * 2 * HOT_AIR_BALLOON_SWAY_CYCLES) *
        HOT_AIR_BALLOON_SWAY_AMPLITUDE
    )
  }
  if (phase < 0.97) return 1 - easeInOutCubic((phase - 0.75) / 0.22)
  return 0
}

export interface WaterRideBoatPose {
  x: number
  y: number
  z: number
  headingRadians: number
}

/**
 * How far inside the pool footprint the boat's ellipse sits (1 = touching the
 * footprint edge). Exported so the renderer can place the channel wall and
 * dock on the exact same ellipse rather than a hand-copied approximation —
 * see the shared-source-of-truth note in newZealandTerrain.ts for why that
 * matters.
 */
export const WATER_RIDE_PATH_MARGIN = 0.85
const WATER_RIDE_BOB_AMPLITUDE = 0.04
const WATER_RIDE_BOB_FREQUENCY = 2.2

/**
 * Position and heading for the water ride boat as it drifts around an
 * elliptical loop sized to fit inside the pool footprint, with a small
 * bob to read as floating rather than gliding on rails.
 */
export function waterRideBoatPose(
  elapsedSeconds: number,
  semiAxisX: number,
  semiAxisZ: number,
  baseY: number,
): WaterRideBoatPose {
  const angle = (elapsedSeconds / WATER_RIDE_CYCLE_SECONDS) * Math.PI * 2
  const a = semiAxisX * WATER_RIDE_PATH_MARGIN
  const b = semiAxisZ * WATER_RIDE_PATH_MARGIN
  const x = a * Math.cos(angle)
  const z = b * Math.sin(angle)
  const tangentX = -a * Math.sin(angle)
  const tangentZ = b * Math.cos(angle)

  return {
    x,
    z,
    y: baseY + WATER_RIDE_BOB_AMPLITUDE * Math.sin(elapsedSeconds * WATER_RIDE_BOB_FREQUENCY),
    headingRadians: Math.atan2(tangentX, tangentZ),
  }
}
