import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { StreetlightGlowController } from './StreetlightGlowController'

function createBulbMesh(emissiveIntensity: number): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({ emissiveIntensity })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.1), material)
  mesh.userData.isLampBulb = true
  return mesh
}

describe('StreetlightGlowController', () => {
  it('dims bulbs at night and brightens them by day via update()', () => {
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
