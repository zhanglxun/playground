import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createAtollLagoonWorld } from './createAtollLagoonWorld'
import { ATOLL_LAGOON_THEME } from './atollLagoonTheme'
import { CORAL_PATCHES } from './atollLagoonTerrain'
import { isletHeightAt } from './atollIsletShape'

describe('atoll continuous outer island surfaces', () => {
  it('grounds every surface vertex in the same height field with upward nondegenerate faces', () => {
    const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    try {
      for (const patch of CORAL_PATCHES) {
        let root: THREE.Object3D | undefined
        runtime.root.traverse((object) => {
          if (object.userData.sceneElementId === patch.id) root = object
        })
        expect(root).toBeDefined()
        const surface = root!.getObjectByName(
          'Continuous island sand and garden slope',
        ) as THREE.Mesh
        const position = surface.geometry.getAttribute('position')
        const water = ATOLL_LAGOON_THEME.world.environment.waterLevel
        for (let i = 0; i < position.count; i++) {
          expect(position.getY(i)).toBeCloseTo(
            water + isletHeightAt(patch.id, position.getX(i), position.getZ(i)),
            4,
          )
        }
        const index = surface.geometry.getIndex()!
        const a = new THREE.Vector3(),
          b = new THREE.Vector3(),
          c = new THREE.Vector3()
        for (let i = 0; i < index.count; i += 3) {
          a.fromBufferAttribute(position, index.getX(i))
          b.fromBufferAttribute(position, index.getX(i + 1)).sub(a)
          c.fromBufferAttribute(position, index.getX(i + 2)).sub(a)
          const normal = b.cross(c)
          expect(normal.y).toBeGreaterThan(0)
          expect(normal.lengthSq()).toBeGreaterThan(1e-6)
        }
        const foam = root!.getObjectByName('Travelling broken shore foam')!
        expect(foam.userData.atollShoreFoam).toBe(true)
      }
    } finally {
      runtime.dispose()
    }
  })
})
