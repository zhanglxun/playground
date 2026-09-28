import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import {
  addMesh,
  createFacilityModelParts,
  createFeatureGroup,
  createMaterial,
  createSpinningGroup,
} from './facilityModelCtx'
import { rideAnimationCycleSeconds } from '../motionProfiles'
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
    // The shared clock now runs whenever the facility does (so spinning-part
    // -only models turn), but with nothing registered to drive there is
    // nothing for it to move.
    expect(parts.group.children).toHaveLength(0)
    expect(parts.group.rotation.y).toBe(0)
    expect(parts.group.position.y).toBe(0)
  })
})

describe('tickFacilityModel spinning parts', () => {
  function partsWithRotor(axis: 'x' | 'y' | 'z', speed: number): FacilityModelParts {
    const parts = createFacilityModelParts('Rotorcraft')
    parts.spinningParts.push({ object: new THREE.Object3D(), axis, speed })
    return parts
  }

  it.each([
    ['y' as const, 4],
    ['x' as const, -3],
    ['z' as const, 12],
  ])('spins a part about its own %s axis and leaves the other two alone', (axis, speed) => {
    const parts = partsWithRotor(axis, speed)
    const rotor = parts.spinningParts[0]!.object

    tickFacilityModel(parts, 0.5, true, 1, 1)

    expect(rotor.rotation[axis]).toBeCloseTo(0.5 * speed, 10)
    for (const other of ['x', 'y', 'z'] as const) {
      if (other !== axis) expect(rotor.rotation[other]).toBe(0)
    }
  })

  it('holds spinning parts still while the facility is not running', () => {
    const parts = partsWithRotor('y', 4)
    const rotor = parts.spinningParts[0]!.object

    tickFacilityModel(parts, 0.5, false, 1, 1)
    tickFacilityModel(parts, 0.5, false, 1, 1)
    tickFacilityModel(parts, 0.5, false, 1, 1)

    expect(rotor.rotation.y).toBe(0)
  })

  it('derives the angle from absolute elapsed time, not by accumulating', () => {
    // Two half-second frames must land exactly where one full-second frame
    // does, so the gallery's playback-speed slider cannot drift away from the
    // game's fixed step.
    const stepped = partsWithRotor('y', 7)
    tickFacilityModel(stepped, 0.5, true, 1, 1)
    tickFacilityModel(stepped, 0.5, true, 1, 1)

    const single = partsWithRotor('y', 7)
    tickFacilityModel(single, 1, true, 1, 1)

    expect(stepped.spinningParts[0]!.object.rotation.y).toBe(
      single.spinningParts[0]!.object.rotation.y,
    )
  })

  it('spins a model that has no ride animation at all', () => {
    // The reason this lives outside `RideAnimation`: a windmill or radar dish
    // has spinning parts and no path to travel, and must still turn.
    const parts = partsWithRotor('y', 2)
    expect(parts.animatedRoot).toBeNull()
    expect(parts.animation).toBeNull()

    tickFacilityModel(parts, 1.5, true, 1, 1)

    expect(parts.spinningParts[0]!.object.rotation.y).toBeCloseTo(3, 10)
  })

  it('spins alongside a ride animation without disturbing it', () => {
    const parts = createFacilityModelParts('Helicopter')
    parts.animatedRoot = new THREE.Group()
    parts.animation = { kind: 'spin', speed: 1 }
    const rotor = new THREE.Object3D()
    parts.spinningParts.push({ object: rotor, axis: 'y', speed: 20 })

    tickFacilityModel(parts, 0.25, true, 1, 1)

    expect(parts.animatedRoot.rotation.y).toBeCloseTo(0.25, 10)
    expect(rotor.rotation.y).toBeCloseTo(5, 10)
  })
})

describe('createSpinningGroup', () => {
  it('parents, positions and registers the pivot', () => {
    const parts = createFacilityModelParts('Chopper')
    const fuselage = createFeatureGroup(parts, 'Fuselage')

    const tailRotor = createSpinningGroup(parts, 'TailRotor', 'x', 30, 0.1, 1.2, -2.4, fuselage)

    expect(tailRotor.name).toBe('TailRotor')
    expect(tailRotor.parent).toBe(fuselage)
    expect(tailRotor.position.toArray()).toEqual([0.1, 1.2, -2.4])
    expect(parts.spinningParts).toEqual([{ object: tailRotor, axis: 'x', speed: 30 }])
  })

  it('defaults its parent to the model root', () => {
    const parts = createFacilityModelParts('Windmill')
    const blades = createSpinningGroup(parts, 'Blades', 'z', 1.5, 0, 6, 0)

    expect(blades.parent).toBe(parts.group)
    expect(parts.spinningParts).toHaveLength(1)
  })

  it('turns the blades hung off it once ticked', () => {
    const parts = createFacilityModelParts('Windmill')
    const blades = createSpinningGroup(parts, 'Blades', 'z', 2, 0, 6, 0)
    addMesh(
      parts,
      new THREE.BoxGeometry(4, 0.2, 0.2),
      createMaterial(parts, 0xffffff),
      0,
      0,
      0,
      blades,
    )

    tickFacilityModel(parts, 1, true, 1, 1)

    expect(blades.children).toHaveLength(1)
    expect(blades.rotation.z).toBeCloseTo(2, 10)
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

describe('tickFacilityModel flying home', () => {
  /**
   * A helicopter, wired the way its model builder wires one.
   *
   * The numbers do not have to be the shipped ones — what is under test is the
   * gate, not the geometry.
   */
  const buildHelicopter = (): FacilityModelParts => {
    const parts = createFacilityModelParts('Test helicopter')
    const root = new THREE.Group()
    parts.animatedRoot = root
    parts.animation = {
      kind: 'heli-tour',
      restY: 0.2,
      cruiseY: 20,
      radiusX: 12,
      radiusZ: 12,
      riseY: 2,
    }
    parts.group.add(root)
    return parts
  }

  const cycle = (parts: FacilityModelParts) => rideAnimationCycleSeconds(parts.animation!)!

  it('finishes the lap it is on after the ride stops taking passengers', () => {
    // The reported bug. `running` tracks the ride's *economic* status, which is
    // true for only part of a much longer `idle → boarding → safety-check →
    // running → unloading → cleaning` loop. Freezing the flight clock with it
    // left the helicopter stopped in mid-air, panel reading 「等待游客中」.
    const parts = buildHelicopter()
    const lap = cycle(parts)

    tickFacilityModel(parts, lap * 0.4, true, 1, 1)
    const strandedAt = parts.animatedRoot!.position.clone()
    expect(strandedAt.y).toBeGreaterThan(5)

    // Visitors stop coming. It must keep flying, not hang there.
    tickFacilityModel(parts, 1, false, 1, 1)
    expect(parts.animatedRoot!.position.equals(strandedAt)).toBe(false)
    expect(parts.animationTime).toBeGreaterThan(lap * 0.4)
  })

  it('parks exactly on its pad at the end of that lap and then stays put', () => {
    const parts = buildHelicopter()
    const lap = cycle(parts)
    tickFacilityModel(parts, lap * 0.5, true, 1, 1)

    // Long enough to overshoot the end of the lap several times over.
    tickFacilityModel(parts, lap * 3, false, 1, 1)
    expect(parts.animationTime).toBeCloseTo(lap, 6)
    expect(parts.animatedRoot!.position.y).toBeCloseTo(0.2, 6)
    expect(Math.hypot(parts.animatedRoot!.position.x, parts.animatedRoot!.position.z)).toBeCloseTo(
      0,
      6,
    )

    // And having landed, it does not creep forward on later idle frames.
    const parked = parts.animationTime
    for (let frame = 0; frame < 10; frame += 1) tickFacilityModel(parts, 0.5, false, 1, 1)
    expect(parts.animationTime).toBe(parked)
  })

  it('never takes off again on its own', () => {
    // Flying home is not the same as flying: a closed ride must not start a
    // second lap because nobody told it to.
    const parts = buildHelicopter()
    tickFacilityModel(parts, cycle(parts) * 0.9, true, 1, 1)
    for (let frame = 0; frame < 400; frame += 1) tickFacilityModel(parts, 0.5, false, 1, 1)
    expect(parts.animatedRoot!.position.y).toBeCloseTo(0.2, 6)
  })

  it('leaves a ride that has never run parked where its builder put it', () => {
    const parts = buildHelicopter()
    parts.animatedRoot!.position.set(0, 0.2, 0)
    tickFacilityModel(parts, 5, false, 1, 1)
    expect(parts.animationTime).toBe(0)
    expect(parts.animatedRoot!.position.y).toBe(0.2)
  })

  it('still freezes an animation with no home to return to', () => {
    // Only the flying kinds get this treatment. A carousel that stops mid-turn
    // is just a carousel that has stopped.
    const parts = createFacilityModelParts('Test carousel')
    const root = new THREE.Group()
    parts.animatedRoot = root
    parts.animation = { kind: 'spin', speed: 1 }
    parts.group.add(root)

    tickFacilityModel(parts, 2, true, 1, 1)
    const stoppedAt = parts.animationTime
    tickFacilityModel(parts, 2, false, 1, 1)
    expect(parts.animationTime).toBe(stoppedAt)
  })

  it('keeps the beacons lit while it is still in the air', () => {
    // A machine flying itself home with its lights already dark looks broken.
    const parts = buildHelicopter()
    const material = new THREE.MeshStandardMaterial()
    parts.runningLights.push({ material, litIntensity: 1.4, dimIntensity: 0.1 })

    tickFacilityModel(parts, cycle(parts) * 0.4, true, 1, 1)
    tickFacilityModel(parts, 1, false, 1, 1)
    expect(material.emissiveIntensity).toBe(1.4)

    // The frame it lands on still counts as airborne; the one after does not.
    tickFacilityModel(parts, cycle(parts), false, 1, 1)
    tickFacilityModel(parts, 0.1, false, 1, 1)
    expect(material.emissiveIntensity).toBe(0.1)
  })
})
