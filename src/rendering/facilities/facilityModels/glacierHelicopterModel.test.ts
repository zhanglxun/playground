import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'
import {
  createGlacierHelicopterModel,
  GLACIER_HELICOPTER_FACILITY_MODELS,
} from './glacierHelicopterModel'

const RIDE = FACILITY_DEFINITIONS['glacier-helicopter']!
const GRID_CELL_SIZE = 2

const build = (flightRange = 0) =>
  createGlacierHelicopterModel({
    worldWidth: RIDE.footprint.width * GRID_CELL_SIZE,
    worldDepth: RIDE.footprint.height * GRID_CELL_SIZE,
    flightRange,
  })

describe('glacier helicopter facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(GLACIER_HELICOPTER_FACILITY_MODELS[RIDE.modelKey]).toBeDefined()
  })

  it('exposes the airframe as both animated root and camera follow target', () => {
    const parts = build()
    expect(parts.animatedRoot).not.toBeNull()
    expect(parts.followTarget).toBe(parts.animatedRoot)
    disposeFacilityModelParts(parts)
  })

  it('declares the heli-tour animation sized from its own footprint', () => {
    const parts = build()
    expect(parts.animation?.kind).toBe('heli-tour')
    const animation = parts.animation as Extract<typeof parts.animation, { kind: 'heli-tour' }>
    expect(animation.cruiseY).toBeGreaterThan(animation.restY)
    expect(animation.radiusX).toBeGreaterThan(0)
    expect(animation.radiusZ).toBeGreaterThan(0)
    disposeFacilityModelParts(parts)
  })

  it('is built nose-toward +Z', () => {
    // The convention every pose in motionProfiles assumes: heading 0 faces
    // +Z. Build it the other way round and the machine flies tail-first for
    // the whole lap — the carousel shipped exactly that bug once, with the
    // horses' phase out by 180°.
    //
    // Asserted via the silhouette rather than a magic number: a helicopter's
    // tail boom is much longer than its nose, so the airframe must reach
    // noticeably further along -Z than +Z.
    const parts = build()
    const box = new THREE.Box3().setFromObject(parts.animatedRoot!)
    expect(Math.abs(box.min.z)).toBeGreaterThan(box.max.z * 1.5)
    disposeFacilityModelParts(parts)
  })

  it('gives the pad real thickness instead of laying it flat on the ground', () => {
    // The facility group's origin is exactly `groundSurfaceY` and the build
    // grid draws at +0.035, so a pad drawn as a plane at y = 0 z-fights with
    // both — the M12 flickering-plinth bug. Asserted on the pad alone rather
    // than the whole model: the airframe's rotated cones inflate a
    // whole-model AABB well below the geometry that is actually there.
    const parts = build()
    const pad = parts.group.children.find((child) => child.name === 'Helipad')!
    const box = new THREE.Box3().setFromObject(pad)
    // Flush with the ground, never sunk below it...
    expect(box.min.y).toBeCloseTo(0, 6)
    // ...and its top face clear of the build-grid line at +0.035.
    expect(box.max.y).toBeGreaterThan(0.035)
    disposeFacilityModelParts(parts)
  })

  it('parks the airframe on the pad before it has ever run', () => {
    // `applyRideAnimation` only writes a pose while the ride is running, so
    // an idle machine keeps its build-time position. Left at the origin the
    // skids sit 0.14 below the pad's top face and the helicopter reads as
    // sunk into its own pad for as long as nobody rides it.
    const parts = build()
    const animation = parts.animation as Extract<typeof parts.animation, { kind: 'heli-tour' }>
    expect(parts.animatedRoot!.position.y).toBeCloseTo(animation.restY, 6)
    disposeFacilityModelParts(parts)
  })

  it('spins the main rotor about Y and the tail rotor about X, only while running', () => {
    const parts = build()
    const axes = parts.spinningParts.map((part) => part.axis)
    expect(axes).toContain('y')
    // The case a hard-coded `rotation.y` would have silently got wrong.
    expect(axes).toContain('x')

    tickFacilityModel(parts, 1, true, 1, 1)
    for (const part of parts.spinningParts) {
      expect(part.object.rotation[part.axis]).not.toBe(0)
    }

    const frozen = parts.spinningParts.map((part) => part.object.rotation[part.axis])
    tickFacilityModel(parts, 1, false, 1, 1)
    parts.spinningParts.forEach((part, index) => {
      expect(part.object.rotation[part.axis]).toBe(frozen[index])
    })
    disposeFacilityModelParts(parts)
  })

  it('lifts off vertically, tours, and comes back to the pad while running', () => {
    const parts = build()
    const heli = parts.animatedRoot!
    const animation = parts.animation as Extract<typeof parts.animation, { kind: 'heli-tour' }>

    // Mid-climb: off the ground but still exactly over the pad.
    tickFacilityModel(parts, 24 * 0.14, true, 1, 1)
    expect(heli.position.y).toBeGreaterThan(animation.restY)
    expect(Math.hypot(heli.position.x, heli.position.z)).toBeCloseTo(0, 5)

    // Mid-tour: out over the park.
    tickFacilityModel(parts, 24 * 0.36, true, 1, 1)
    expect(Math.hypot(heli.position.x, heli.position.z)).toBeGreaterThan(1)

    // End of cycle: parked again.
    tickFacilityModel(parts, 24 * 0.49, true, 1, 1)
    expect(heli.position.y).toBeCloseTo(animation.restY, 5)
    expect(Math.hypot(heli.position.x, heli.position.z)).toBeCloseTo(0, 5)
    disposeFacilityModelParts(parts)
  })

  it('flies a footprint-scale loop with no range, and a world-scale one with', () => {
    // The two modes of M13 §11. The gallery passes 0 — cells there are ~26.6
    // apart, so a real tour would fly through the models on either side — and
    // must keep the loop the model was signed off on. The game passes a
    // map-clamped range and the machine crosses the park, which also means it
    // has to climb clear of terrain it never used to fly over.
    const galleryParts = build()
    const worldParts = build(40)
    type HeliTour = Extract<typeof galleryParts.animation, { kind: 'heli-tour' }>
    const gallery = galleryParts.animation as HeliTour
    const world = worldParts.animation as HeliTour

    expect(world.radiusX).toBeGreaterThan(gallery.radiusX * 3)
    expect(world.cruiseY).toBeGreaterThan(gallery.cruiseY * 2)
    // Tall enough to clear New Zealand's 12-unit hills, which the
    // footprint-scale cruise is not.
    expect(gallery.cruiseY).toBeLessThan(12)
    expect(world.cruiseY).toBeGreaterThan(12)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(parts.geometries.length).toBeGreaterThan(0)
    expect(parts.runningLights.length).toBeGreaterThan(0)
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
