import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { M3_FACILITY_DEFINITIONS } from '../../data/m3Facilities'
import type { FacilityInstance } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { PlacedFacilityRenderer } from './PlacedFacilityRenderer'

/**
 * M11: 仙人掌绿洲驿站 / 热气球 / 滑翔伞。 See
 * docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §3.
 */
describe('PlacedFacilityRenderer M11 new facilities', () => {
  const definitions = { ...FACILITY_DEFINITIONS, ...M3_FACILITY_DEFINITIONS }

  const createFacility = (
    id: string,
    definitionId: FacilityInstance['definitionId'],
    status: FacilityInstance['status'] = 'running',
  ): FacilityInstance => ({
    id,
    definitionId,
    gridPosition: { x: 10, y: 10 },
    rotation: 0,
    status,
    entranceNodeId: undefined,
    level: 1,
    durability: 100,
    queueVisitorIds: [],
    ridingVisitorIds: [],
    totalRevenue: 0,
  })

  const createSceneAndRenderer = () => {
    const scene = new THREE.Scene()
    const grid = new MapGrid({
      width: 30,
      height: 30,
      cellSize: 2,
      originWorldX: -30,
      originWorldZ: -30,
      buildableRadius: 28,
    })
    return { scene, renderer: new PlacedFacilityRenderer(scene, grid, definitions, 0) }
  }

  it('renders the oasis rest stop as a static public facility with a shade canopy and cactus cluster', () => {
    const { scene, renderer } = createSceneAndRenderer()
    renderer.sync([createFacility('oasis-1', 'oasis-rest-stop')])

    const facility = scene.getObjectByName('Facility oasis-1')
    expect(facility).toBeDefined()
    expect(
      facility?.getObjectByName('Oasis Rest Stop Shade Canopy')?.children.length,
    ).toBeGreaterThan(0)
    expect(
      facility?.getObjectByName('Oasis Rest Stop Cactus Cluster')?.children.length,
    ).toBeGreaterThan(0)
    // Static amenity: no follow target, matching bench/toilet/trash-bin.
    expect(renderer.getFollowWorldPosition('oasis-1')).toBeNull()

    renderer.dispose()
  })

  it('flies the hot air balloon up and off its pad while running, and dims the burner when idle', () => {
    const { scene, renderer } = createSceneAndRenderer()
    renderer.sync([createFacility('balloon-1', 'hot-air-balloon', 'running')])

    const facility = scene.getObjectByName('Facility balloon-1')
    const rig = facility?.getObjectByName('Hot Air Balloon Rig')
    expect(rig).toBeDefined()
    expect(
      facility?.getObjectByName('Hot Air Balloon Queue Railing')?.children.length,
    ).toBeGreaterThan(0)

    const restingY = rig!.position.y
    // The tethering cables are gone with the tether itself (M11 §9.1 item 1):
    // horizontal drift is the motion cue now.
    //
    // Sampled over a long window rather than a named cycle length: in game the
    // balloon flies a map-scale tour whose duration is derived from how far it
    // actually travels, so there is no constant here to divide by any more.
    // The claims are unchanged — it climbs well clear of the pad, and it
    // wanders clear of its own 4x4 footprint (half-width 4 at cellSize 2)
    // rather than bobbing in place.
    let peakDrift = 0
    let peakHeight = restingY
    for (let step = 0; step < 600; step += 1) {
      renderer.update(0.4)
      peakDrift = Math.max(peakDrift, Math.hypot(rig!.position.x, rig!.position.z))
      peakHeight = Math.max(peakHeight, rig!.position.y)
    }
    expect(peakHeight).toBeGreaterThan(restingY + 1)
    expect(peakDrift).toBeGreaterThan(4)

    const followed = renderer.getFollowWorldPosition('balloon-1')
    expect(followed).not.toBeNull()

    renderer.sync([createFacility('balloon-1', 'hot-air-balloon', 'idle')])
    // Long enough for the balloon to fly itself home first: the burner stays
    // lit all the way down, and only dims once the basket is back on the pad.
    // Dimming it the instant the queue empties would leave a lit-out balloon
    // still crossing the park.
    for (let step = 0; step < 3000; step += 1) renderer.update(0.1)
    const burnerMaterial = (() => {
      let material: THREE.MeshStandardMaterial | undefined
      rig!.traverse((child) => {
        if (
          child instanceof THREE.Mesh &&
          (child.material as THREE.MeshStandardMaterial).emissive
        ) {
          const candidate = child.material as THREE.MeshStandardMaterial
          if (candidate.color.getHex() === 0xffb347) material = candidate
        }
      })
      return material
    })()
    expect(burnerMaterial?.emissiveIntensity).toBeLessThan(1.6)

    renderer.dispose()
  })

  it('lights the balloon burner halo and envelope lantern only after dark, with no new real lights', () => {
    const { scene, renderer } = createSceneAndRenderer()
    renderer.sync([createFacility('balloon-2', 'hot-air-balloon', 'running')])

    const rig = scene.getObjectByName('Facility balloon-2')?.getObjectByName('Hot Air Balloon Rig')
    let halo: THREE.Sprite | undefined
    let envelope: THREE.MeshStandardMaterial | undefined
    rig?.traverse((child) => {
      if (child instanceof THREE.Sprite) halo = child
      if (child instanceof THREE.Mesh) {
        const material = child.material as THREE.MeshStandardMaterial
        if (material.vertexColors) envelope = material
      }
    })
    expect(halo).toBeDefined()
    expect(envelope).toBeDefined()

    renderer.update(0.5, 1)
    expect(halo!.material.opacity).toBeCloseTo(0, 5)
    expect(halo!.visible).toBe(false)
    expect(envelope!.emissiveIntensity).toBeCloseTo(0, 5)

    renderer.update(0.5, 0)
    expect(halo!.material.opacity).toBeGreaterThan(0.3)
    expect(halo!.visible).toBe(true)
    expect(envelope!.emissiveIntensity).toBeGreaterThan(0.2)

    // Hard performance rule (docs/planning/建模视觉升级实施计划.md §8): night
    // lighting is sprites and emissive only, never extra real lights.
    let lightCount = 0
    scene.traverse((object) => {
      if (object instanceof THREE.Light) lightCount += 1
    })
    expect(lightCount).toBe(0)

    renderer.dispose()
  })

  it('gives two balloons different, save-stable envelope palettes', () => {
    const { scene, renderer } = createSceneAndRenderer()
    const readEnvelopeColors = (facilityId: string): number[] => {
      const rig = scene
        .getObjectByName(`Facility ${facilityId}`)
        ?.getObjectByName('Hot Air Balloon Rig')
      let colors: number[] = []
      rig?.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return
        if (!(child.material as THREE.MeshStandardMaterial).vertexColors) return
        colors = Array.from(child.geometry.getAttribute('color').array as Float32Array)
      })
      return colors
    }

    renderer.sync([
      createFacility('balloon-a', 'hot-air-balloon'),
      // 'balloon-h' hashes to a different palette than 'balloon-a'.
      createFacility('balloon-h', 'hot-air-balloon'),
    ])
    const first = readEnvelopeColors('balloon-a')
    const second = readEnvelopeColors('balloon-h')
    expect(first.length).toBeGreaterThan(0)
    expect(second.length).toBe(first.length)
    expect(second).not.toEqual(first)

    // Rebuilding the same facility id (i.e. a save reload) reproduces it.
    renderer.dispose()
    const rebuilt = createSceneAndRenderer()
    rebuilt.renderer.sync([createFacility('balloon-a', 'hot-air-balloon')])
    let rebuiltColors: number[] = []
    rebuilt.scene
      .getObjectByName('Facility balloon-a')
      ?.getObjectByName('Hot Air Balloon Rig')
      ?.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return
        if (!(child.material as THREE.MeshStandardMaterial).vertexColors) return
        rebuiltColors = Array.from(child.geometry.getAttribute('color').array as Float32Array)
      })
    expect(rebuiltColors).toEqual(first)

    rebuilt.renderer.dispose()
  })

  it('loops the paraglider around its flight path while running, above a static launch platform', () => {
    const { scene, renderer } = createSceneAndRenderer()
    renderer.sync([createFacility('glide-1', 'paragliding', 'running')])

    const facility = scene.getObjectByName('Facility glide-1')
    const glider = facility?.getObjectByName('Paragliding Glider')
    expect(glider).toBeDefined()
    expect(facility?.getObjectByName('Paragliding Launch Deck')?.children.length).toBeGreaterThan(0)

    const startPosition = glider!.position.clone()
    renderer.update(3)
    expect(glider!.position.distanceTo(startPosition)).toBeGreaterThan(0)
    // Flies well above the ground, not skimming the launch platform.
    expect(glider!.position.y).toBeGreaterThan(3)

    renderer.dispose()
  })
})
