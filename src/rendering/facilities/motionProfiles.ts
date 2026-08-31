/**
 * Pure, framework-free motion math for large-ride decorative animation.
 * Kept separate from PlacedFacilityRenderer so each ride's rhythm can be
 * unit tested without touching Three.js. See docs/design/specs/设施动效规范.md.
 */

export const DROP_TOWER_CYCLE_SECONDS = 6
export const OBSERVATION_TOWER_CYCLE_SECONDS = 10
export const WATER_RIDE_CYCLE_SECONDS = 14
/**
 * Deliberately long: the balloon's visual loop is decoupled from the ride's
 * economic cycle (the water ride set that precedent), so it can take its time
 * climbing, wandering and settling instead of pumping up and down.
 */
export const HOT_AIR_BALLOON_CYCLE_SECONDS = 26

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

/** Cycle-phase boundaries of the balloon's six flight stages. */
const BALLOON_CLIMB_START = 0.07
const BALLOON_CLIMB_END = 0.28
const BALLOON_DRIFT_END = 0.72
const BALLOON_DESCENT_START = 0.8
const BALLOON_DESCENT_END = 0.95
/** Cruise-altitude ripple, as a fraction of the climb travel. */
const BALLOON_DRIFT_RISE = 0.05

export interface HotAirBalloonDriftParams {
  /** Rig height while parked on the pad. */
  restY: number
  /** Rig height once the climb finishes. */
  cruiseY: number
  /** Peak horizontal wander, in world units, from the pad centre. */
  driftRadius: number
}

export interface HotAirBalloonDriftPose {
  x: number
  y: number
  z: number
}

/**
 * Normalised wind wander, in units of `driftRadius`, over the drift stage.
 *
 * Two incommensurate sine frequencies per axis (and a different pair per
 * axis) give a wandering path with no obvious repeat inside one pass — very
 * much not the paraglider's mechanical ellipse, which is the whole point.
 *
 * Everything is multiplied by a `sin²` window that is exactly 0 at both ends
 * of the stage, so the drift starts and finishes precisely over the pad and
 * stitches onto the climb and the descent with no positional jump.
 */
function balloonWindOffset(driftPhase: number): { x: number; z: number; rise: number } {
  const window = Math.sin(driftPhase * Math.PI) ** 2
  const turn = driftPhase * Math.PI * 2
  return {
    x: (0.64 * Math.sin(turn + 0.7) + 0.36 * Math.sin(2 * turn + 2.3)) * window,
    z: (0.58 * Math.sin(turn + 2.5) + 0.42 * Math.sin(3 * turn + 0.4)) * window,
    rise: Math.sin(2 * turn + 1.1) * window,
  }
}

/**
 * Where the hot air balloon rig sits, relative to its pad centre, at a given
 * moment of its cycle: a hold on the ground, a vertical climb to cruise
 * altitude, a free drift on the wind (which is allowed to carry the balloon
 * visually well outside the facility's footprint — there is nothing to
 * collide with up there, and the lighthouse beam already set the
 * "decorative overhang" precedent), a settle back over the pad, a slow
 * descent, and a ground hold before the next flight.
 *
 * The horizontal travel — not a tether line, which is why the mooring cables
 * were removed alongside this — is what makes the climb legible.
 */
export function hotAirBalloonDriftPose(
  elapsedSeconds: number,
  params: HotAirBalloonDriftParams,
): HotAirBalloonDriftPose {
  const { restY, cruiseY, driftRadius } = params
  const phase = cyclePhase(elapsedSeconds, HOT_AIR_BALLOON_CYCLE_SECONDS)
  const travel = cruiseY - restY

  if (phase < BALLOON_CLIMB_START) return { x: 0, y: restY, z: 0 }

  if (phase < BALLOON_CLIMB_END) {
    const climb = easeInOutCubic(
      (phase - BALLOON_CLIMB_START) / (BALLOON_CLIMB_END - BALLOON_CLIMB_START),
    )
    return { x: 0, y: restY + travel * climb, z: 0 }
  }

  if (phase < BALLOON_DRIFT_END) {
    const driftPhase = (phase - BALLOON_CLIMB_END) / (BALLOON_DRIFT_END - BALLOON_CLIMB_END)
    const wind = balloonWindOffset(driftPhase)
    return {
      x: wind.x * driftRadius,
      y: cruiseY + wind.rise * travel * BALLOON_DRIFT_RISE,
      z: wind.z * driftRadius,
    }
  }

  if (phase < BALLOON_DESCENT_START) return { x: 0, y: cruiseY, z: 0 }

  if (phase < BALLOON_DESCENT_END) {
    const descent = easeInOutCubic(
      (phase - BALLOON_DESCENT_START) / (BALLOON_DESCENT_END - BALLOON_DESCENT_START),
    )
    return { x: 0, y: cruiseY - travel * descent, z: 0 }
  }

  return { x: 0, y: restY, z: 0 }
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
