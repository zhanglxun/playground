/**
 * Shared timing for the park's flying rides.
 *
 * Every flight profile in `motionProfiles.ts` used to be laid out the same
 * way: a fixed cycle length, cut into stages at hand-picked phase fractions,
 * each stage eased independently with `easeInOutCubic`. That works while a
 * ride stays over its own plot, and breaks in two separate ways once M13 let
 * these rides tour the whole map:
 *
 * 1. **Speed tracked the size of the loop.** The cycle stayed 26 or 34
 *    seconds while the path grew four-fold, so a world tour flew at four
 *    times the pace the model was signed off at — the balloon averaged
 *    11 world units per second and peaked above 52.
 * 2. **The ride stopped dead at every seam.** `easeInOutCubic` has zero
 *    derivative at both ends, so each stage decelerated to a standstill and
 *    the next one either restarted from zero or — where the stage used a
 *    different easing — jumped instantly to full speed. Measured on the
 *    biplane's world tour: 5.98 → 0.07 at rotation, 0.02 → 7.11 entering the
 *    circuit, 7.11 → 0.04 leaving it, 0.01 → 8.39 turning final.
 *
 * The fix is to stop describing a flight as *fractions of a fixed cycle* and
 * describe it as *a distance flown at a speed*. A profile lists its legs with
 * the arc length each one covers and the speed it enters and leaves at (as a
 * fraction of the ride's cruise speed); this module turns that into
 * durations. Two things follow for free:
 *
 * - the cycle grows with the path, so a big tour takes proportionally longer
 *   instead of being flown faster;
 * - a leg's speed is continuous with its neighbours' by construction, and
 *   `assertContinuousLegs` refuses a table where it is not.
 *
 * Within a leg the speed ramps **linearly in time**, i.e. constant
 * acceleration — which is what a machine with an engine (or a balloon being
 * taken by the wind) actually does, and what makes a take-off roll read as
 * accelerating rather than as sliding.
 */

/**
 * One leg of a flight: a stretch of path with a speed ramp across it, or a
 * stationary hold.
 */
export interface FlightLeg {
  /** Arc length covered, in world units. Zero marks a stationary hold. */
  length: number
  /** Seconds spent stationary. Only read when `length` is 0. */
  holdSeconds?: number
  /** Speed entering the leg, as a fraction of cruise speed. Defaults to 1. */
  entrySpeed?: number
  /** Speed leaving the leg, as a fraction of cruise speed. Defaults to 1. */
  exitSpeed?: number
}

export interface FlightCursor {
  /** Which leg of the table is being flown. */
  index: number
  /**
   * How far through that leg: a fraction of its **arc length** for a moving
   * leg, of its **duration** for a hold. Both run 0 → 1.
   */
  progress: number
  /** Current speed, as a fraction of cruise speed. */
  speedFraction: number
}

export interface FlightTimeline {
  /** One full lap, in seconds — derived, never hand-picked. */
  readonly cycleSeconds: number
  /** Seconds spent on each leg, in table order. */
  readonly legSeconds: readonly number[]
  /** Total arc length of the moving legs, in world units. */
  readonly totalLength: number
  at(elapsedSeconds: number): FlightCursor
  /**
   * How far along the **whole** path the ride is, 0 → 1, for profiles that
   * fly one continuous curve and only split it into legs to shape the speed
   * (the balloon, the glider). Holds report the boundary they sit on.
   */
  arcProgressAt(elapsedSeconds: number): number
}

/** The speed a leg enters at; a hold is stationary at both ends. */
function entryOf(leg: FlightLeg): number {
  return leg.length > 0 ? (leg.entrySpeed ?? 1) : 0
}

/** The speed a leg leaves at; a hold is stationary at both ends. */
function exitOf(leg: FlightLeg): number {
  return leg.length > 0 ? (leg.exitSpeed ?? 1) : 0
}

/**
 * Rejects a leg table whose speed jumps at a seam — including the wrap from
 * the last leg back to the first, which is a seam like any other because the
 * cycle repeats.
 *
 * This is the invariant the whole module exists to protect, so it is checked
 * rather than trusted: the old profiles were *only* wrong because nothing
 * ever compared the speed one stage ended at with the speed the next began
 * at. A ride that has to come to a stop mid-flight (a helicopter settling
 * onto its pad) expresses that by ending a leg at 0 next to a hold, not by
 * letting two cruising legs disagree.
 */
export function assertContinuousLegs(legs: readonly FlightLeg[]): void {
  if (legs.length === 0) throw new RangeError('航段表不能为空')
  legs.forEach((leg, index) => {
    if (leg.length < 0) throw new RangeError('航段长度不能为负')
    if (leg.length === 0 && (leg.holdSeconds ?? 0) <= 0) {
      throw new RangeError('停留航段必须给出正的 holdSeconds')
    }
    if (leg.length > 0 && entryOf(leg) === 0 && exitOf(leg) === 0) {
      throw new RangeError('有长度的航段两端速度不能都为 0——拆成加速段和减速段')
    }
    const next = legs[(index + 1) % legs.length]!
    if (Math.abs(exitOf(leg) - entryOf(next)) > 1e-9) {
      throw new RangeError(
        `航段 ${index} 出口速度 ${exitOf(leg)} 与航段 ${(index + 1) % legs.length} 入口速度 ${entryOf(next)} 不连续`,
      )
    }
  })
}

/**
 * Turns a leg table plus a cruise speed into a timeline.
 *
 * A moving leg of length `L` entering at `v0` and leaving at `v1` (both as
 * fractions of cruise speed `V`) takes `L / (V · (v0 + v1) / 2)` seconds —
 * mean speed times duration is distance, with the mean exact because the ramp
 * is linear in time. Integrating that ramp gives the distance covered part
 * way through, which is what `at()` reports as `progress`.
 */
export function buildFlightTimeline(
  legs: readonly FlightLeg[],
  cruiseSpeed: number,
): FlightTimeline {
  if (!(cruiseSpeed > 0)) throw new RangeError('巡航速度必须为正')
  assertContinuousLegs(legs)

  const legSeconds = legs.map((leg) => {
    if (leg.length === 0) return leg.holdSeconds ?? 0
    const meanSpeed = ((entryOf(leg) + exitOf(leg)) / 2) * cruiseSpeed
    return leg.length / meanSpeed
  })
  const cycleSeconds = legSeconds.reduce((total, seconds) => total + seconds, 0)
  const totalLength = legs.reduce((total, leg) => total + leg.length, 0)
  // Arc length already behind each leg, so a cursor can be turned back into a
  // position on one continuous curve.
  const lengthBefore: number[] = []
  legs.reduce((total, leg) => {
    lengthBefore.push(total)
    return total + leg.length
  }, 0)

  const timeline: FlightTimeline = {
    cycleSeconds,
    legSeconds,
    totalLength,
    arcProgressAt(elapsedSeconds: number): number {
      if (totalLength <= 0) return 0
      const cursor = timeline.at(elapsedSeconds)
      const leg = legs[cursor.index]!
      const covered = leg.length > 0 ? cursor.progress * leg.length : 0
      return (lengthBefore[cursor.index]! + covered) / totalLength
    },
    at(elapsedSeconds: number): FlightCursor {
      const phase = ((elapsedSeconds % cycleSeconds) + cycleSeconds) % cycleSeconds
      let remaining = phase
      for (let index = 0; index < legs.length; index += 1) {
        const seconds = legSeconds[index]!
        if (remaining >= seconds && index < legs.length - 1) {
          remaining -= seconds
          continue
        }
        const leg = legs[index]!
        const u = seconds > 0 ? Math.min(1, remaining / seconds) : 0
        if (leg.length === 0) return { index, progress: u, speedFraction: 0 }
        const v0 = entryOf(leg)
        const v1 = exitOf(leg)
        // Distance covered by a linear speed ramp, normalised by the leg's
        // own length: ∫₀ᵘ (v0 + (v1 − v0)·s) ds ÷ mean speed.
        const travelled = (v0 * u + ((v1 - v0) * u * u) / 2) / ((v0 + v1) / 2)
        return { index, progress: travelled, speedFraction: v0 + (v1 - v0) * u }
      }
      /* c8 ignore next */
      throw new Error('unreachable: 航段表为空')
    },
  }

  return timeline
}

export interface ArcLengthMap {
  /** Length of the whole curve, in world units. */
  readonly totalLength: number
  /** The curve parameter that lands `progress` (0..1) of the way along it. */
  uAt(progress: number): number
  /**
   * The inverse: how far along the curve, as a fraction of its length, the
   * parameter `u` sits.
   *
   * Needed to cut a leg boundary at a feature of the *curve* rather than at a
   * round number — the balloon's descent starts where its envelope starts
   * sinking, which is a fact about `u`, while the leg table is written in arc
   * length.
   */
  progressAt(u: number): number
}

/**
 * Measures a curve so it can be flown at a steady speed.
 *
 * Needed because a curve's natural parameter is almost never proportional to
 * distance. The balloon's wind path is the extreme case: it is a sum of
 * harmonics inside a `sin²` window, and swept at a constant rate of `u` its
 * speed varies more than sevenfold over one pass — which is precisely the
 * lurching this whole change is about. Sampling it once at build time and
 * inverting the cumulative length turns that into a steady drift.
 *
 * Sampling, not calculus, because the curves differ per ride and a table
 * built once per facility costs nothing. 512 segments keeps the worst-case
 * error on the shapes flown here well under a tenth of a world unit.
 */
export function measureArcLength(
  point: (u: number) => { x: number; y: number; z: number },
  samples = 512,
): ArcLengthMap {
  const cumulative = new Float64Array(samples + 1)
  let previous = point(0)
  for (let index = 1; index <= samples; index += 1) {
    const current = point(index / samples)
    cumulative[index] =
      cumulative[index - 1]! +
      Math.hypot(current.x - previous.x, current.y - previous.y, current.z - previous.z)
    previous = current
  }
  const totalLength = cumulative[samples]!

  return {
    totalLength,
    uAt(progress: number): number {
      if (totalLength <= 0) return 0
      const target = Math.min(Math.max(progress, 0), 1) * totalLength
      // Binary search for the segment holding `target`, then interpolate
      // inside it — the segments are short enough that a straight line
      // through one is indistinguishable from the curve.
      let low = 0
      let high = samples
      while (low < high) {
        const mid = (low + high) >> 1
        if (cumulative[mid]! < target) low = mid + 1
        else high = mid
      }
      if (low === 0) return 0
      const before = cumulative[low - 1]!
      const span = cumulative[low]! - before
      const withinSegment = span > 0 ? (target - before) / span : 0
      return (low - 1 + withinSegment) / samples
    },
    progressAt(u: number): number {
      if (totalLength <= 0) return 0
      const scaled = Math.min(Math.max(u, 0), 1) * samples
      const index = Math.min(samples - 1, Math.floor(scaled))
      const within = scaled - index
      const before = cumulative[index]!
      return (before + (cumulative[index + 1]! - before) * within) / totalLength
    },
  }
}

/**
 * Perimeter of an ellipse, to Ramanujan's second approximation.
 *
 * Exact enough for timing purposes (relative error below 1e-8 for every
 * aspect ratio these rides fly) and closed-form, so a circuit's duration does
 * not need a sampled table the way the balloon's wind path does.
 */
export function ellipsePerimeter(radiusX: number, radiusZ: number): number {
  const a = Math.abs(radiusX)
  const b = Math.abs(radiusZ)
  if (a + b === 0) return 0
  const h = ((a - b) / (a + b)) ** 2
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)))
}
