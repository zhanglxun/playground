import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

import type { DecorationDefinition, DecorationInstance } from '../../domain/decorations/Decoration'
import { MapGrid } from '../../domain/world/MapGrid'
import type { DecorationModelBuilder } from './decorationModels/decorationModelRegistry'
import { PlacedDecorationRenderer } from './PlacedDecorationRenderer'

function createGrid(): MapGrid {
  return new MapGrid({
    width: 20,
    height: 20,
    cellSize: 2,
    originWorldX: -20,
    originWorldZ: -20,
    buildableRadius: 18,
  })
}

const BASE_DEFINITION: DecorationDefinition = {
  id: 'test-decoration',
  category: 'decoration',
  name: '测试装饰',
  menuIcon: '✨',
  description: '仅供单测使用。',
  buildCost: 10,
  refundRate: 0.5,
  footprint: { width: 1, height: 1 },
  modelKey: 'test-registry-model',
}

const INSTANCE: DecorationInstance = {
  id: 'deco-1',
  definitionId: 'test-decoration',
  gridPosition: { x: 3, y: 3 },
  rotation: 0,
}

describe('PlacedDecorationRenderer registry dispatch', () => {
  it('builds a registered modelKey via the registry instead of the legacy fallback', () => {
    const scene = new THREE.Scene()
    const dispose = vi.fn()
    const builder: DecorationModelBuilder = () => {
      const group = new THREE.Group()
      group.name = 'Registry Test Model'
      return { group, dispose }
    }
    const renderer = new PlacedDecorationRenderer(
      scene,
      createGrid(),
      { 'test-decoration': BASE_DEFINITION },
      0,
      {
        'test-registry-model': builder,
      },
    )

    renderer.sync([INSTANCE])
    expect(scene.getObjectByName('Registry Test Model')).toBeDefined()

    renderer.dispose()
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('calls the registry model dispose exactly once when the instance is removed via sync', () => {
    const scene = new THREE.Scene()
    const dispose = vi.fn()
    const builder: DecorationModelBuilder = () => ({ group: new THREE.Group(), dispose })
    const renderer = new PlacedDecorationRenderer(
      scene,
      createGrid(),
      { 'test-decoration': BASE_DEFINITION },
      0,
      {
        'test-registry-model': builder,
      },
    )

    renderer.sync([INSTANCE])
    renderer.sync([])
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('drives registered update(elapsedGameSeconds, daylight) hooks from PlacedDecorationRenderer.update', () => {
    const scene = new THREE.Scene()
    const update = vi.fn()
    const builder: DecorationModelBuilder = () => ({
      group: new THREE.Group(),
      dispose: () => {},
      update,
    })
    const renderer = new PlacedDecorationRenderer(
      scene,
      createGrid(),
      { 'test-decoration': BASE_DEFINITION },
      0,
      {
        'test-registry-model': builder,
      },
    )

    renderer.sync([INSTANCE])
    renderer.update(12.5, 0.4)
    expect(update).toHaveBeenCalledWith(12.5, 0.4)
  })

  it('falls back to the legacy inline chain for an unregistered modelKey without borrowing art-garden colors', () => {
    const scene = new THREE.Scene()
    const renderer = new PlacedDecorationRenderer(
      scene,
      createGrid(),
      { 'test-decoration': { ...BASE_DEFINITION, modelKey: 'unregistered-model-key' } },
      0,
      {},
    )

    renderer.sync([INSTANCE])
    const group = scene.getObjectByName('Decoration deco-1') as THREE.Group
    expect(group).toBeDefined()
    const focus = group.children.find((child) => child instanceof THREE.Mesh) as
      THREE.Mesh | undefined
    const material = focus?.material as THREE.MeshStandardMaterial | undefined
    expect(material?.color.getHex()).not.toBe(0xd5b66f) // art-garden gold
    expect(material?.color.getHex()).not.toBe(0x416b50) // art-garden green (non-art-garden fallback)

    renderer.dispose()
  })
})
