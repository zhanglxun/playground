import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { ATOLL_LAGOON_THEME } from './atollLagoonTheme'
import { createAtollLagoonWorld } from './createAtollLagoonWorld'
import { createAtollShoreFoam } from './atollShoreFoam'

describe('atoll transparent water and bounded effects', () => {
  it('dims foam from existing scene lighting rather than introducing another day clock', () => {
    const foam = createAtollShoreFoam(() => 10, 0)
    const scene = new THREE.Scene()
    const light = new THREE.HemisphereLight(0xffffff, 0x888888, 3)
    scene.add(light)
    const renderer = { info: { render: { frame: 1 } } } as unknown as THREE.WebGLRenderer
    const camera = new THREE.PerspectiveCamera()
    foam.mesh.onBeforeRender(renderer, scene, camera, foam.mesh.geometry, foam.mesh.material, null!)
    const day = foam.mesh.material.uniforms.foamLight!.value as number
    light.color.setHex(0x020610)
    light.intensity = 1
    renderer.info.render.frame++
    foam.mesh.onBeforeRender(renderer, scene, camera, foam.mesh.geometry, foam.mesh.material, null!)
    expect(day).toBe(1)
    expect(foam.mesh.material.uniforms.foamLight!.value).toBeLessThan(0.15)
    foam.mesh.geometry.dispose()
    foam.mesh.material.dispose()
  })
  it('uses one transparent depth-read-only water surface over an opaque seabed', () => {
    const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    const water = runtime.root.children.find(
      (o) => o.userData.sceneElementId === 'atoll-lagoon-water',
    ) as THREE.Mesh
    const bed = runtime.root.getObjectByName('Continuous lagoon seabed') as THREE.Mesh
    expect((water.material as THREE.Material).transparent).toBe(true)
    expect((water.material as THREE.Material).depthWrite).toBe(false)
    expect((bed.material as THREE.Material).transparent).toBe(false)
    expect(bed.position.y).toBeLessThan(water.position.y - 3)
    const fish = runtime.root.children.find((o) => o.userData.sceneElementId === 'atoll-reef-fish')!
    for (const mesh of fish.children as THREE.InstancedMesh[]) {
      expect((mesh.material as THREE.Material).transparent).toBe(false)
      expect(mesh.renderOrder).toBeLessThan(water.renderOrder)
    }
    runtime.dispose()
  })

  it('advances all four shore ribbons and keeps the wake pool bounded after time jumps', () => {
    const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    const ribbons: THREE.Mesh[] = []
    runtime.root.traverse((o) => {
      if (o.name === 'Travelling broken shore foam') ribbons.push(o as THREE.Mesh)
    })
    expect(ribbons).toHaveLength(4)
    const wake = runtime.root.getObjectByName(
      'Bounded world-space sailboat wake',
    ) as THREE.InstancedMesh
    expect(wake.count).toBe(36)
    for (const time of [0, 12.4, 3600, 2]) {
      runtime.update(time)
      for (const mesh of ribbons)
        expect((mesh.material as THREE.ShaderMaterial).uniforms.time!.value).toBe(time)
      expect(wake.count).toBe(36)
      expect(Array.from(wake.instanceMatrix.array).every(Number.isFinite)).toBe(true)
    }
    runtime.dispose()
  })

  it('keeps foam geometry local and nondegenerate', () => {
    const foam = createAtollShoreFoam((a) => 10 + Math.sin(a * 3), 0.05)
    const p = foam.mesh.geometry.getAttribute('position')
    const ix = foam.mesh.geometry.index!
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3()
    for (let i = 0; i < ix.count; i += 3) {
      a.fromBufferAttribute(p, ix.getX(i))
      b.fromBufferAttribute(p, ix.getX(i + 1))
      c.fromBufferAttribute(p, ix.getX(i + 2))
      expect(b.sub(a).cross(c.sub(a)).length()).toBeGreaterThan(1e-5)
    }
    foam.mesh.geometry.dispose()
    foam.mesh.material.dispose()
  })
})
