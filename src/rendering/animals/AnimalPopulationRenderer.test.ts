import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { AnimalPopulationSystem } from '../../domain/extensions/AnimalPopulationSystem'
import type { AnimalPopulationExtension } from '../../domain/extensions/ThemeExtensionTypes'
import { MapGrid } from '../../domain/world/MapGrid'
import { AnimalPopulationRenderer } from './AnimalPopulationRenderer'

const sheep: AnimalPopulationExtension = {
  id: 'sheep',
  name: '羊群',
  kind: 'animal-population',
  speciesId: 'merino-sheep',
  habitatElementId: 'pasture',
  initialCount: 3,
  maximumCount: 5,
  movementRadius: 2,
  visitorAppeal: 5,
}

describe('AnimalPopulationRenderer', () => {
  it('creates instanced animals only while their habitat is active', () => {
    const scene = new THREE.Scene()
    const grid = new MapGrid({
      width: 10,
      height: 10,
      cellSize: 2,
      originWorldX: -10,
      originWorldZ: -10,
      buildableRadius: 20,
    })
    const system = new AnimalPopulationSystem([sheep])
    const renderer = new AnimalPopulationRenderer(scene, grid, 0, system, [sheep])
    renderer.update(5, 1, new Map())
    expect(
      scene.children.every((child) => !(child instanceof THREE.InstancedMesh) || child.count === 0),
    ).toBe(true)

    renderer.update(5, 1, new Map([['sheep', { anchor: { x: 5, y: 5 }, movementRadius: 1 }]]))
    const meshes = scene.children.filter(
      (child): child is THREE.InstancedMesh => child instanceof THREE.InstancedMesh,
    )
    expect(meshes.length).toBeGreaterThan(0)
    expect(meshes.every(({ count }) => count === sheep.initialCount)).toBe(true)
    renderer.dispose()
    expect(scene.children).toHaveLength(0)
  })
})
