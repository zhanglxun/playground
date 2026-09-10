import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { MapGrid } from '../domain/world/MapGrid'
import { VisitorRenderer } from '../rendering/visitors/VisitorRenderer'
import { buildVisitorFigure } from '../rendering/visitors/visitorFigure'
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

  it('the gallery ruler is the same figure the crowd is built from', () => {
    // The regression this exists for: the gallery used to rebuild the figure
    // from a mirrored table of constants, so when visitors gained arms, hair
    // and accessories the ruler silently kept the previous design and every
    // side-by-side scale comparison was against a person who no longer
    // existed in game.
    const gameFigure = buildVisitorFigure({ variant: 4 })
    const galleryFigure = buildVisitorFigure({ variant: 4, plain: true })

    const meshNames = (figure: { root: THREE.Object3D }) => {
      const shapes: string[] = []
      figure.root.traverse((object) => {
        if (object instanceof THREE.Mesh) shapes.push(object.geometry.type)
      })
      return shapes.sort()
    }
    expect(meshNames(galleryFigure)).toEqual(meshNames(gameFigure))

    // And it still has arms — the specific thing the stale ruler was missing.
    const arms: THREE.Mesh[] = []
    galleryFigure.root.traverse((child) => {
      if (
        child instanceof THREE.Mesh &&
        Math.abs(child.getWorldPosition(new THREE.Vector3()).x) > 0.2
      )
        arms.push(child)
    })
    expect(arms.length).toBeGreaterThanOrEqual(4)
  })

  it('the ruler wears no hat or sunglasses, so its silhouette ends at the head', () => {
    // A hat is taller than its wearer; a ruler must not be.
    for (let variant = 0; variant < 12; variant += 1) {
      const figure = buildVisitorFigure({ variant, plain: true })
      const box = new THREE.Box3().setFromObject(figure.root)
      // Hair sits a hair above the crown (0.228 vs 0.22) — allow that, not a hat.
      expect(box.max.y, `variant ${variant}`).toBeLessThan(VISITOR_REFERENCE_HEIGHT + 0.02)
    }
  })
})
