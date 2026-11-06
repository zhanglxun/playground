import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import type { FacilityInstance } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { PlacedFacilityRenderer } from './PlacedFacilityRenderer'

/** 珊瑚群岛 cellSize 为 1：设施形状（高/宽）必须与 cellSize 2 的主题一致，只是整体小一半。 */
function measure(cellSize: number, definitionId: string) {
  const scene = new THREE.Scene()
  const grid = new MapGrid({
    width: 40,
    height: 40,
    cellSize,
    originWorldX: -20 * cellSize,
    originWorldZ: -20 * cellSize,
    buildableRadius: 38,
  })
  const renderer = new PlacedFacilityRenderer(scene, grid, FACILITY_DEFINITIONS, 0)
  const facility: FacilityInstance = {
    id: 'f',
    definitionId,
    gridPosition: { x: 10, y: 10 },
    rotation: 0,
    status: 'running',
    entranceNodeId: undefined,
    level: 1,
    durability: 100,
    queueVisitorIds: [],
    ridingVisitorIds: [],
    totalRevenue: 0,
  } as FacilityInstance
  renderer.sync([facility])
  const group = scene.getObjectByName('Facility f')!
  const box = new THREE.Box3().setFromObject(group)
  return box.getSize(new THREE.Vector3())
}

describe('PlacedFacilityRenderer cellSize compensation', () => {
  it.each(['clock-tower', 'ice-cream-shop', 'toilet', 'oasis-rest-stop'])(
    '%s keeps its proportions at cellSize 1',
    (id) => {
      const big = measure(2, id)
      const small = measure(1, id)
      expect(small.y / big.y).toBeCloseTo(0.5, 1)
      expect(small.x / big.x).toBeCloseTo(0.5, 1)
    },
  )
})
