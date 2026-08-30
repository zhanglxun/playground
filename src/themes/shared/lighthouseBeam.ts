import * as THREE from 'three'

/**
 * Shared lighthouse light-beam builder.
 *
 * Every theme's lighthouse used to hand-roll its own beam cone, which is how
 * Sydney's ended up only 10 world units long (visibly cut off over open
 * water, nowhere near the shore it was meant to sweep across) while New
 * Zealand's had already been tuned separately and never got the same fix.
 * One shared builder means a length/clearance fix here reaches every
 * lighthouse that exists now and any added later — nobody has to remember to
 * port a fix across theme files by hand.
 *
 * It also bakes in a real lesson from New Zealand's Cook Strait lighthouse:
 * a beam that is both long and tilted down can dip low enough, once you
 * account for its own radius, that it visually intersects the water along
 * its length and reads as a solid wedge lying on the sea rather than a beam
 * in the air (see the history in `createCookStraitLighthouse`). This builder
 * clamps `length` against `originHeight`/`groundY`/`tiltRadians` so that
 * mistake isn't something each new call site has to rediscover.
 */
export interface LighthouseBeamOptions {
  /** Emissive, transparent material for the beam mesh(es). Themes keep their own colour/opacity tuning. */
  material: THREE.Material
  /** Requested reach, in world units, from the lamp outward. May be shortened — see class doc. */
  length: number
  /** Beam radius at its far end; the cone tapers from a point at the lamp. */
  farRadius: number
  /** World Y the beam originates from — the lantern room's height. */
  originHeight: number
  /** World Y of the water/ground surface the beam must stay clear of. */
  groundY: number
  /** Downward tilt in radians (0 = perfectly horizontal). Default 0. */
  tiltRadians?: number
  /** Emit two beams pointing in opposite directions (a "bowtie") instead of one sweeping cone. Default false. */
  doubleSided?: boolean
  /** Radial segment count for the cone(s). Default 10. */
  radialSegments?: number
}

/**
 * Builds the beam as a `THREE.Group` already positioned so the apex sits at
 * the group's own local origin — place that origin at the lantern room and
 * rotate the returned group's `rotation.y` each frame to sweep it.
 */
export function createLighthouseBeam(options: LighthouseBeamOptions): THREE.Group {
  const {
    material,
    farRadius,
    originHeight,
    groundY,
    tiltRadians = 0,
    doubleSided = false,
    radialSegments = 10,
  } = options

  // Clamp so the beam's lowest visible point — its centreline drop from the
  // tilt, plus its own radius at the far end — stays above the water/ground
  // with a visible safety margin, no matter how long a caller asks for.
  const margin = farRadius * 0.6
  const clearance = Math.max(0, originHeight - groundY - farRadius - margin)
  const maxLengthByTilt = tiltRadians > 0.001 ? clearance / Math.sin(tiltRadians) : Infinity
  const length = Math.max(4, Math.min(options.length, maxLengthByTilt))

  const group = new THREE.Group()
  group.name = 'Lighthouse Beam'

  const sides = doubleSided ? ([-1, 1] as const) : ([1] as const)
  for (const side of sides) {
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(farRadius, length, radialSegments, 1, true),
      material,
    )
    // Point the cone outward along local X (apex at the origin, base at
    // +/-X), matching how every lighthouse here already lays out its tower.
    beam.rotation.z = (side * Math.PI) / 2
    // Same sign on both sides when double-sided — matches the pre-existing,
    // visually-checked New Zealand beam this was ported from; flipping the
    // sign per side tilted one half up instead of down.
    if (tiltRadians !== 0) beam.rotation.x = -tiltRadians
    beam.position.x = side * (length / 2)
    beam.castShadow = false
    beam.receiveShadow = false
    beam.userData.skipShadow = true
    group.add(beam)
  }

  return group
}
