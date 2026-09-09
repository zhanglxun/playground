import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createVisitorInstance } from '../../domain/visitors/Visitor'
import { createDefaultMapGrid } from '../../domain/world/createDefaultMapGrid'
import { VisitorRenderer } from './VisitorRenderer'

describe('VisitorRenderer follow target', () => {
  it('tracks the rendered visitor position and disappears when the visitor leaves', () => {
    const scene = new THREE.Scene()
    const grid = createDefaultMapGrid()
    const renderer = new VisitorRenderer(scene, grid, 0.42, 0)
    const visitor = createVisitorInstance({
      id: 'visitor-follow',
      name: 'Mia',
      entrance: { x: 24, y: 44 },
      enteredAtGameSeconds: 0,
    })
    visitor.currentPath = [
      { x: 24, y: 44 },
      { x: 25, y: 44 },
    ]
    visitor.pathProgress = 0.5

    renderer.sync([visitor])
    const position = renderer.getFollowWorldPosition(visitor.id)

    expect(position).not.toBeNull()
    expect(position?.x).toBeCloseTo(0)
    expect(position?.z).toBeCloseTo(39)

    renderer.sync([])
    expect(renderer.getFollowWorldPosition(visitor.id)).toBeNull()
    renderer.dispose()
  })
})

it('faces all four travel directions, retains heading at rest and resets pooled figures', () => {
  const scene = new THREE.Scene()
  const renderer = new VisitorRenderer(scene, createDefaultMapGrid(), 0, 1)
  const visitor = createVisitorInstance({
    id: 'turning',
    name: 'Mia',
    entrance: { x: 24, y: 24 },
    enteredAtGameSeconds: 0,
  })
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ]) {
    visitor.currentPath = [
      { x: 24, y: 24 },
      { x: 24 + dx!, y: 24 + dy! },
    ]
    visitor.pathProgress = 0.5
    renderer.sync([visitor])
    const figure = scene.getObjectByName('Pooled Visitor')!
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(figure.quaternion)
    expect(facing.x).toBeCloseTo(dx!)
    expect(facing.z).toBeCloseTo(dy!)
  }
  const figure = scene.getObjectByName('Pooled Visitor')!
  const heading = figure.rotation.y
  visitor.currentPath = []
  renderer.sync([visitor])
  expect(figure.rotation.y).toBe(heading)
  renderer.sync([])
  renderer.sync([visitor])
  expect(figure.rotation.y).toBe(0)
  renderer.dispose()
})
