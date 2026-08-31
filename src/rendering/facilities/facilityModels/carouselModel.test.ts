import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { CAROUSEL_FACILITY_MODELS, createCarouselModel } from './carouselModel'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { applyRideAnimation, tickFacilityModel } from './facilityModelRuntime'

const CAROUSEL = FACILITY_DEFINITIONS['carousel']!
const GRID_CELL_SIZE = 2

function buildCarousel(
  width: number = CAROUSEL.footprint.width,
  height: number = CAROUSEL.footprint.height,
) {
  return createCarouselModel({
    worldWidth: width * GRID_CELL_SIZE,
    worldDepth: height * GRID_CELL_SIZE,
  })
}

/**
 * The theme skin layer (`art-carousel`, `jungle-carousel`,
 * `lion-dance-carousel`, `market-carousel`) is deliberately *not* retested
 * here: `PlacedFacilityRenderer.themeSkin.test.ts` already drives all four
 * through the renderer, and it passing unchanged after this migration is the
 * evidence that skins still append onto a registry-built model.
 */
describe('carousel facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(CAROUSEL_FACILITY_MODELS[CAROUSEL.modelKey]).toBeDefined()
  })

  it('exposes the animated ride root as both animated root and follow target', () => {
    const parts = buildCarousel()
    expect(parts.animatedRoot).not.toBeNull()
    expect(parts.animatedRoot!.name).toBe('Carousel Animated Ride')
    // Equivalence with the pre-migration `animatedRoot ?? …` fallback.
    expect(parts.followTarget).toBe(parts.animatedRoot)
    disposeFacilityModelParts(parts)
  })

  it('declares the gallop animation the shared runtime knows how to drive', () => {
    const parts = buildCarousel()
    expect(parts.animation).toEqual({
      kind: 'carousel-gallop',
      spinSpeed: 0.75,
      bobAmplitude: 0.15,
      bobSpeed: 2.1,
    })
    disposeFacilityModelParts(parts)
  })

  it('stashes bob metadata on the mounts so they gallop out of step', () => {
    const parts = buildCarousel()
    const mounts = parts.animatedRoot!.children.filter(
      (child) => typeof child.userData.bobPhase === 'number',
    )
    expect(mounts.length).toBeGreaterThan(1)
    // Out of step with each other is the whole point — a shared phase would
    // make every horse rise and fall together.
    const phases = new Set(mounts.map((mount) => mount.userData.bobPhase as number))
    expect(phases.size).toBe(mounts.length)
    for (const mount of mounts) expect(typeof mount.userData.bobBaseY).toBe('number')
    disposeFacilityModelParts(parts)
  })

  it('spins and bobs when the shared runtime ticks it as running', () => {
    const parts = buildCarousel()
    const root = parts.animatedRoot!
    const mount = root.children.find((child) => typeof child.userData.bobPhase === 'number')!
    const baseY = mount.userData.bobBaseY as number

    tickFacilityModel(parts, 1, true, 1, 1)
    expect(root.rotation.y).toBeCloseTo(0.75, 10)
    expect(mount.position.y).not.toBe(baseY)

    // Parked rides hold their pose.
    const pose = root.rotation.y
    tickFacilityModel(parts, 1, false, 1, 1)
    expect(root.rotation.y).toBe(pose)
    disposeFacilityModelParts(parts)
  })

  it('leaves the platform and canopy still while the mounts bob', () => {
    const parts = buildCarousel()
    const root = parts.animatedRoot!
    const fixed = root.children.filter((child) => child.userData.bobPhase === undefined)
    expect(fixed.length).toBeGreaterThan(0)
    const before = fixed.map((child) => child.position.y)

    applyRideAnimation(root, parts.animation!, 1.7)

    expect(fixed.map((child) => child.position.y)).toEqual(before)
    disposeFacilityModelParts(parts)
  })

  it('scales with its reserved footprint', () => {
    const small = buildCarousel(2, 2)
    const large = buildCarousel(6, 6)
    const forecourtRadius = (parts: THREE.BufferGeometry) => {
      parts.computeBoundingBox()
      const box = parts.boundingBox!
      return box.max.x - box.min.x
    }
    // First geometry is the paved forecourt, sized from `size`.
    expect(forecourtRadius(large.geometries[0]!)).toBeCloseTo(
      forecourtRadius(small.geometries[0]!) * 3,
      6,
    )
    disposeFacilityModelParts(small)
    disposeFacilityModelParts(large)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = buildCarousel()
    expect(parts.materials.length).toBeGreaterThan(0)
    expect(parts.geometries.length).toBeGreaterThan(0)
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
