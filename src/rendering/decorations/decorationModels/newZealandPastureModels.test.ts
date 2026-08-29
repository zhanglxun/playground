import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { NEW_ZEALAND_PASTURE_DECORATION_MODELS } from './newZealandPastureModels'

describe('New Zealand pasture decoration scale', () => {
  it('keeps all six pasture models visibly larger than their original unit scale', () => {
    for (const builder of Object.values(NEW_ZEALAND_PASTURE_DECORATION_MODELS)) {
      const model = builder()
      expect(model.group.scale.x).toBeGreaterThan(1)
      expect(model.group.scale.y).toBe(model.group.scale.x)
      expect(model.group.scale.z).toBe(model.group.scale.x)
      model.dispose()
    }
  })
})

describe('New Zealand Tekapo observatory landmark', () => {
  it('uses layered opaque low-poly geometry and warm window accents without point lights', () => {
    const observatoryBuilder = NEW_ZEALAND_PASTURE_DECORATION_MODELS['nz-tekapo-observatory']
    expect(observatoryBuilder).toBeDefined()
    const observatory = observatoryBuilder!()
    const layers = new Set<string>()
    let pointLights = 0
    let transparentMaterials = 0
    let texturedMaterials = 0
    let warmWindowMeshes = 0

    observatory.group.traverse((object) => {
      if (typeof object.userData.landmarkLayer === 'string') {
        layers.add(object.userData.landmarkLayer)
      }
      if (object.userData.landmarkLayer === 'warm-window-band') warmWindowMeshes += 1
      if (object instanceof THREE.PointLight) pointLights += 1
      if (!(object instanceof THREE.Mesh)) return
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material.transparent) transparentMaterials += 1
        if ('map' in material && material.map) texturedMaterials += 1
      }
    })

    expect([...layers]).toEqual(
      expect.arrayContaining([
        'foundation',
        'observatory-drum',
        'viewing-gallery',
        'dome',
        'service-wing',
        'service-wing-roof',
        'warm-window-band',
      ]),
    )
    expect(warmWindowMeshes).toBe(3)
    expect(pointLights).toBe(0)
    expect(transparentMaterials).toBe(0)
    expect(texturedMaterials).toBe(0)
    observatory.dispose()
  })
})
