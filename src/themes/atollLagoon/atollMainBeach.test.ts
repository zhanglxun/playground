import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { ATOLL_LAGOON_THEME } from './atollLagoonTheme'
import { createAtollLagoonWorld } from './createAtollLagoonWorld'

describe('main island soft shore', () => {
  it('has a continuous descending dry/wet/submerged profile without moving construction ground', () => {
    const world = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    const mesh = world.root.getObjectByName(
      'Continuous main-island dry wet sand slope',
    ) as THREE.InstancedMesh
    const p = mesh.geometry.getAttribute('position')
    const water = ATOLL_LAGOON_THEME.world.environment.waterLevel
    for (let i = 0; i < p.count; i += 5) {
      expect(p.getY(i)).toBeLessThan(ATOLL_LAGOON_THEME.world.environment.groundSurfaceY)
      expect(p.getY(i)).toBeGreaterThan(water)
      for (let j = 1; j < 5; j++) expect(p.getY(i + j)).toBeLessThan(p.getY(i + j - 1))
      expect(p.getY(i + 4)).toBeCloseTo(water - 4.01)
    }
    expect((mesh.material as THREE.MeshStandardMaterial).flatShading).toBe(false)
    expect(mesh.geometry.getAttribute('color').count).toBe(p.count)
    world.dispose()
  })

  it('anchors main surf once in world height and drapes the landward edge over sand', () => {
    const world = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    const root = world.root.children.find((o) => o.userData.sceneElementId === 'atoll-surf-line')!
    const foam = root.children[0] as THREE.Mesh
    const p = foam.geometry.getAttribute('position')
    const water = ATOLL_LAGOON_THEME.world.environment.waterLevel
    expect(root.position.y).toBe(0)
    for (let i = 0; i < p.count; i += 4) {
      expect(p.getY(i)).toBeGreaterThan(water + 0.045)
      expect(p.getY(i + 3)).toBeCloseTo(water + 0.045)
    }
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3()
    const ix = foam.geometry.index!
    for (let i = 0; i < ix.count; i += 3) {
      a.fromBufferAttribute(p, ix.getX(i))
      b.fromBufferAttribute(p, ix.getX(i + 1))
      c.fromBufferAttribute(p, ix.getX(i + 2))
      expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0)
    }
    world.update(10)
    expect((foam.material as THREE.ShaderMaterial).uniforms.time!.value).toBe(10)
    world.dispose()
  })
})
