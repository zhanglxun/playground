import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { M3_FACILITY_DEFINITIONS } from '../../../data/m3Facilities'
import { paraglidingCycleSeconds } from '../motionProfiles'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'
import { createParaglidingModel, PARAGLIDING_FACILITY_MODELS } from './paraglidingModel'

const PARAGLIDING = M3_FACILITY_DEFINITIONS['paragliding']!
const GRID_CELL_SIZE = 2

const build = () =>
  createParaglidingModel({
    worldWidth: PARAGLIDING.footprint.width * GRID_CELL_SIZE,
    worldDepth: PARAGLIDING.footprint.height * GRID_CELL_SIZE,
    flightRange: 0,
  })

describe('paragliding facility model', () => {
  it('soars at footprint scale with no range, and across the park with one', () => {
    // M13 §11's two modes — see the balloon's equivalent test. The eight
    // reaches ±radiusX, so the world-scale wing works a far wider box.
    const local = createParaglidingModel({ worldWidth: 12, worldDepth: 12, flightRange: 0 })
    const world = createParaglidingModel({ worldWidth: 12, worldDepth: 12, flightRange: 44 })
    type Soar = Extract<typeof local.animation, { kind: 'glide-soar' }>
    const a = local.animation as Soar
    const b = world.animation as Soar

    expect(b.radiusX).toBeGreaterThan(a.radiusX * 2)
    expect(b.cruiseY).toBeGreaterThan(12)
    // The two lobes stay roughly round rather than flattening into a ribbon.
    expect(b.radiusZ).toBeCloseTo(b.radiusX / 2, 5)
    disposeFacilityModelParts(local)
    disposeFacilityModelParts(world)
  })

  it('registers under the modelKey the facility definition names', () => {
    expect(PARAGLIDING_FACILITY_MODELS[PARAGLIDING.modelKey]).toBeDefined()
  })

  it('exposes the glider as both animated root and camera follow target', () => {
    // The renderer's `followTarget ??= animatedRoot` fallback only covers the
    // inline builders, so a migrated ride must set this itself or camera
    // follow silently breaks. See the plan §0.
    const parts = build()
    expect(parts.animatedRoot).not.toBeNull()
    expect(parts.followTarget).toBe(parts.animatedRoot)
    disposeFacilityModelParts(parts)
  })

  it('soars a figure-eight rather than a flat circle', () => {
    // Reworked 2026-09-01 on admin feedback: `orbit-path` traced one flat
    // ellipse at constant height, which read as a carousel arm on a boom.
    const parts = build()
    expect(parts.animation?.kind).toBe('glide-soar')
    disposeFacilityModelParts(parts)
  })

  it('changes altitude and banks into its turns', () => {
    const parts = build()
    const glider = parts.animatedRoot!

    // Derived, not a constant: the lap now takes as long as its own path
    // needs at the glider's cruise speed, so a world-scale eight is flown for
    // longer rather than faster (see flightTiming.ts).
    const cycle = paraglidingCycleSeconds(
      parts.animation as Extract<typeof parts.animation, { kind: 'glide-soar' }>,
    )
    const samples: Array<{ y: number; bank: number }> = []
    for (let step = 0; step < 24; step += 1) {
      tickFacilityModel(parts, cycle / 24, true, 1, 1)
      samples.push({ y: glider.position.y, bank: glider.rotation.z })
    }

    const heights = samples.map((s) => s.y)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.5)

    // A wing that never rolls is the failure mode this guards: `rotation.y = …`
    // alone would leave it flat through every turn.
    const banks = samples.map((s) => s.bank)
    expect(Math.max(...banks)).toBeGreaterThan(0.05)
    expect(Math.min(...banks)).toBeLessThan(-0.05)
    disposeFacilityModelParts(parts)
  })

  it('flies clear of the launch platform, which must not sit on the entrance tile', () => {
    // The bug this locks down: at a 6×6 footprint the entrance flag stands at
    // z = 7.0, and the old radius-2.1 rock centred at z ≈ 6.5 contained it.
    const parts = build()
    const rock = parts.group.children.find(
      (child) => child instanceof THREE.Mesh && child.geometry instanceof THREE.CylinderGeometry,
    ) as THREE.Mesh<THREE.CylinderGeometry> | undefined
    expect(rock).toBeDefined()
    const farEdgeZ = rock!.position.z + rock!.geometry.parameters.radiusBottom
    const entranceZ =
      (PARAGLIDING.entranceOffset.y + 0.5 - PARAGLIDING.footprint.height / 2) * GRID_CELL_SIZE
    expect(farEdgeZ).toBeLessThan(entranceZ - 0.5)
    disposeFacilityModelParts(parts)
  })

  it('circles while running and holds its pose when parked', () => {
    const parts = build()
    const glider = parts.animatedRoot!
    const start = glider.position.clone()

    tickFacilityModel(parts, 4, true, 1, 1)
    expect(glider.position.distanceTo(start)).toBeGreaterThan(0)

    const airborne = glider.position.clone()
    tickFacilityModel(parts, 4, false, 1, 1)
    expect(glider.position.equals(airborne)).toBe(true)
    disposeFacilityModelParts(parts)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(parts.materials.length).toBeGreaterThan(0)
    expect(parts.geometries.length).toBeGreaterThan(0)
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
