/**
 * Pure, framework-free motion math for large-ride decorative animation.
 * Kept separate from PlacedFacilityRenderer so each ride's rhythm can be
 * unit tested without touching Three.js. See docs/design/specs/设施动效规范.md.
 *
 * The four flying rides additionally get their *timing* from `flightTiming.ts`
 * rather than from a fixed cycle length — see the note at the top of that
 * module for why a fixed cycle stopped working the moment they could tour the
 * whole map.
 */

import type { RideAnimation } from './facilityModels/facilityModelTypes'
import type { ArcLengthMap, FlightTimeline } from './flightTiming'
import { buildFlightTimeline, ellipsePerimeter, measureArcLength } from './flightTiming'
import {
  jetSkiRideCycleSeconds,
  seaplaneCircuitCycleSeconds,
  towParasailCycleSeconds,
} from './waterCraftMotion'

export const DROP_TOWER_CYCLE_SECONDS = 6
export const OBSERVATION_TOWER_CYCLE_SECONDS = 10
export const WATER_RIDE_CYCLE_SECONDS = 14

/**
 * Cruise speeds for the four flying rides, in world units per second.
 *
 * These replaced the fixed cycle lengths the flights used to run on. A fixed
 * cycle means speed is whatever the path length happens to divide out to, so
 * the moment M13 let these rides tour the whole map their loops grew four-fold
 * and they simply flew four times faster — the complaint that started this
 * change. Pinning the speed and *deriving* the cycle inverts that: a bigger
 * tour takes longer, exactly as it should.
 *
 * The ordering is the design, not an accident. A balloon has no engine and
 * goes where the wind puts it; a glider trades height for speed; a helicopter
 * on a sightseeing lap is in no hurry; the biplane is the only one of the four
 * that is actually trying to get somewhere.
 *
 * Only the *game* reads these at their tour scale. The model gallery passes
 * `flightRange = 0` (M13 §11), so its loops are footprint-sized and therefore
 * short — which is the right trade for a review workbench.
 */
export const BALLOON_CRUISE_SPEED = 3.9
export const PARAGLIDING_CRUISE_SPEED = 4.3
export const HELICOPTER_CRUISE_SPEED = 6.3
export const BIPLANE_CRUISE_SPEED = 6.7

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

/** Cruise-altitude ripple, as a fraction of the climb travel. */
const BALLOON_DRIFT_RISE = 0.05
/** Seconds the balloon sits on its pad between flights. */
const BALLOON_PAD_HOLD_SECONDS = 4.5
/**
 * Fraction of the flight's arc length spent winding up to cruise speed after
 * lifting off. Deliberately generous — a balloon has no engine.
 */
const BALLOON_EASE_FRACTION = 0.18
/**
 * Speed the balloon comes home at, as a fraction of cruise, plus the stretches
 * of path it spends slowing down to that and then stopping from it.
 *
 * The landing is deliberately *not* the mirror of the take-off. Coming back at
 * cruise speed and only braking over the descent reads as a balloon that is
 * late for something — the complaint that produced these constants.
 *
 * The descent is flown *at* the approach speed rather than decelerating across
 * the whole of it: the first attempt stretched one long ramp from cruise to a
 * standstill over the last quarter of the flight, which cost half a minute and
 * dragged the average speed below the take-off's. Slow down, come down, stop —
 * three separate things.
 */
const BALLOON_APPROACH_SPEED = 0.5
const BALLOON_SLOWDOWN_FRACTION = 0.08
const BALLOON_TOUCHDOWN_FRACTION = 0.06
/** Where the envelope finishes rising, and starts settling, along the path. */
const BALLOON_LIFT_END = 0.24
const BALLOON_SINK_START = 0.8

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
 * of the pass, so the flight starts and finishes precisely over the pad. That
 * window also does a second job now that the climb is no longer a separate
 * stage: it holds the balloon nearly still horizontally while the envelope
 * fills, so the take-off still reads as a lift straight off the pad.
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
 * Height above the pad, 0 → 1, as a function of position **along the flight
 * path** rather than of time: up over the first quarter, level across the
 * middle, back down over the last fifth.
 */
function balloonHeightFraction(u: number): number {
  if (u < BALLOON_LIFT_END) return easeInOutCubic(u / BALLOON_LIFT_END)
  if (u < BALLOON_SINK_START) return 1
  return 1 - easeInOutCubic((u - BALLOON_SINK_START) / (1 - BALLOON_SINK_START))
}

/** The balloon's whole flight as one curve, `u` running 0 → 1, pad to pad. */
function balloonPathPoint(u: number, params: HotAirBalloonDriftParams): HotAirBalloonDriftPose {
  const { restY, cruiseY, driftRadius } = params
  const travel = cruiseY - restY
  const wind = balloonWindOffset(u)
  return {
    x: wind.x * driftRadius,
    y: restY + travel * (balloonHeightFraction(u) + wind.rise * BALLOON_DRIFT_RISE),
    z: wind.z * driftRadius,
  }
}

interface BalloonPlan {
  timeline: FlightTimeline
  arc: ArcLengthMap
}

/**
 * Built once per balloon and reused every frame.
 *
 * Keyed on the animation params object, which the model builder creates once
 * and the renderer then holds for the life of the facility — so this is a
 * cache on identity, not a memo on value, and it cannot go stale. Worth
 * having: `measureArcLength` walks 512 samples, which is free once and far too
 * much sixty times a second.
 */
const balloonPlans = new WeakMap<HotAirBalloonDriftParams, BalloonPlan>()

function balloonPlanFor(params: HotAirBalloonDriftParams): BalloonPlan {
  const cached = balloonPlans.get(params)
  if (cached) return cached
  const arc = measureArcLength((u) => balloonPathPoint(u, params))
  const total = arc.totalLength
  const ease = total * BALLOON_EASE_FRACTION
  // Where the envelope starts sinking, expressed in arc length so it can be a
  // leg boundary. Everything past it is flown at the gentler approach speed.
  const sink = total * arc.progressAt(BALLOON_SINK_START)
  const slowdown = total * BALLOON_SLOWDOWN_FRACTION
  const touchdown = total * BALLOON_TOUCHDOWN_FRACTION
  const plan: BalloonPlan = {
    arc,
    timeline: buildFlightTimeline(
      [
        { length: 0, holdSeconds: BALLOON_PAD_HOLD_SECONDS },
        { length: ease, entrySpeed: 0, exitSpeed: 1 },
        { length: sink - slowdown - ease },
        { length: slowdown, entrySpeed: 1, exitSpeed: BALLOON_APPROACH_SPEED },
        {
          length: total - sink - touchdown,
          entrySpeed: BALLOON_APPROACH_SPEED,
          exitSpeed: BALLOON_APPROACH_SPEED,
        },
        { length: touchdown, entrySpeed: BALLOON_APPROACH_SPEED, exitSpeed: 0 },
      ],
      BALLOON_CRUISE_SPEED,
    ),
  }
  balloonPlans.set(params, plan)
  return plan
}

/** One full flight plus the pad hold, in seconds — derived from the path. */
export function hotAirBalloonCycleSeconds(params: HotAirBalloonDriftParams): number {
  return balloonPlanFor(params).timeline.cycleSeconds
}

/**
 * Where the hot air balloon rig sits, relative to its pad centre, at a given
 * moment of its cycle: a hold on the pad, then one unbroken flight that lifts
 * off, is carried away on the wind (which is allowed to take the balloon
 * visually well outside the facility's footprint — there is nothing to collide
 * with up there, and the lighthouse beam already set the "decorative overhang"
 * precedent), wanders back, and settles onto the pad again.
 *
 * **One curve, not five stages.** The version this replaces climbed
 * vertically, stopped, drifted, stopped, hovered, stopped and descended — five
 * independent `easeInOutCubic` ramps, every one of which decelerates to a
 * standstill at both ends. That reads as a goods lift rather than a balloon,
 * and the sin²-windowed wind path on top of it swung between a crawl and seven
 * times the mean speed within the drift alone. Here the whole flight is a
 * single curve, measured by `measureArcLength` and flown at a steady
 * `BALLOON_CRUISE_SPEED`; the only acceleration left in the cycle is the wind
 * picking the balloon up off the pad and setting it back down.
 *
 * The horizontal travel — not a tether line, which is why the mooring cables
 * were removed alongside this — is what makes the climb legible.
 */
export function hotAirBalloonDriftPose(
  elapsedSeconds: number,
  params: HotAirBalloonDriftParams,
): HotAirBalloonDriftPose {
  const plan = balloonPlanFor(params)
  return balloonPathPoint(plan.arc.uAt(plan.timeline.arcProgressAt(elapsedSeconds)), params)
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
const paragliderCycles = new WeakMap<GlideSoarParams, number>()

/**
 * One lap of the figure-eight, in seconds.
 *
 * Unlike the other three this ride never lands, so there is nothing to hold
 * for and no acceleration to shape: the whole cycle is one closed leg, and the
 * only thing that has to be right is that a lap of a *world-scale* eight takes
 * proportionally longer than a lap of a footprint-scale one instead of being
 * flown four times faster.
 *
 * The eight is swept at a constant rate of `theta`, not of arc length, so the
 * wing still runs a little quicker through the crossing and eases at the two
 * ends. That variation is about ±20% and it is *wanted* — it is what a wing
 * trading height for speed does, and it was signed off in M11.
 */
export function paraglidingCycleSeconds(params: GlideSoarParams): number {
  const cached = paragliderCycles.get(params)
  if (cached !== undefined) return cached
  // Not `ellipsePerimeter`: a lemniscate of Gerono is not an ellipse, and at
  // radiusX = radiusZ it is about 15% longer than the ellipse through the same
  // extremes. Sampled, like the balloon's wind path.
  const length = measureArcLength((u) => {
    const theta = u * Math.PI * 2
    return {
      x: Math.sin(theta) * params.radiusX,
      y: Math.sin(theta * 3 + 0.8) * params.riseY,
      z: Math.sin(2 * theta) * params.radiusZ,
    }
  }).totalLength
  const seconds = length / PARAGLIDING_CRUISE_SPEED
  paragliderCycles.set(params, seconds)
  return seconds
}

export function paraglidingSoarPose(
  elapsedSeconds: number,
  params: GlideSoarParams,
): GlideSoarPose {
  const { radiusX, radiusZ, cruiseY, riseY } = params
  const theta = cyclePhase(elapsedSeconds, paraglidingCycleSeconds(params)) * Math.PI * 2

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

/** Seconds the helicopter sits on its pad between flights. */
const HELI_PAD_HOLD_SECONDS = 3
/**
 * Speed at the top of the vertical climb, as a fraction of cruise.
 *
 * This is the one place in the whole profile where the *direction* of travel
 * changes sharply — straight up, then away on the circuit — so the machine is
 * deliberately at its slowest there. It is a real helicopter's transition to
 * forward flight, and it only reads as one if it happens gently.
 */
const HELI_TRANSITION_SPEED = 0.4
/**
 * Speed at the midpoint of the climb, as a fraction of cruise.
 *
 * The climb is split in two so it can be quick in the middle and slow at the
 * top. A single leg cannot do that — its speed ramps linearly from end to end,
 * so a gentle transition would have meant a crawling take-off (26 units at
 * under half speed is twenty seconds of watching a helicopter go up). Splitting
 * it costs nothing: both halves are the same straight vertical line, so there
 * is no corner at the join to give the seam away.
 */
const HELI_CLIMB_PEAK_SPEED = 0.9
/**
 * Speed through the descent, as a fraction of cruise — **not** the mirror of
 * the climb.
 *
 * Making it symmetrical was the mistake: `HELI_CLIMB_PEAK_SPEED` applied on the
 * way down too, so the machine accelerated back to 90% of cruise while sinking
 * and covered the last quarter of its height in under four seconds. Measured
 * peak sink was 4.7 world units per second, which is not a helicopter landing,
 * it is a helicopter falling. Coming down is the slowest thing it does.
 */
const HELI_DESCENT_SPEED = 0.36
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
const helicopterTimelines = new WeakMap<HelicopterTourParams, FlightTimeline>()

/**
 * The helicopter's four flying legs plus its pad hold.
 *
 * Split into two half-laps purely so the speed can be shaped: the machine
 * leaves the top of the climb below cruise speed, works up to it around the
 * far side, and is back down to climb speed by the time it is over the pad
 * again. One whole-lap leg cannot express that, because a leg's speed ramp is
 * linear from end to end.
 *
 * The lap's arc length ignores the `riseY` bulge, which adds under 2% to it on
 * every scale these fly at — not worth a sampled table for.
 */
function helicopterTimelineFor(params: HelicopterTourParams): FlightTimeline {
  const cached = helicopterTimelines.get(params)
  if (cached) return cached
  const halfClimb = (params.cruiseY - params.restY) / 2
  const halfLap = ellipsePerimeter(params.radiusX, params.radiusZ) / 2
  const timeline = buildFlightTimeline(
    [
      { length: 0, holdSeconds: HELI_PAD_HOLD_SECONDS },
      { length: halfClimb, entrySpeed: 0, exitSpeed: HELI_CLIMB_PEAK_SPEED },
      { length: halfClimb, entrySpeed: HELI_CLIMB_PEAK_SPEED, exitSpeed: HELI_TRANSITION_SPEED },
      { length: halfLap, entrySpeed: HELI_TRANSITION_SPEED, exitSpeed: 1 },
      { length: halfLap, entrySpeed: 1, exitSpeed: HELI_TRANSITION_SPEED },
      { length: halfClimb, entrySpeed: HELI_TRANSITION_SPEED, exitSpeed: HELI_DESCENT_SPEED },
      { length: halfClimb, entrySpeed: HELI_DESCENT_SPEED, exitSpeed: 0 },
    ],
    HELICOPTER_CRUISE_SPEED,
  )
  helicopterTimelines.set(params, timeline)
  return timeline
}

/** One full tour plus the pad hold, in seconds — derived from the path. */
export function helicopterTourCycleSeconds(params: HelicopterTourParams): number {
  return helicopterTimelineFor(params).cycleSeconds
}

export function helicopterTourPose(
  elapsedSeconds: number,
  params: HelicopterTourParams,
): HelicopterTourPose {
  const { restY, cruiseY, radiusX, radiusZ, riseY } = params
  const cursor = helicopterTimelineFor(params).at(elapsedSeconds)
  const travel = cruiseY - restY
  // Parked, climbing and descending all happen over the pad facing the way the
  // model was built. Only the circuit turns.
  const parked = { x: 0, z: 0, headingRadians: 0, bankRadians: 0 }

  // Legs 1–2 are the two halves of the vertical climb, 5–6 of the descent.
  if (cursor.index === 0) return { ...parked, y: restY }
  if (cursor.index <= 2) {
    const climbed = (cursor.index - 1 + cursor.progress) / 2
    return { ...parked, y: restY + travel * climbed }
  }
  if (cursor.index >= 5) {
    const sunk = (cursor.index - 5 + cursor.progress) / 2
    return { ...parked, y: cruiseY - travel * sunk }
  }

  // Legs 3 and 4 are the two halves of one lap.
  const lap = (cursor.index === 3 ? cursor.progress : 1 + cursor.progress) / 2
  const theta = lap * Math.PI * 2
  const point = padTangentCircuit(theta, radiusX, radiusZ)
  return {
    x: point.x,
    // Zero at both ends of the lap, so the circuit stitches onto the climb
    // and the descent without a step in altitude.
    y: cruiseY + riseY * (1 - Math.cos(theta)) * 0.5,
    z: point.z,
    headingRadians: point.headingRadians,
    // Level on the pad, banked through the turn. A constant roll across
    // the whole lap would be physically right for a constant-radius turn
    // but reads as a model stuck on its side; easing it in and out also
    // guarantees the machine is level for the landing.
    bankRadians: HELI_MAX_BANK * Math.sin(theta / 2),
  }
}

/** Seconds held at the threshold before opening the throttle. */
const RUNWAY_THRESHOLD_HOLD_SECONDS = 2.5
/** Seconds spent turning round on the spot after roll-out. */
const RUNWAY_PIVOT_SECONDS = 2.2
/**
 * Speed over the threshold on landing, as a fraction of cruise.
 *
 * The first version flew the whole approach at cruise speed and only shed it
 * once the wheels were down, which reads as an aeroplane arriving in a hurry.
 * Real ones are slowest at touchdown; bleeding the speed off *down the
 * approach* also makes the descent to the runway visibly gentler, because the
 * sink rate is a component of it.
 */
const RUNWAY_APPROACH_SPEED = 0.55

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

/** The fixed points the biplane's circuit is built from. */
function runwayGeometry(params: RunwayFlightParams) {
  const { runwayLength, restY, cruiseY, radiusX, radiusZ } = params
  const half = runwayLength / 2
  // Where the wheels leave the ground, still with runway to spare.
  const rotateZ = -half + runwayLength * RUNWAY_ROTATE_FRACTION
  // Where the climb tops out, and where the approach is flown back from —
  // set by the climb angle, not by the length of the strip.
  const climbOutZ = rotateZ + (cruiseY - restY) / RUNWAY_CLIMB_TANGENT
  // Where the wheels come back on, a little past the far threshold.
  const touchdownZ = half - runwayLength * RUNWAY_TOUCHDOWN_INSET
  // Turning final: one straight leg from the end of the half circuit down to
  // the runway threshold, which closes both the sideways offset the circuit
  // opened up and the height.
  const finalFrom = { x: -2 * radiusX, y: cruiseY, z: climbOutZ }
  const finalTo = { x: 0, y: restY, z: touchdownZ }
  return {
    half,
    rotateZ,
    climbOutZ,
    touchdownZ,
    finalFrom,
    finalTo,
    rollLength: rotateZ + half,
    climbLength: Math.hypot(cruiseY - restY, climbOutZ - rotateZ),
    circuitLength: ellipsePerimeter(radiusX, radiusZ) / 2,
    approachLength: Math.hypot(
      finalTo.x - finalFrom.x,
      finalTo.y - finalFrom.y,
      finalTo.z - finalFrom.z,
    ),
    rolloutLength: touchdownZ + half,
  }
}

const runwayTimelines = new WeakMap<RunwayFlightParams, FlightTimeline>()

/**
 * The seven legs, timed by how far each one actually is.
 *
 * This is the part that was wrong, and it was wrong in a way that no amount of
 * tuning the old phase constants could have fixed. Those constants gave the
 * approach 14% of the cycle and the circuit 39% — but on a world tour the
 * approach is 78 units and the circuit is 94, so the aeroplane flew final at
 * roughly twice its cruising speed. Handing the timeline the lengths and a
 * single cruise speed makes every airborne leg run at the same pace by
 * construction, at any scale, with nothing left to hand-tune.
 *
 * Only the two ground legs change speed, and only against a standstill: the
 * take-off roll accelerates from rest to flying speed, the roll-out gives it
 * all back. The aircraft is at exactly cruise speed at rotation, so the wheels
 * leave the ground without the lurch the old profile had there (measured on
 * the world tour: 5.98 units/s, then 0.07 one frame later).
 */
function runwayTimelineFor(params: RunwayFlightParams): FlightTimeline {
  const cached = runwayTimelines.get(params)
  if (cached) return cached
  const geometry = runwayGeometry(params)
  const timeline = buildFlightTimeline(
    [
      { length: 0, holdSeconds: RUNWAY_THRESHOLD_HOLD_SECONDS },
      { length: geometry.rollLength, entrySpeed: 0, exitSpeed: 1 },
      { length: geometry.climbLength },
      { length: geometry.circuitLength },
      { length: geometry.approachLength, entrySpeed: 1, exitSpeed: RUNWAY_APPROACH_SPEED },
      { length: geometry.rolloutLength, entrySpeed: RUNWAY_APPROACH_SPEED, exitSpeed: 0 },
      { length: 0, holdSeconds: RUNWAY_PIVOT_SECONDS },
    ],
    BIPLANE_CRUISE_SPEED,
  )
  runwayTimelines.set(params, timeline)
  return timeline
}

/** One full circuit — hold, flight, roll-out and pivot — in seconds. */
export function runwayFlightCycleSeconds(params: RunwayFlightParams): number {
  return runwayTimelineFor(params).cycleSeconds
}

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
  const { restY, cruiseY, radiusX, radiusZ } = params
  const geometry = runwayGeometry(params)
  const { half, rotateZ, climbOutZ, touchdownZ, finalFrom, finalTo } = geometry
  const cursor = runwayTimelineFor(params).at(elapsedSeconds)
  const level = { bankRadians: 0 }

  switch (cursor.index) {
    case 0:
      // Held at the threshold, lined up and waiting.
      return { x: 0, y: restY, z: -half, headingRadians: 0, ...level }

    case 1:
      // The take-off roll. `cursor.progress` is distance covered, not elapsed
      // time, so the constant acceleration is in the timeline rather than in
      // an easing curve applied here.
      return {
        x: 0,
        y: restY,
        z: -half + geometry.rollLength * cursor.progress,
        headingRadians: 0,
        ...level,
      }

    case 2:
      return {
        x: 0,
        y: restY + (cruiseY - restY) * cursor.progress,
        z: rotateZ + (climbOutZ - rotateZ) * cursor.progress,
        headingRadians: 0,
        ...level,
      }

    case 3: {
      const theta = cursor.progress * Math.PI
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

    case 4: {
      const glide = cursor.progress
      return {
        x: finalFrom.x + (finalTo.x - finalFrom.x) * glide,
        y: finalFrom.y + (finalTo.y - finalFrom.y) * glide,
        z: finalFrom.z + (finalTo.z - finalFrom.z) * glide,
        headingRadians: Math.atan2(finalTo.x - finalFrom.x, finalTo.z - finalFrom.z),
        ...level,
      }
    }

    case 5:
      // Rolling out on the reciprocal, shedding the speed it landed with.
      return {
        x: 0,
        y: restY,
        z: touchdownZ - geometry.rolloutLength * cursor.progress,
        headingRadians: Math.PI,
        ...level,
      }

    default:
      // Turning round on the spot at the threshold, ready to depart again.
      // The only leg whose `progress` is elapsed time rather than distance,
      // because nothing is travelling.
      return {
        x: 0,
        y: restY,
        z: -half,
        headingRadians: Math.PI + Math.PI * easeInOutCubic(cursor.progress),
        ...level,
      }
  }
}

/**
 * How long one lap of a ride's animation takes, or `null` for animations that
 * have no natural home to return to.
 *
 * Exists for `tickFacilityModel`, which needs to know when a ride that has
 * stopped taking passengers has got back to where it started.
 *
 * Three of the four flying kinds have that notion — they park on a pad or a
 * threshold, so leaving one stopped in mid-air looks broken. **The paraglider
 * deliberately does not.** Its wing never lands: `glide-soar` is one closed
 * loop at altitude with no ground station anywhere on it, so "finish the lap"
 * would only move where in the sky it hangs. Everything else either spins on
 * the spot or travels a loop short enough that stopping anywhere on it is
 * unremarkable.
 */
export function rideAnimationCycleSeconds(animation: RideAnimation): number | null {
  switch (animation.kind) {
    case 'balloon-drift':
      return hotAirBalloonCycleSeconds(animation)
    case 'heli-tour':
      return helicopterTourCycleSeconds(animation)
    case 'runway-flight':
      return runwayFlightCycleSeconds(animation)
    // 三台水上设施都会回码头：停客时开完这一趟、停回泊位，而不是冻在水中间。
    case 'seaplane-circuit':
      return seaplaneCircuitCycleSeconds(animation)
    case 'tow-parasail':
      return towParasailCycleSeconds(animation)
    case 'jet-ski-ride':
      return jetSkiRideCycleSeconds(animation)
    case 'rail-loop':
    case 'aerial-ropeway':
      return animation.cycleSeconds
    default:
      return null
  }
}
