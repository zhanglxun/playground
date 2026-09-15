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

it('lets only nearby visitors face and wave to the active float, then restores their walking pose', () => {
  const scene = new THREE.Scene()
  const grid = createDefaultMapGrid()
  const renderer = new VisitorRenderer(scene, grid, 0, 2)
  const near = createVisitorInstance({
    id: 'near',
    name: 'Near',
    entrance: { x: 24, y: 24 },
    enteredAtGameSeconds: 0,
  })
  const far = createVisitorInstance({
    id: 'far',
    name: 'Far',
    entrance: { x: 40, y: 40 },
    enteredAtGameSeconds: 0,
  })
  renderer.sync([near, far])
  const nearbyFigure = scene.children.find((node) => node.userData.visitorId === 'near')!
  const farFigure = scene.children.find((node) => node.userData.visitorId === 'far')!
  const floatPosition = nearbyFigure.position.clone().add(new THREE.Vector3(1, 0, 1))

  renderer.updateParadeAudience({
    position: floatPosition,
    angle: 0,
    elapsed: 1,
    status: 'performing',
  })
  expect(nearbyFigure.rotation.y).not.toBe(0)
  expect(nearbyFigure.position.y).toBeGreaterThan(0)
  expect(
    Math.abs(nearbyFigure.getObjectByName('Visitor Left Arm')!.rotation.z) +
      Math.abs(nearbyFigure.getObjectByName('Visitor Right Arm')!.rotation.z),
  ).toBeGreaterThan(0)
  expect(farFigure.position.y).toBe(0)

  renderer.updateParadeAudience(null)
  expect(nearbyFigure.position.y).toBe(0)
  expect(nearbyFigure.getObjectByName('Visitor Left Arm')!.rotation.z).toBe(0)
  expect(nearbyFigure.getObjectByName('Visitor Right Arm')!.rotation.z).toBe(0)
  renderer.dispose()
})

it('shows the mood sprite only while a need is out of range, and clears it for a reused pooled figure', () => {
  const scene = new THREE.Scene()
  const renderer = new VisitorRenderer(scene, createDefaultMapGrid(), 0, 1)
  const visitor = createVisitorInstance({
    id: 'moody',
    name: 'Mia',
    entrance: { x: 24, y: 24 },
    enteredAtGameSeconds: 0,
  })
  renderer.sync([visitor])
  const figure = scene.getObjectByName('Pooled Visitor')!
  const moodSprite = figure.getObjectByName('Visitor Mood Sprite')!
  // Freshly spawned visitor (hunger 15, energy 90, happiness 75) has nothing out of range yet.
  expect(moodSprite.visible).toBe(false)

  visitor.hunger = 90
  renderer.sync([visitor])
  expect(moodSprite.visible).toBe(true)

  // Visitor leaves and the pooled figure is handed to a brand new one — the
  // previous visitor's hungry flag must not leak into the reused figure.
  renderer.sync([])
  const nextVisitor = createVisitorInstance({
    id: 'fresh',
    name: 'Noah',
    entrance: { x: 24, y: 24 },
    enteredAtGameSeconds: 0,
  })
  renderer.sync([nextVisitor])
  expect(figure.getObjectByName('Visitor Mood Sprite')!.visible).toBe(false)
  renderer.dispose()
})
