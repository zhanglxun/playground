import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createFacilityModelParts } from './facilityModelCtx'
import {
  applyRideAnimation,
  computeGlowPulse,
  computeNightFactor,
  tickFacilityModel,
} from './facilityModelRuntime'
import type { FacilityModelParts } from './facilityModelTypes'

/**
 * These lock the curves and the gating that `PlacedFacilityRenderer.update()`
 * used to hold inline, so migrating the 12 inline builders one at a time
 * cannot quietly change how any of them behaves per frame — and so the model
 * gallery, which drives facilities through the same functions, shows what
 * the game shows. See docs/planning/milestones/L2-设施模型注册表化-实施计划.md §4.2.
 */

/** The pre-extraction expression, reproduced here as the reference. */
function legacyNightFactor(daylight: number): number {
  return 1 - THREE.MathUtils.smoothstep(THREE.MathUtils.clamp(daylight, 0, 1), 0.18, 0.82)
}

describe('computeNightFactor', () => {
  it('matches the pre-extraction curve across the daylight range', () => {
    for (const daylight of [-0.5, 0, 0.1, 0.18, 0.3, 0.5, 0.7, 0.82, 0.95, 1, 1.4]) {
      expect(computeNightFactor(daylight)).toBeCloseTo(legacyNightFactor(daylight), 10)
    }
  })

  it('is fully lit at deep night and fully off at noon', () => {
    expect(computeNightFactor(0)).toBeCloseTo(1, 10)
    expect(computeNightFactor(1)).toBeCloseTo(0, 10)
  })

  it('holds the glow through twilight instead of blinking', () => {
    // The whole point of the smoothstep shoulders: a small daylight wobble
    // around dusk must not flip lights on and off.
    expect(computeNightFactor(0.15)).toBeCloseTo(1, 10)
    expect(computeNightFactor(0.85)).toBeCloseTo(0, 10)
  })
})

describe('computeGlowPulse', () => {
  it('matches the pre-extraction expression', () => {
    for (const seconds of [0, 0.5, 1, 3.7, 12, 60]) {
      expect(computeGlowPulse(seconds)).toBeCloseTo(0.86 + 0.14 * Math.sin(seconds * 1.7), 10)
    }
  })

  it('breathes within [0.72, 1]', () => {
    for (let seconds = 0; seconds < 12; seconds += 0.05) {
      const pulse = computeGlowPulse(seconds)
      expect(pulse).toBeGreaterThanOrEqual(0.72 - 1e-9)
      expect(pulse).toBeLessThanOrEqual(1 + 1e-9)
    }
  })
})

function partsWithBeacon(): FacilityModelParts {
  const parts = createFacilityModelParts('Test Facility')
  parts.runningLights.push({
    material: new THREE.MeshStandardMaterial({ emissiveIntensity: 0.08 }),
    litIntensity: 0.9,
    dimIntensity: 0.08,
  })
  return parts
}

describe('tickFacilityModel', () => {
  it('advances the animation only while running', () => {
    const parts = createFacilityModelParts('Spinner')
    parts.animatedRoot = new THREE.Group()
    parts.animation = { kind: 'spin', speed: 2 }

    tickFacilityModel(parts, 1, false, 1, 1)
    expect(parts.animationTime).toBe(0)
    expect(parts.animatedRoot.rotation.y).toBe(0)

    tickFacilityModel(parts, 1, true, 1, 1)
    expect(parts.animationTime).toBe(1)
    expect(parts.animatedRoot.rotation.y).toBeCloseTo(2, 10)
  })

  it('brightens running lights only while running', () => {
    const parts = partsWithBeacon()
    const light = parts.runningLights[0]!

    tickFacilityModel(parts, 0.016, false, 1, 1)
    expect(light.material.emissiveIntensity).toBe(0.08)

    tickFacilityModel(parts, 0.016, true, 1, 1)
    expect(light.material.emissiveIntensity).toBe(0.9)
  })

  it('gates the night glow on running state, night factor and pulse', () => {
    const parts = createFacilityModelParts('Glower')
    const spriteMaterial = new THREE.SpriteMaterial({ opacity: 1 })
    const lanternMaterial = new THREE.MeshStandardMaterial()
    parts.nightGlow = {
      sprite: new THREE.Sprite(spriteMaterial),
      spriteMaterial,
      spriteOpacity: 0.8,
      lanternMaterial,
      lanternIntensity: 2,
      idleFactor: 0.25,
    }

    tickFacilityModel(parts, 0.016, true, 1, 1)
    expect(spriteMaterial.opacity).toBeCloseTo(0.8, 10)
    expect(lanternMaterial.emissiveIntensity).toBeCloseTo(2, 10)

    // Idle keeps a dimmer ember rather than going dark.
    tickFacilityModel(parts, 0.016, false, 1, 1)
    expect(spriteMaterial.opacity).toBeCloseTo(0.8 * 0.25, 10)

    // Full daylight switches it off entirely.
    tickFacilityModel(parts, 0.016, true, 0, 1)
    expect(spriteMaterial.opacity).toBeCloseTo(0, 10)
    expect(parts.nightGlow.sprite.visible).toBe(false)
  })

  it('leaves a model with no animation, lights or glow untouched', () => {
    const parts = createFacilityModelParts('Static')
    expect(() => tickFacilityModel(parts, 0.016, true, 1, 1)).not.toThrow()
    expect(parts.animationTime).toBe(0)
  })
})

describe('applyRideAnimation', () => {
  it('bobs only the children that carry gallop metadata', () => {
    const root = new THREE.Group()
    const horse = new THREE.Object3D()
    horse.userData.bobPhase = 0
    horse.userData.bobBaseY = 1
    const platform = new THREE.Object3D()
    platform.position.y = 5
    root.add(horse, platform)

    applyRideAnimation(
      root,
      { kind: 'carousel-gallop', spinSpeed: 1, bobAmplitude: 0.2, bobSpeed: 4 },
      Math.PI / 8,
    )

    expect(horse.position.y).not.toBe(1)
    // The platform, canopy and fence must stay put.
    expect(platform.position.y).toBe(5)
  })
})
