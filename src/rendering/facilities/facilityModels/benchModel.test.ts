import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { BENCH_FACILITY_MODELS, createBenchModel } from './benchModel'
import { disposeFacilityModelParts } from './facilityModelCtx'
import type { FacilityModelParts } from './facilityModelTypes'

const BENCH = FACILITY_DEFINITIONS['bench']!
const GRID_CELL_SIZE = 2

function buildBench(
  width: number = BENCH.footprint.width,
  height: number = BENCH.footprint.height,
) {
  return createBenchModel({
    worldWidth: width * GRID_CELL_SIZE,
    worldDepth: height * GRID_CELL_SIZE,
  })
}

/** X extent of the first seat slat — the dimension derived from `worldWidth`. */
function slatWidth(parts: FacilityModelParts): number {
  const geometry = parts.geometries[0]!
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  return box.max.x - box.min.x
}

describe('bench facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(BENCH_FACILITY_MODELS[BENCH.modelKey]).toBeDefined()
  })

  it('builds the slats, backrest, legs and armrests in one detail group', () => {
    const parts = buildBench()
    const details = parts.group.getObjectByName('Bench slats and armrests')
    expect(details).toBeDefined()
    // 4 seat slats + 3 backrest slats + 2 sides × (leg, post, armrest) + 1 stretcher.
    expect(details!.children).toHaveLength(14)
    disposeFacilityModelParts(parts)
  })

  it('is a static prop — no animation, running lights or night glow', () => {
    const parts = buildBench()
    expect(parts.animatedRoot).toBeNull()
    expect(parts.animation).toBeNull()
    expect(parts.followTarget).toBeNull()
    expect(parts.runningLights).toHaveLength(0)
    expect(parts.nightGlow).toBeNull()
    disposeFacilityModelParts(parts)
  })

  it('scales with its reserved footprint rather than using fixed dimensions', () => {
    // The regression this guards: a builder that ignores worldWidth renders
    // the same size on a 1×1 pad as on a 4×1 one, which is exactly the kind
    // of scale inconsistency the model gallery exists to catch.
    const narrow = buildBench(1, 1)
    const wide = buildBench(4, 1)

    // First geometry is a seat slat, whose width is derived from worldWidth.
    expect(slatWidth(wide)).toBeCloseTo(slatWidth(narrow) * 4, 6)

    disposeFacilityModelParts(narrow)
    disposeFacilityModelParts(wide)
  })

  it('tracks its three materials and releases everything on dispose', () => {
    const parts = buildBench()
    expect(parts.materials).toHaveLength(3)
    expect(parts.geometries.length).toBeGreaterThan(0)
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
