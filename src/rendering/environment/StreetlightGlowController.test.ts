import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { StreetlightGlowController } from './StreetlightGlowController'

function createBulbMesh(emissiveIntensity: number): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({ emissiveIntensity })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.1), material)
  mesh.userData.isLampBulb = true
  return mesh
}

function createGlowSurface(emissiveIntensity: number): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({ emissiveIntensity })
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1), material)
  mesh.userData.isStreetlightGlowSurface = true
  return mesh
}

describe('StreetlightGlowController', () => {
  it('keeps bulbs bright at night and fades them out by day via update()', () => {
    const scene = new THREE.Scene()
    const bulb = createBulbMesh(2.5)
    scene.add(bulb)

    const controller = new StreetlightGlowController(scene)
    const material = bulb.material as THREE.MeshStandardMaterial

    controller.update(0) // full night -> full glow
    expect(material.emissiveIntensity).toBeCloseTo(2.5)

    controller.update(1) // full day -> no glow
    expect(material.emissiveIntensity).toBeCloseTo(0)
  })

  it('fades bulb and reflector emissive surfaces together through twilight', () => {
    const scene = new THREE.Scene()
    const bulb = createBulbMesh(2.5)
    const reflector = createGlowSurface(1)
    scene.add(bulb, reflector)

    const controller = new StreetlightGlowController(scene)
    const bulbMaterial = bulb.material as THREE.MeshStandardMaterial
    const reflectorMaterial = reflector.material as THREE.MeshStandardMaterial

    controller.update(0.5)
    expect(bulbMaterial.emissiveIntensity).toBeCloseTo(1.25)
    expect(reflectorMaterial.emissiveIntensity).toBeCloseTo(0.5)

    controller.update(0.9)
    expect(bulbMaterial.emissiveIntensity).toBeCloseTo(0)
    expect(reflectorMaterial.emissiveIntensity).toBeCloseTo(0)
  })

  it('gives each lamp its own world-space glow sprite without adding dynamic point lights', () => {
    const scene = new THREE.Scene()
    scene.add(createBulbMesh(1), createBulbMesh(1))

    const controller = new StreetlightGlowController(scene)
    const sprites = scene.children.filter(
      (object): object is THREE.Sprite => object instanceof THREE.Sprite,
    )

    // One sprite per bulb — not a single shared Points field, which relied on
    // `sizeAttenuation` that this game's OrthographicCamera never applies.
    expect(sprites).toHaveLength(2)
    // A real world-space size (not a raw pixel count), so it scales correctly
    // under both camera types.
    for (const sprite of sprites) {
      expect(sprite.scale.x).toBeGreaterThan(0)
      expect(sprite.scale.x).toBe(sprite.scale.y)
    }
    expect(scene.children.some((object) => object instanceof THREE.PointLight)).toBe(false)
    expect(scene.children.some((object) => object instanceof THREE.Points)).toBe(false)

    controller.dispose()
  })

  it('positions each glow sprite at its own light, not projected onto shared ground', () => {
    const scene = new THREE.Scene()
    const groundLamp = createBulbMesh(1)
    groundLamp.position.set(3, 4.9, -2)
    const elevatedBeacon = createBulbMesh(1)
    elevatedBeacon.position.set(3, 33.2, -2)
    scene.add(groundLamp, elevatedBeacon)

    const controller = new StreetlightGlowController(scene)
    const sprites = scene.children.filter(
      (object): object is THREE.Sprite => object instanceof THREE.Sprite,
    )
    const sortedY = sprites.map((sprite) => sprite.position.y).sort((a, b) => a - b)

    expect(sortedY).toEqual([4.9, 33.2])

    controller.dispose()
  })

  it('restores the shared material to its pre-controller intensity on dispose()', () => {
    const scene = new THREE.Scene()
    const bulb = createBulbMesh(2.5)
    scene.add(bulb)
    const material = bulb.material as THREE.MeshStandardMaterial

    // Simulate the module-level shared-material bug: a controller from a previous
    // Game/world instance already dimmed this material near zero.
    const firstController = new StreetlightGlowController(scene)
    firstController.update(1) // full daylight -> material dimmed to ~0
    expect(material.emissiveIntensity).toBeCloseTo(0)
    firstController.dispose()

    // Restoring on dispose means the material is back to its true pristine value,
    // so the material.emissiveIntensity dropped to 0 above should now read 2.5 again.
    expect(material.emissiveIntensity).toBeCloseTo(2.5)

    // A brand-new controller built against the now-restored material should capture
    // the correct baseline and be able to light it back up at night.
    const secondController = new StreetlightGlowController(scene)
    secondController.update(0)
    expect(material.emissiveIntensity).toBeCloseTo(2.5)
  })

  it('dispose() is a no-op safe to call with no tracked bulbs', () => {
    const scene = new THREE.Scene()
    const controller = new StreetlightGlowController(scene)
    expect(() => controller.dispose()).not.toThrow()
  })
})
