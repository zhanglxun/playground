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

    // Measured on the head, not the whole figure. The root's local y=0 is the
    // ground plane the game positions it at (`model.root.position.y =
    // groundSurfaceY` in `sync()`), so top-of-head above ground is the head
    // mesh's `box.max.y`.
    //
    // It used to measure the whole figure, which broke the moment visitors
    // grew hair and hats (2026-09-01): a hat is allowed to be taller than the
    // person wearing it. The scale contract is specifically *top of head* —
    // that is what the gallery's reference figure models and what every
    // "约为游客身高 N 倍" reading is divided by — so the assertion now says so.
    const head = figure!.getObjectByName('Visitor Head')
    expect(head, 'VisitorRenderer must keep naming the head mesh').toBeTruthy()
    const box = new THREE.Box3().setFromObject(head!)
    expect(box.max.y).toBeCloseTo(VISITOR_REFERENCE_HEIGHT, 5)

    renderer.dispose()
  })
})
