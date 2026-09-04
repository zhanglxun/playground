import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { BIPLANE_RUNWAY_FACILITY_MODELS, createBiplaneRunwayModel } from './biplaneRunwayModel'
import { runwayFlightCycleSeconds } from '../motionProfiles'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'

const RIDE = FACILITY_DEFINITIONS['biplane-runway']!
const GRID_CELL_SIZE = 2

const build = (flightRange = 0) =>
  createBiplaneRunwayModel({
    worldWidth: RIDE.footprint.width * GRID_CELL_SIZE,
    worldDepth: RIDE.footprint.height * GRID_CELL_SIZE,
    flightRange,
  })

type RunwayFlight = Extract<ReturnType<typeof build>['animation'], { kind: 'runway-flight' }>

describe('biplane runway facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(BIPLANE_RUNWAY_FACILITY_MODELS[RIDE.modelKey]).toBeDefined()
  })

  it('exposes the aircraft as both animated root and camera follow target', () => {
    const parts = build()
    expect(parts.animatedRoot).not.toBeNull()
    expect(parts.followTarget).toBe(parts.animatedRoot)
    disposeFacilityModelParts(parts)
  })

  it('declares a runway-flight sized to the strip it actually drew', () => {
    const parts = build()
    expect(parts.animation?.kind).toBe('runway-flight')
    const animation = parts.animation as RunwayFlight
    const box = new THREE.Box3().setFromObject(parts.group.getObjectByName('Runway Strip')!)
    // The take-off roll must fit on the tarmac that is drawn, or the aircraft
    // rotates off the end of its own runway. Measured on the longer world
    // axis: the whole airfield is turned a quarter turn, so the strip's length
    // lies along X once placed.
    const drawn = Math.max(box.max.x - box.min.x, box.max.z - box.min.z)
    expect(animation.runwayLength).toBeLessThanOrEqual(drawn)
    disposeFacilityModelParts(parts)
  })

  it('is built nose-toward +Z, and turned a quarter turn to run east–west', () => {
    // Two separate things, both easy to break. The airframe is authored along
    // +Z like every other flying model, because that is the frame the poses
    // are written in — the propeller is the furthest thing forward. The
    // airfield as a whole is then rotated so the take-off reads right-to-left
    // across the screen instead of pointing away from the camera.
    const parts = build()
    expect(parts.animatedRoot!.getObjectByName('Propeller')!.position.z).toBeGreaterThan(0)
    const field = parts.group.getObjectByName('Airfield')!
    expect(field.rotation.y).toBeCloseTo(-Math.PI / 2, 6)
    disposeFacilityModelParts(parts)
  })

  it('gives the strip real thickness instead of painting it on the ground', () => {
    // The facility origin sits exactly on `groundSurfaceY` and the build grid
    // draws at +0.035 — a flat quad at y = 0 z-fights with both (M12).
    const parts = build()
    const box = new THREE.Box3().setFromObject(parts.group.getObjectByName('Runway Strip')!)
    expect(box.min.y).toBeCloseTo(0, 6)
    expect(box.max.y).toBeGreaterThan(0.035)
    disposeFacilityModelParts(parts)
  })

  it('parks on the threshold, wheels on the tarmac, before it has ever run', () => {
    const parts = build()
    const animation = parts.animation as RunwayFlight
    const plane = parts.animatedRoot!
    expect(plane.position.y).toBeCloseTo(animation.restY, 6)
    expect(plane.position.z).toBeCloseTo(-animation.runwayLength / 2, 6)
    disposeFacilityModelParts(parts)
  })

  it('spins the propeller about the aircraft’s forward axis, only while flying', () => {
    // A nose propeller turns about Z, not Y — the case the first draft of the
    // spinning-part API would have got wrong by hard-coding an axis.
    const parts = build()
    expect(parts.spinningParts.map((part) => part.axis)).toEqual(['z'])

    tickFacilityModel(parts, 1, true, 1, 1)
    expect(parts.spinningParts[0]!.object.rotation.z).not.toBe(0)
    expect(parts.spinningParts[0]!.object.rotation.y).toBe(0)

    // It keeps turning while the aeroplane flies itself home after the queue
    // dries up, and stops once the aircraft is back on the threshold.
    tickFacilityModel(parts, runwayFlightCycleSeconds(parts.animation as RunwayFlight), false, 1, 1)
    const parked = parts.spinningParts[0]!.object.rotation.z
    tickFacilityModel(parts, 5, false, 1, 1)
    expect(parts.spinningParts[0]!.object.rotation.z).toBe(parked)
    disposeFacilityModelParts(parts)
  })

  it('rolls, flies and returns to the threshold over one cycle', () => {
    const parts = build()
    const plane = parts.animatedRoot!
    const animation = parts.animation as RunwayFlight
    // Walked rather than sampled at fixed phases: each leg is now timed by how
    // far it actually is, so naming phase fractions here would re-introduce
    // exactly the hand-picked constants that made the aeroplane fly final at
    // twice its cruising speed.
    const cycle = runwayFlightCycleSeconds(animation)
    const step = cycle / 500
    const half = animation.runwayLength / 2
    const flight = Array.from({ length: 500 }, () => {
      tickFacilityModel(parts, step, true, 1, 1)
      return { y: plane.position.y, z: plane.position.z }
    })

    // A take-off roll: on the ground, moving down the strip.
    const rolling = flight.filter(
      (pose) => pose.y <= animation.restY + 1e-9 && pose.z > -half + 0.01,
    )
    expect(rolling.length).toBeGreaterThan(10)

    // A circuit: level at cruise for a good stretch of the lap.
    const cruising = flight.filter((pose) => Math.abs(pose.y - animation.cruiseY) < 1e-6)
    expect(cruising.length).toBeGreaterThan(50)

    // Back on the threshold at the end of the cycle.
    const last = flight[flight.length - 1]!
    expect(last.y).toBeCloseTo(animation.restY, 5)
    expect(last.z).toBeCloseTo(-half, 3)
    disposeFacilityModelParts(parts)
  })

  it('flies a footprint-scale circuit with no range, and a world-scale one with', () => {
    const local = build().animation as RunwayFlight
    const world = build(60).animation as RunwayFlight
    expect(world.radiusX).toBeGreaterThan(local.radiusX * 3)
    expect(world.cruiseY).toBeGreaterThan(12)
    // The runway itself does not grow with the tour — the strip is sized by
    // the footprint the player paid for, the spectacle by the lap.
    expect(world.runwayLength).toBeCloseTo(local.runwayLength, 6)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(parts.geometries.length).toBeGreaterThan(0)
    expect(parts.runningLights.length).toBeGreaterThan(0)
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
