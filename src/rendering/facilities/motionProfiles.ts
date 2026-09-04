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

/**
 * Deliberately long, like the balloon's: a glider that completes its whole
 * figure-eight in a few seconds reads as a fairground swing, not as soaring.
 */
export const PARAGLIDING_CYCLE_SECONDS = 22

export interface GlideSoarParams {
  /** Half-width of the figure-eight, along local X. */
  radiusX: number
  /** Half-depth of the figure-eight, along local Z. */
  radiusZ: number
  /** Mean flight altitude. */
  cruiseY: number
  /** Peak deviation above/below `cruiseY` over the loop. */
  riseY: number
}

export interface GlideSoarPose {
  x: number
  y: number
  z: number
  /** Yaw, so the glider faces the direction it is travelling. */
  headingRadians: number
  /** Roll into the turn — positive banks the far wing up. */
  bankRadians: number
}

/** Roll angle approached at the tightest part of the turn (~20°). */
const GLIDE_MAX_BANK = 0.35
/**
 * How hard curvature drives the roll. Tuned so the wing reaches most of
 * `GLIDE_MAX_BANK` at the ends of the eight and flattens visibly through the
 * crossing. Picked by measurement, not feel: `curvature × scale` spans ±4.79
 * over a lap, and at this gain the roll peaks at 89% of the limit and never
 * saturates. Earlier attempts (2.4, and before that no `tanh` at all) pinned
 * it at the limit for 72% of the lap, which read as a wing permanently stuck
 * on its side rather than one working the turns.
 */
const GLIDE_BANK_GAIN = 0.3

/**
 * A soaring paraglider: a figure-eight (lemniscate of Gerono) rather than a
 * plain circle, with the altitude rising and falling three times per lap and
 * the wing banking into each turn.
 *
 * Why not reuse `orbit-path`: that traces one flat ellipse at a constant
 * height, which reads as a carousel arm on a long boom. A paraglider is
 * *riding the air* — the figure-eight, the altitude change and the bank are
 * what sell it, and all three are cheap to describe as data. See
 * docs/planning/milestones/L2-设施模型注册表化-实施计划.md §10 — new motion belongs in a
 * `RideAnimation` kind like this, not in a per-model closure.
 */
export function paraglidingSoarPose(
  elapsedSeconds: number,
  params: GlideSoarParams,
): GlideSoarPose {
  const { radiusX, radiusZ, cruiseY, riseY } = params
  const theta = cyclePhase(elapsedSeconds, PARAGLIDING_CYCLE_SECONDS) * Math.PI * 2

  // Lemniscate of Gerono. `radiusZ` is the true half-depth: writing the Z
  // term as sin 2θ rather than sinθ·cosθ keeps it that way — the half-angle
  // form silently halves the amplitude and squashed the eight flat.
  const x = Math.sin(theta) * radiusX
  const z = Math.sin(2 * theta) * radiusZ
  const y = cruiseY + Math.sin(theta * 3 + 0.8) * riseY

  // Heading from the analytic derivative rather than a finite difference, so
  // it stays exact at the crossing point where the path doubles back.
  const dx = Math.cos(theta) * radiusX
  const dz = 2 * Math.cos(2 * theta) * radiusZ
  const headingRadians = Math.atan2(dx, dz)

  // Curvature drives the bank: sharp at the two ends of the eight, flat
  // through the crossing. Sign flips with turn direction, as a real wing's
  // does. `tanh` approaches the limit smoothly instead of clipping to it.
  const d2x = -Math.sin(theta) * radiusX
  const d2z = -4 * Math.sin(2 * theta) * radiusZ
  const speedSquared = dx * dx + dz * dz
  const curvature = speedSquared > 1e-6 ? (dx * d2z - dz * d2x) / speedSquared ** 1.5 : 0
  const scale = Math.max(radiusX, radiusZ)
  const bankRadians = GLIDE_MAX_BANK * Math.tanh(-curvature * scale * GLIDE_BANK_GAIN)

  return { x, y, z, headingRadians, bankRadians }
}

/** A point on a closed circuit, with the heading a vehicle flying it would hold. */
export interface CircuitPoint {
  x: number
  z: number
  /** Yaw of the path tangent. 0 faces +Z, matching how every model is built. */
  headingRadians: number
}

/**
 * A closed ellipse that is *tangent to the local origin*: at `theta = 0` it
 * passes through (0, 0) heading exactly +Z, and a full 2π lap returns there
 * with the same heading.
 *
 * That tangency is the whole point, and it is why this is not just
 * `(cos, sin) × radius`. A vehicle that has to depart from a fixed spot and
 * come home to it — a helicopter off its pad, a plane off its runway —
 * needs the circuit's ends to agree with the parked pose in *both* position
 * and heading. A circle centred on the origin fails on both counts: it
 * starts a radius away and flying sideways, so the model snaps on entry and
 * again on exit.
 *
 * Shared by `helicopterTourPose` and (batch B) the biplane's cruise leg,
 * which applies it about the far end of the runway instead of the pad.
 */
export function padTangentCircuit(theta: number, radiusX: number, radiusZ: number): CircuitPoint {
  // Centre at (-radiusX, 0) so theta = 0 lands on the origin. The lap runs
  // anticlockwise seen from above, i.e. it breaks left off the pad.
  const x = radiusX * (Math.cos(theta) - 1)
  const z = radiusZ * Math.sin(theta)
  // Analytic tangent, exact at every point including the seam at theta = 0.
  const dx = -radiusX * Math.sin(theta)
  const dz = radiusZ * Math.cos(theta)
  return { x, z, headingRadians: Math.atan2(dx, dz) }
}

/**
 * Deliberately long, like the balloon's and the glider's: a sightseeing
 * flight that completes in a few seconds reads as a fairground ride, which
 * is exactly what a scenic helicopter tour is not.
 */
export const HELICOPTER_TOUR_CYCLE_SECONDS = 24

/**
 * Cruising altitude for any ride flying a world-scale tour, in world units
 * above the park's ground plane.
 *
 * A ride that stays over its own plot can cruise low, because the plot is
 * flat by construction. One that roams the map cannot: New Zealand's rolling
 * downs carry 5.8–12.0 units of relief, and the helicopter's footprint-scale
 * cruise of ~8.4 would fly *through* the hills the moment its loop grew.
 * 26 clears that with room to spare, and matches the altitude the hot air
 * balloon has flown at since M11 without complaint.
 *
 * ⚠️ This number encodes the fact that **every theme shipped so far has
 * terrain relief under 12 units**. A future theme with real mountains has to
 * come back here and make it configurable rather than quietly raising it.
 */
export const WORLD_TOUR_CRUISE_Y = 26

/** Cycle-phase boundaries of the helicopter's six flight stages. */
const HELI_CLIMB_START = 0.06
const HELI_CLIMB_END = 0.22
const HELI_ORBIT_END = 0.78
const HELI_DESCENT_START = 0.84
const HELI_DESCENT_END = 0.96
/** Bank held through the middle of the circuit, eased to level at both ends (~11°). */
const HELI_MAX_BANK = 0.2

export interface HelicopterTourParams {
  /** Rig height while parked on the pad. */
  restY: number
  /** Rig height once the climb finishes. */
  cruiseY: number
  /**
   * Circuit radius along local X. **The lap swings out to `2 × radiusX`** on
   * this axis and only ever toward −X: the ellipse is centred at −radiusX so
   * that it can touch the pad at all (see `padTangentCircuit`). Tune against
   * that doubling, not against the raw number.
   */
  radiusX: number
  /** Circuit radius along local Z. The lap reaches ±`radiusZ`, symmetrically. */
  radiusZ: number
  /** Extra height gained at the far side of the circuit. */
  riseY: number
}

export interface HelicopterTourPose {
  x: number
  y: number
  z: number
  headingRadians: number
  bankRadians: number
}

/**
 * Where the sightseeing helicopter sits, relative to its pad centre, at a
 * given moment of its cycle: a hold on the pad, a **vertical** climb, one
 * lap of a pad-tangent circuit, a hover back over the pad, a **vertical**
 * descent, and a ground hold before the next flight.
 *
 * Why this is a separate kind rather than the glider's `glide-soar` with
 * gentler bank (the first draft of M13 §2 decision four, since overturned):
 * the vertical takeoff and landing *are* the helicopter — a machine that
 * never touches its own pad makes the pad meaningless, and reusing the
 * figure-eight would have put two rides with the same silhouette of motion
 * in the same build menu. The lap here is a circuit, not an eight, and it
 * begins and ends parked.
 *
 * The circuit is allowed to carry the helicopter visually outside the
 * facility's footprint; there is nothing up there to collide with, and the
 * balloon set that precedent (M11 §9.3 ①).
 */
export function helicopterTourPose(
  elapsedSeconds: number,
  params: HelicopterTourParams,
): HelicopterTourPose {
  const { restY, cruiseY, radiusX, radiusZ, riseY } = params
  const phase = cyclePhase(elapsedSeconds, HELICOPTER_TOUR_CYCLE_SECONDS)
  const travel = cruiseY - restY
  // Parked, climbing, hovering and descending all happen over the pad facing
  // the way the model was built. Only the circuit turns.
  const parked = { x: 0, z: 0, headingRadians: 0, bankRadians: 0 }

  if (phase < HELI_CLIMB_START) return { ...parked, y: restY }

  if (phase < HELI_CLIMB_END) {
    const climb = easeInOutCubic((phase - HELI_CLIMB_START) / (HELI_CLIMB_END - HELI_CLIMB_START))
    return { ...parked, y: restY + travel * climb }
  }

  if (phase < HELI_ORBIT_END) {
    const lap = (phase - HELI_CLIMB_END) / (HELI_ORBIT_END - HELI_CLIMB_END)
    const theta = lap * Math.PI * 2
    const point = padTangentCircuit(theta, radiusX, radiusZ)
    return {
      x: point.x,
      // Zero at both ends of the lap, so the circuit stitches onto the climb
      // and the hover without a step in altitude.
      y: cruiseY + riseY * (1 - Math.cos(theta)) * 0.5,
      z: point.z,
      headingRadians: point.headingRadians,
      // Level on the pad, banked through the turn. A constant roll across
      // the whole lap would be physically right for a constant-radius turn
      // but reads as a model stuck on its side; easing it in and out also
      // guarantees the wings are level for the landing.
      bankRadians: HELI_MAX_BANK * Math.sin(theta / 2),
    }
  }

  if (phase < HELI_DESCENT_START) return { ...parked, y: cruiseY }

  if (phase < HELI_DESCENT_END) {
    const descent = easeInOutCubic(
      (phase - HELI_DESCENT_START) / (HELI_DESCENT_END - HELI_DESCENT_START),
    )
    return { ...parked, y: cruiseY - travel * descent }
  }

  return { ...parked, y: restY }
}

/**
 * Deliberately the longest of the flight loops: a machine that takes off,
 * circles the park and lands again is telling a story with a beginning and an
 * end, and rushing it turns the whole thing back into a fairground spin.
 */
export const RUNWAY_FLIGHT_CYCLE_SECONDS = 34

/** Cycle-phase boundaries of the biplane's seven stages. */
const RUNWAY_ROLL_START = 0.05
const RUNWAY_ROLL_END = 0.17
const RUNWAY_CLIMB_END = 0.27
const RUNWAY_CIRCUIT_END = 0.66
const RUNWAY_APPROACH_END = 0.8
const RUNWAY_LANDING_END = 0.9
const RUNWAY_PIVOT_END = 0.98

export interface RunwayFlightParams {
  /** Usable runway length along local Z, in world units. */
  runwayLength: number
  /** Height of the wheels above the facility origin while on the ground. */
  restY: number
  /** Height flown once the climb finishes. */
  cruiseY: number
  /** Half-width of the circuit; the turn swings out to 2x this on X. */
  radiusX: number
  /** Half-depth of the circuit along local Z. */
  radiusZ: number
}

export interface RunwayFlightPose {
  x: number
  y: number
  z: number
  headingRadians: number
  /** Roll into the turn — positive banks the starboard wing up. */
  bankRadians: number
}

/** Bank held through the circuit; eased to level for both roll-outs. */
const RUNWAY_MAX_BANK = 0.42
/**
 * Climb-out gradient, as a tangent. ~30°, which is what a light aeroplane
 * leaving a short strip looks like.
 *
 * It has to be an angle rather than a multiple of the runway, which is what
 * the first version used: with a world-scale tour the aircraft climbs 26
 * units, so pinning the climb run to `runwayLength * 0.55` (about 7) meant
 * going up at **74°** — the machine stood on its tail and shot into the sky.
 * Deriving the run from the height keeps the angle constant no matter how
 * high the tour flies or how short the strip is.
 */
const RUNWAY_CLIMB_TANGENT = Math.tan(0.52)
/**
 * How far down the strip the wheels leave the ground, as a fraction of it.
 *
 * Not 1.0: an aeroplane rotates with runway still ahead of it and climbs away
 * *over* the remaining tarmac — holding it on the deck until the very last
 * metre and only then pitching up reads as a car driving off a ramp.
 */
const RUNWAY_ROTATE_FRACTION = 0.72
/**
 * How far past the threshold it touches down on the way back, again as a
 * fraction of the strip. Landings do not put the wheels on the numbers.
 */
const RUNWAY_TOUCHDOWN_INSET = 0.14

/**
 * A biplane working a short strip: hold at the threshold, accelerate down the
 * runway, climb away, sweep a half circuit out over the park, turn final,
 * touch down on the reciprocal, roll to a stop back at the threshold, and
 * pivot to face down the runway again for the next departure.
 *
 * Two things drive the shape and are worth not re-deriving later:
 *
 * 1. **The circuit is a half lap, not a full one.** `padTangentCircuit` ends
 *    where it began, facing the way it set off — useless here, because the
 *    aircraft has to come back facing *down* the runway rather than along it.
 *    Half a lap (θ 0→π) ends displaced sideways by `2 × radiusX` and heading
 *    exactly backwards, which is precisely a downwind-to-final turn, and it
 *    lets the approach be a straight line that also closes the sideways
 *    offset.
 * 2. **It lands on the reciprocal and pivots at the end.** Landing back in
 *    the takeoff direction would strand the aircraft at the far end of the
 *    strip and make the next cycle start with a jump. Coming back the other
 *    way puts it exactly where it started; the pivot then turns it around on
 *    the spot, which is what light aircraft on a single strip actually do.
 */
export function runwayFlightPose(
  elapsedSeconds: number,
  params: RunwayFlightParams,
): RunwayFlightPose {
  const { runwayLength, restY, cruiseY, radiusX, radiusZ } = params
  const phase = cyclePhase(elapsedSeconds, RUNWAY_FLIGHT_CYCLE_SECONDS)
  const half = runwayLength / 2
  // Where the wheels leave the ground, still with runway to spare.
  const rotateZ = -half + runwayLength * RUNWAY_ROTATE_FRACTION
  // Where the climb tops out, and where the approach is flown back from —
  // set by the climb angle, not by the length of the strip.
  const climbOutZ = rotateZ + (cruiseY - restY) / RUNWAY_CLIMB_TANGENT
  // Where the wheels come back on, a little past the far threshold.
  const touchdownZ = half - runwayLength * RUNWAY_TOUCHDOWN_INSET
  const level = { bankRadians: 0 }

  if (phase < RUNWAY_ROLL_START) {
    return { x: 0, y: restY, z: -half, headingRadians: 0, ...level }
  }

  if (phase < RUNWAY_ROLL_END) {
    // Accelerating: cubic ease-in, so the aircraft is visibly slow at the
    // threshold and fast at rotation rather than sliding at constant speed.
    const run = easeInCubic((phase - RUNWAY_ROLL_START) / (RUNWAY_ROLL_END - RUNWAY_ROLL_START))
    return { x: 0, y: restY, z: -half + (rotateZ + half) * run, headingRadians: 0, ...level }
  }

  if (phase < RUNWAY_CLIMB_END) {
    const climb = easeInOutCubic((phase - RUNWAY_ROLL_END) / (RUNWAY_CLIMB_END - RUNWAY_ROLL_END))
    return {
      x: 0,
      y: restY + (cruiseY - restY) * climb,
      z: rotateZ + (climbOutZ - rotateZ) * climb,
      headingRadians: 0,
      ...level,
    }
  }

  if (phase < RUNWAY_CIRCUIT_END) {
    const lap = (phase - RUNWAY_CLIMB_END) / (RUNWAY_CIRCUIT_END - RUNWAY_CLIMB_END)
    const theta = lap * Math.PI
    const point = padTangentCircuit(theta, radiusX, radiusZ)
    return {
      x: point.x,
      y: cruiseY,
      z: climbOutZ + point.z,
      headingRadians: point.headingRadians,
      // Eased in and out over the turn so the wings are level entering and
      // leaving it, rather than snapping to a bank angle on the first frame.
      bankRadians: RUNWAY_MAX_BANK * Math.sin(theta),
    }
  }

  // Turning final: one straight leg from the end of the half circuit down to
  // the runway threshold, which closes both the sideways offset the circuit
  // opened up and the height.
  const finalFrom = { x: -2 * radiusX, y: cruiseY, z: climbOutZ }
  const finalTo = { x: 0, y: restY, z: touchdownZ }
  const finalHeading = Math.atan2(finalTo.x - finalFrom.x, finalTo.z - finalFrom.z)

  if (phase < RUNWAY_APPROACH_END) {
    const glide = easeInOutCubic(
      (phase - RUNWAY_CIRCUIT_END) / (RUNWAY_APPROACH_END - RUNWAY_CIRCUIT_END),
    )
    return {
      x: finalFrom.x + (finalTo.x - finalFrom.x) * glide,
      y: finalFrom.y + (finalTo.y - finalFrom.y) * glide,
      z: finalFrom.z + (finalTo.z - finalFrom.z) * glide,
      headingRadians: finalHeading,
      ...level,
    }
  }

  if (phase < RUNWAY_LANDING_END) {
    // Rolling out on the reciprocal, decelerating: the mirror of the takeoff
    // ease, so it arrives at the threshold barely moving.
    const roll =
      1 -
      easeInCubic(1 - (phase - RUNWAY_APPROACH_END) / (RUNWAY_LANDING_END - RUNWAY_APPROACH_END))
    return {
      x: 0,
      y: restY,
      z: touchdownZ - (touchdownZ + half) * roll,
      headingRadians: Math.PI,
      ...level,
    }
  }

  if (phase < RUNWAY_PIVOT_END) {
    // Turning round on the spot at the threshold, ready to depart again.
    const turn = easeInOutCubic(
      (phase - RUNWAY_LANDING_END) / (RUNWAY_PIVOT_END - RUNWAY_LANDING_END),
    )
    return {
      x: 0,
      y: restY,
      z: -half,
      headingRadians: Math.PI + Math.PI * turn,
      ...level,
    }
  }

  return { x: 0, y: restY, z: -half, headingRadians: 0, ...level }
}
