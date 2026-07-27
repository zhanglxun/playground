import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { MapGrid } from '../../domain/world/MapGrid'
import type { ZonePack } from '../../themes/types'
import { ZoneGroundOverlayRenderer } from './ZoneGroundOverlayRenderer'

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

function zone(id: string, groundPavingKey: string): ZonePack {
  return {
    id,
    name: id,
    icon: '🏷️',
    scope: 'universal',
    palette: 'test',
    groundPavingKey,
    decorations: [],
    facilitySkins: [],
    unlock: {},
    zoneDetection: { minCount: 1, adjacency: 4 },
  }
}

describe('ZoneGroundOverlayRenderer paving colors', () => {
  it('resolves each new groundPavingKey to a distinct color', () => {
    const scene = new THREE.Scene()
    const renderer = new ZoneGroundOverlayRenderer(scene, createGrid(), 0)
    const keys = [
      'wood-boardwalk',
      'red-dirt',
      'grey-brick',
      'red-gold-tile',
      'sand',
      'woven-rug',
      'cobblestone',
      'light-gravel',
    ]
    const colors = new Set<number>()

    for (const key of keys) {
      renderer.sync(
        [{ id: `formed-${key}`, zonePackId: key, memberIds: [], cells: [{ x: 0, y: 0 }] }],
        [zone(key, key)],
      )
      const mesh = scene.children[0]?.children[0] as THREE.Mesh
      const material = mesh.material as THREE.MeshStandardMaterial
      colors.add(material.color.getHex())
    }

    expect(colors.size).toBe(keys.length)
    renderer.dispose()
  })

  it('falls back to the default beige for an unknown groundPavingKey (Paris regression guard)', () => {
    const scene = new THREE.Scene()
    const renderer = new ZoneGroundOverlayRenderer(scene, createGrid(), 0)
    renderer.sync(
      [
        {
          id: 'formed-unknown',
          zonePackId: 'mystery-zone',
          memberIds: [],
          cells: [{ x: 0, y: 0 }],
        },
      ],
      [zone('mystery-zone', 'never-before-seen-key')],
    )
    const mesh = scene.children[0]?.children[0] as THREE.Mesh
    const material = mesh.material as THREE.MeshStandardMaterial
    expect(material.color.getHex()).toBe(0xd8c9a9)
    renderer.dispose()
  })
})
