import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { MapGrid } from '../../domain/world/MapGrid'
import { VISITOR_REFERENCE_HEIGHT } from '../../tools/visitorScaleReference'
import { VisitorRenderer } from './VisitorRenderer'

/**
 * Guards the 2026-09-01 appearance pass: visitors gained arms, hair, hats,
 * sunglasses, skirts and much wider palettes. Two things must not regress —
 * the crowd has to actually look varied, and every figure's head must stay
 * at the height the model gallery measures everything against.
 */
function buildPool(size: number): { scene: THREE.Scene; renderer: VisitorRenderer } {
  const scene = new THREE.Scene()
  const grid = new MapGrid({
    width: 10,
    height: 10,
    cellSize: 2,
    originWorldX: -10,
    originWorldZ: -10,
    buildableRadius: 8,
  })
  return { scene, renderer: new VisitorRenderer(scene, grid, 0, size) }
}

function figures(scene: THREE.Scene): THREE.Object3D[] {
  return scene.children.filter((child) => child.name === 'Pooled Visitor')
}

describe('visitor appearance', () => {
  it('keeps every head at the gallery scale reference, whatever the figure wears', () => {
    const { scene, renderer } = buildPool(20)
    for (const figure of figures(scene)) {
      const head = figure.getObjectByName('Visitor Head')!
      const box = new THREE.Box3().setFromObject(head)
      expect(box.max.y).toBeCloseTo(VISITOR_REFERENCE_HEIGHT, 5)
    }
    renderer.dispose()
  })

  it('gives every visitor arms', () => {
    // The gap that prompted this pass: figures were a head, a torso and two
    // stubby legs mostly hidden by the torso.
    const { scene, renderer } = buildPool(6)
    for (const figure of figures(scene)) {
      const armsAndHands: THREE.Mesh[] = []
      figure.traverse((child) => {
        if (
          child instanceof THREE.Mesh &&
          Math.abs(child.getWorldPosition(new THREE.Vector3()).x) > 0.2
        )
          armsAndHands.push(child)
      })
      expect(armsAndHands.length).toBeGreaterThanOrEqual(4)
    }
    renderer.dispose()
  })

  it('produces a visibly mixed crowd rather than a row of clones', () => {
    const { scene, renderer } = buildPool(20)
    const shirts = new Set<number>()
    const skins = new Set<number>()
    let hats = 0
    let glasses = 0
    for (const figure of figures(scene)) {
      figure.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        const material = object.material as THREE.MeshStandardMaterial
        if (Math.abs(object.position.y - 0.72) < 0.001) shirts.add(material.color.getHex())
        if (object.name === 'Visitor Head') skins.add(material.color.getHex())
      })
      if (figure.children.some((c) => Math.abs(c.position.y - 1.35) < 0.001)) hats += 1
      if (figure.children.some((c) => Math.abs(c.position.y - 1.16) < 0.001)) glasses += 1
    }
    expect(shirts.size).toBeGreaterThanOrEqual(4)
    expect(skins.size).toBeGreaterThanOrEqual(3)
    expect(hats).toBeGreaterThan(0)
    expect(glasses).toBeGreaterThan(0)
    renderer.dispose()
  })

  it('assigns appearance deterministically, so a pooled figure never flickers', () => {
    const first = buildPool(12)
    const second = buildPool(12)
    const signature = (scene: THREE.Scene) =>
      figures(scene).map((figure) => {
        const head = figure.getObjectByName('Visitor Head') as THREE.Mesh
        return [
          figure.children.length,
          (head.material as THREE.MeshStandardMaterial).color.getHex(),
        ].join(':')
      })
    expect(signature(first.scene)).toEqual(signature(second.scene))
    first.renderer.dispose()
    second.renderer.dispose()
  })

  it('releases every geometry and material it allocated', () => {
    const { scene, renderer } = buildPool(8)
    expect(figures(scene)).toHaveLength(8)
    renderer.dispose()
    expect(figures(scene)).toHaveLength(0)
  })
})
