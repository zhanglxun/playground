import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { MapGrid } from '../domain/world/MapGrid'
import { VisitorRenderer } from '../rendering/visitors/VisitorRenderer'
import { VISITOR_REFERENCE_HEIGHT } from './visitorScaleReference'

describe('model gallery scale reference', () => {
  it("matches VisitorRenderer's real figure height, so gallery height judgements transfer to the game", () => {
    const scene = new THREE.Scene()
    const grid = new MapGrid({
      width: 10,
      height: 10,
      cellSize: 2,
      originWorldX: -10,
      originWorldZ: -10,
      buildableRadius: 8,
    })
    const renderer = new VisitorRenderer(scene, grid, 0, 1)

    const figure = scene.getObjectByName('Pooled Visitor')
    expect(figure).toBeTruthy()
    // The root's local y=0 is the ground plane the game positions it at
    // (`model.root.position.y = groundSurfaceY` in `sync()`), so height above
    // ground is `box.max.y`, not the box's own span — the legs float slightly
    // above the root origin in the source geometry.
    const box = new THREE.Box3().setFromObject(figure!)
    expect(box.max.y).toBeCloseTo(VISITOR_REFERENCE_HEIGHT, 5)

    renderer.dispose()
  })
})
