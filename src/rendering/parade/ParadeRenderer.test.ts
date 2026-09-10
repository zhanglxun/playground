import * as THREE from 'three'
import { expect, it } from 'vitest'
import { MapGrid } from '../../domain/world/MapGrid'
import { ParadePath } from '../../domain/parade/ParadePath'
import { ParadeRenderer } from './ParadeRenderer'
import { extractParadeRoute, paradeCellKey } from '../../domain/parade/ParadeRoute'
import { summarizeSceneCost } from '../sceneCost'
const grid = new MapGrid({
  width: 40,
  height: 40,
  cellSize: 2,
  originWorldX: 0,
  originWorldZ: 0,
  buildableRadius: 100,
})
const rectangle = [
  ...Array.from({ length: 5 }, (_, i) => ({ x: 5 + i, y: 5 })),
  ...Array.from({ length: 4 }, (_, i) => ({ x: 9, y: 6 + i })),
  ...Array.from({ length: 4 }, (_, i) => ({ x: 8 - i, y: 9 })),
  ...Array.from({ length: 3 }, (_, i) => ({ x: 5, y: 8 - i })),
]
it('runs, pauses, locks only the bound component, stops once and releases resources', () => {
  const scene = new THREE.Scene(),
    renderer = new ParadeRenderer(grid, scene, 0.42)
  expect(renderer.start('gate', rectangle)).toBe(true)
  const model = scene.getObjectByName('Running Star Moon Float')!
  const before = model.position.clone()
  renderer.update(1, 1)
  expect(model.position.distanceTo(before)).toBeGreaterThan(0.5)
  const paused = model.position.clone()
  renderer.update(0, 0)
  expect(model.position.equals(paused)).toBe(true)
  expect(summarizeSceneCost(model).drawCalls).toBeLessThanOrEqual(5)
  expect(summarizeSceneCost(model).triangles).toBeLessThanOrEqual(20000)
  expect(renderer.blocksRoadEdit([{ x: 4, y: 5 }])).toBe(true)
  expect(renderer.blocksRoadEdit([{ x: 25, y: 25 }])).toBe(false)
  expect(renderer.blocksFacilityEdit('gate')).toBe(true)
  const geometries = new Set<THREE.BufferGeometry>()
  model.traverse((o) => {
    if (o instanceof THREE.Mesh) geometries.add(o.geometry)
  })
  let disposed = 0
  geometries.forEach((g) => g.addEventListener('dispose', () => disposed++))
  for (let i = 0; i < 500; i++) renderer.update(0.1, 0)
  expect(renderer.active).toBe(false)
  expect(scene.getObjectByName('Running Star Moon Float')).toBeUndefined()
  expect(disposed).toBe(geometries.size)
  renderer.update(40, 1)
  expect(renderer.start('gate', rectangle)).toBe(true)
  renderer.stop()
  expect(renderer.blocksFacilityEdit('gate')).toBe(false)
  renderer.dispose()
  renderer.dispose()
  expect(scene.children).toHaveLength(0)
})
it('pauses once for ten seconds at a connected celebration plaza', () => {
  const renderer = new ParadeRenderer(grid, new THREE.Scene(), 0)
  renderer.start('gate', rectangle, [{ id: 'plaza', entrance: rectangle[2]! }])
  for (let i = 0; i < 100 && renderer.snapshot().status !== 'performing'; i++)
    renderer.update(0.1, 1)
  expect(renderer.snapshot().status).toBe('performing')
  const progress = renderer.snapshot().progress
  renderer.update(9, 1)
  expect(renderer.snapshot().progress).toBe(progress)
  renderer.update(1, 1)
  renderer.update(1, 1)
  expect(renderer.snapshot().progress).toBeGreaterThan(progress)
  renderer.dispose()
})
it('reports one rewardable completion only for a natural full lap', () => {
  const renderer = new ParadeRenderer(grid, new THREE.Scene(), 0)
  expect(renderer.start('gate', rectangle)).toBe(true)
  for (let i = 0; i < 500 && renderer.active; i++) renderer.update(0.1, 1)
  expect(renderer.active).toBe(false)
  expect(renderer.consumeCompletedRuns()).toBe(1)
  expect(renderer.consumeCompletedRuns()).toBe(0)
  renderer.update(31, 1)
  expect(renderer.start('gate', rectangle)).toBe(true)
  renderer.stop()
  expect(renderer.consumeCompletedRuns()).toBe(0)
  renderer.dispose()
})
it('actual chassis stays on the road while the coach overhangs, in both directions', () => {
  // A 3x3 ring is the tightest valid loop; the concave example contains adjacent opposite turns.
  const stepped = [
    { x: 5, y: 5 },
    { x: 6, y: 5 },
    { x: 7, y: 5 },
    { x: 8, y: 5 },
    { x: 8, y: 6 },
    { x: 9, y: 6 },
    { x: 9, y: 7 },
    { x: 9, y: 8 },
    { x: 9, y: 9 },
    { x: 8, y: 9 },
    { x: 7, y: 9 },
    { x: 6, y: 9 },
    { x: 5, y: 9 },
    { x: 5, y: 8 },
    { x: 5, y: 7 },
    { x: 5, y: 6 },
  ]
  const rings = [
    stepped,
    rectangle,
    [
      { x: 5, y: 5 },
      { x: 6, y: 5 },
      { x: 7, y: 5 },
      { x: 7, y: 6 },
      { x: 7, y: 7 },
      { x: 6, y: 7 },
      { x: 5, y: 7 },
      { x: 5, y: 6 },
    ],
  ]
  for (const cells of rings)
    for (const reverse of [false, true]) {
      const route = extractParadeRoute(
        cells.map((coordinate) => ({ coordinate, visitorCount: 0, style: 'parade-lane' })),
        cells[0]!,
        reverse,
      )
      expect(route.valid).toBe(true)
      const path = new ParadePath(
        route.cells.map((c) => grid.gridToWorld(c)),
        grid.cellSize,
      )
      const scene = new THREE.Scene(),
        renderer = new ParadeRenderer(grid, scene, 0)
      renderer.start('gate', route.cells)
      const model = scene.getObjectByName('Running Star Moon Float')!
      model.position.set(0, 0, 0)
      model.rotation.set(0, 0, 0)
      const dimensions = model.userData.paradeChassisBounds as { min: number[]; max: number[] }
      const box = new THREE.Box3(
          new THREE.Vector3().fromArray(dimensions.min),
          new THREE.Vector3().fromArray(dimensions.max),
        ),
        keys = new Set(cells.map(paradeCellKey))
      // Test the chassis rectangle, including edges around a concave road corner.
      const bodySize = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3())
      expect(bodySize.x).toBeGreaterThan(2.7)
      expect(box.max.x - box.min.x).toBeGreaterThanOrEqual(1.6)
      for (let d = 0; d < path.length; d += 0.025) {
        const pose = path.sample(d),
          sin = Math.sin(pose.angle),
          cos = Math.cos(pose.angle)
        for (let i = 0; i <= 8; i++)
          for (let j = 0; j <= 12; j++) {
            const x = box.min.x + ((box.max.x - box.min.x) * i) / 8,
              z = box.min.z + ((box.max.z - box.min.z) * j) / 12
            const coordinate = grid.worldToGrid({
              x: pose.x + x * cos + z * sin,
              z: pose.z - x * sin + z * cos,
            })
            expect(
              keys.has(paradeCellKey(coordinate!)),
              `off road at ${d}, bounds ${box.min.toArray()} / ${box.max.toArray()}`,
            ).toBe(true)
          }
      }
      renderer.dispose()
    }
})

it('overhanging coach requires clearance, while a low roadside curb is allowed', () => {
  const scene = new THREE.Scene(),
    renderer = new ParadeRenderer(grid, scene, 0)
  const obstacle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2, 0.3), new THREE.MeshBasicMaterial())
  obstacle.name = 'Facility clearance-post'
  const point = grid.gridToWorld(rectangle[2]!)
  obstacle.position.set(point.x, 1.3, point.z + 1.25)
  scene.add(obstacle)
  expect(renderer.start('gate', rectangle)).toBe(false)
  expect(renderer.lastStartError).toContain('净空')
  expect(renderer.active).toBe(false)
  expect(scene.getObjectByName('Parade Route Problems')).toBeDefined()
  obstacle.scale.y = 0.08
  obstacle.position.y = 0.08
  expect(renderer.start('gate', rectangle)).toBe(true)
  expect(scene.getObjectByName('Parade Route Problems')).toBeUndefined()
  expect(renderer.blocksRoadEdit([{ x: 4, y: 4 }])).toBe(true)
  renderer.dispose()
  obstacle.geometry.dispose()
  obstacle.material.dispose()
})
