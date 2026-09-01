import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { COTTAGE_CLUSTER_FACILITY_MODELS, createCottageClusterModel } from './cottageClusterModel'
import { disposeFacilityModelParts } from './facilityModelCtx'

const CLUSTER = FACILITY_DEFINITIONS['cottage-cluster']!
const GRID_CELL_SIZE = 2
const build = (facilityId = 'cottage-1') =>
  createCottageClusterModel({
    worldWidth: CLUSTER.footprint.width * GRID_CELL_SIZE,
    worldDepth: CLUSTER.footprint.height * GRID_CELL_SIZE,
    facilityId,
  })

/** Matches `Cottage 1`..`Cottage 3` but not `Cottage Cluster Trees`. */
const COTTAGE_NAME = /^Cottage \d+$/

const wallColours = (parts: ReturnType<typeof build>) =>
  parts.group.children
    .filter((child) => COTTAGE_NAME.test(child.name))
    .map((house) => {
      const wall = house.children[0] as THREE.Mesh
      return (wall.material as THREE.MeshStandardMaterial).color.getHex()
    })

describe('cottage cluster facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(COTTAGE_CLUSTER_FACILITY_MODELS[CLUSTER.modelKey]).toBeDefined()
  })

  it('builds three cottages and a grove, as one placeable piece', () => {
    const parts = build()
    const houses = parts.group.children.filter((child) => COTTAGE_NAME.test(child.name))
    expect(houses).toHaveLength(3)
    expect(parts.group.getObjectByName('Cottage Cluster Trees')).toBeDefined()
    disposeFacilityModelParts(parts)
  })

  it('paints each cottage in the cluster a different colour', () => {
    const parts = build()
    expect(new Set(wallColours(parts)).size).toBe(3)
    disposeFacilityModelParts(parts)
  })

  it('varies colour between facilities but never within one', () => {
    // Deterministic per id, the same contract as the hot air balloon's
    // palette: two clusters side by side look different, and a reloaded save
    // repaints neither.
    const a = build('cottage-1')
    const b = build('cottage-1')
    const c = build('cottage-2')
    expect(wallColours(a)).toEqual(wallColours(b))
    expect(wallColours(a)).not.toEqual(wallColours(c))
    disposeFacilityModelParts(a)
    disposeFacilityModelParts(b)
    disposeFacilityModelParts(c)
  })

  it('is static scenery — no animation, running lights or night glow', () => {
    const parts = build()
    expect(parts.animation).toBeNull()
    expect(parts.animatedRoot).toBeNull()
    expect(parts.runningLights).toHaveLength(0)
    expect(parts.nightGlow).toBeNull()
    disposeFacilityModelParts(parts)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(parts.materials.length).toBeGreaterThan(6)
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
  })
})
