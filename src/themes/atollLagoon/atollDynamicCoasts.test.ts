import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { AtollDynamicCoasts } from './atollDynamicCoasts'
import { isletRadiusAt } from './atollIsletShape'
import { ATOLL_LAGOON_THEME } from './atollLagoonTheme'
import { createAtollLagoonWorld } from './createAtollLagoonWorld'

const ids = ['atoll-islet-north', 'atoll-islet-east', 'atoll-islet-southwest']
describe('live islet water colour and calm-water field', () => {
  it('follows move/rotation/scale without rebaking or retaining the old coast', () => {
    const roots = ids.map((_, i) => {
      const root = new THREE.Group()
      root.position.set(i * 300, 0, 0)
      return root
    })
    const field = new AtollDynamicCoasts(roots, ids)
    const texture = field.radii,
      inverse = field.inverse[1]
    expect(field.distance(300, 0)).toBeLessThan(0)
    expect(field.sync()).toBe(false)
    roots[1]!.position.set(400, 0, 60)
    roots[1]!.rotation.y = 0.7
    roots[1]!.scale.setScalar(1.4)
    expect(field.sync()).toBe(true)
    const local = new THREE.Vector3(isletRadiusAt(ids[1]!, 0), 0, 0)
    local.applyMatrix4(roots[1]!.matrixWorld)
    expect(field.distance(local.x, local.z)).toBeCloseTo(0, 6)
    expect(field.distance(300, 0)).toBeGreaterThan(50)
    expect(field.radii).toBe(texture)
    expect(field.inverse[1]).toBe(inverse)
    expect(field.sync()).toBe(false)
    field.dispose()
  })
  it('encodes the same asymmetric silhouettes for the GPU, with a continuous seam', () => {
    const field = new AtollDynamicCoasts(
      ids.map(() => new THREE.Group()),
      ids,
    )
    const bytes = field.radii.image.data as Uint8Array
    for (let row = 0; row < 3; row++)
      for (let column = 0; column <= 256; column++) {
        const i = (row * 257 + column) * 4
        expect((bytes[i]! * 256 + bytes[i + 1]!) / 1024).toBeCloseTo(
          isletRadiusAt(ids[row]!, (column / 256) * Math.PI * 2),
          2,
        )
      }
    field.dispose()
  })
  it('updates actual wave vertices identically to rebuilding the edited layout', () => {
    const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    let island: THREE.Object3D | undefined
    runtime.root.traverse((o) => {
      if (o.userData.sceneElementId === ids[1]) island = o
    })
    island!.position.set(73, 0, 23)
    island!.rotation.y = 0.47
    island!.scale.setScalar(1.12)
    const rebuilt = createAtollLagoonWorld({
      ...ATOLL_LAGOON_THEME.world,
      landmarks: ATOLL_LAGOON_THEME.world.landmarks.map((p) =>
        p.id === ids[1] ? { ...p, position: [73, 0, 23], rotationY: 0.47, scale: 1.12 } : p,
      ),
    })
    runtime.update(17)
    rebuilt.update(17)
    const water = (root: THREE.Group) =>
      root.children.find((o) => o.userData.sceneElementId === 'atoll-lagoon-water') as THREE.Mesh
    expect(Array.from(water(runtime.root).geometry.getAttribute('position').array)).toEqual(
      Array.from(water(rebuilt.root).geometry.getAttribute('position').array),
    )
    runtime.dispose()
    rebuilt.dispose()
  })
})
