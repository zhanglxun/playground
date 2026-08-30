import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import type { WeatherPalette } from '../../domain/weather/Weather'
import { SeasonTintController } from './SeasonTintController'

function createPalette(seasonTint: WeatherPalette['seasonTint']): WeatherPalette {
  return {
    sky: {
      sunny: { day: 0xffffff, night: 0x000000 },
      cloudy: { day: 0xffffff, night: 0x000000 },
      rain: { day: 0xffffff, night: 0x000000 },
      fog: { day: 0xffffff, night: 0x000000 },
    },
    twilightSky: { dawn: 0xc3b0c6, dusk: 0xd49a94 },
    fogRange: {
      sunny: { near: 0.2, far: 2.6 },
      cloudy: { near: 0.2, far: 2.6 },
      rain: { near: 0.2, far: 2.6 },
      fog: { near: 0.2, far: 2.6 },
    },
    sunIntensity: { sunny: 1, cloudy: 1, rain: 1, fog: 1 },
    weatherWeights: { sunny: 1, cloudy: 0, rain: 0, fog: 0 },
    seasonTint,
  }
}

describe('SeasonTintController', () => {
  it('multiplies the pristine base color by the season tint on update()', () => {
    const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x808080) })
    const palette = createPalette({
      spring: 0xffffff,
      summer: 0xffffff,
      autumn: 0xff0000,
      winter: 0xffffff,
    })

    const controller = new SeasonTintController([material], palette)
    controller.update('autumn')

    expect(material.color.r).toBeCloseTo(new THREE.Color(0x808080).r)
    expect(material.color.g).toBeCloseTo(0)
    expect(material.color.b).toBeCloseTo(0)
  })

  it('restores the shared material to its pristine authored color on dispose()', () => {
    const originalColor = new THREE.Color(0x336699)
    const material = new THREE.MeshStandardMaterial({ color: originalColor.clone() })
    const palette = createPalette({
      spring: 0xffffff,
      summer: 0xffffff,
      autumn: 0x552200,
      winter: 0xffffff,
    })

    // Simulate the module-level shared-material bug: a controller from a previous
    // Game/world instance already tinted this material.
    const firstController = new SeasonTintController([material], palette)
    firstController.update('autumn')
    expect(material.color.equals(originalColor)).toBe(false)
    firstController.dispose()

    expect(material.color.r).toBeCloseTo(originalColor.r)
    expect(material.color.g).toBeCloseTo(originalColor.g)
    expect(material.color.b).toBeCloseTo(originalColor.b)

    // A brand-new controller built against the now-restored material should capture
    // the correct pristine baseline, so tinting compounds from the right starting point.
    const secondController = new SeasonTintController([material], palette)
    secondController.update('autumn')
    const expected = originalColor.clone().multiply(new THREE.Color(0x552200))
    expect(material.color.r).toBeCloseTo(expected.r)
    expect(material.color.g).toBeCloseTo(expected.g)
    expect(material.color.b).toBeCloseTo(expected.b)
  })

  it('dispose() is a no-op safe to call with no tracked materials', () => {
    const palette = createPalette(undefined)
    const controller = new SeasonTintController([], palette)
    expect(() => controller.dispose()).not.toThrow()
  })
})
