import type * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { hotAirBalloonCycleSeconds } from '../motionProfiles'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'
import { createHotAirBalloonModel, HOT_AIR_BALLOON_FACILITY_MODELS } from './hotAirBalloonModel'

const BALLOON = FACILITY_DEFINITIONS['hot-air-balloon']!
const GRID_CELL_SIZE = 2

function buildBalloon(
  facilityId = 'balloon-1',
  width: number = BALLOON.footprint.width,
  flightRange = 0,
) {
  return createHotAirBalloonModel({ worldWidth: width * GRID_CELL_SIZE, facilityId, flightRange })
}

describe('hot air balloon facility model', () => {
  it('drifts at footprint scale with no range, and across the park with one', () => {
    // M13 §11's two modes. The gallery passes 0 and must keep the wander this
    // model was signed off on; the game passes a map-clamped range, and the
    // balloon then has to cruise high enough to clear terrain it never used
    // to fly over.
    const local = buildBalloon('balloon-local')
    const world = buildBalloon('balloon-world', BALLOON.footprint.width, 50)
    type Drift = Extract<typeof local.animation, { kind: 'balloon-drift' }>
    const a = local.animation as Drift
    const b = world.animation as Drift

    expect(b.driftRadius).toBeGreaterThan(a.driftRadius * 3)
    expect(b.cruiseY).toBeGreaterThan(12)
    disposeFacilityModelParts(local)
    disposeFacilityModelParts(world)
  })

  it('registers under the modelKey the facility definition names', () => {
    expect(HOT_AIR_BALLOON_FACILITY_MODELS[BALLOON.modelKey]).toBeDefined()
  })

  it('fills every slot on the parts contract — this is the model that proves the interface', () => {
    const parts = buildBalloon()
    expect(parts.animatedRoot).not.toBeNull()
    expect(parts.animation?.kind).toBe('balloon-drift')
    expect(parts.followTarget).toBe(parts.animatedRoot)
    expect(parts.runningLights.length).toBeGreaterThan(0)
    expect(parts.nightGlow).not.toBeNull()
    expect(parts.nightGlow!.lanternMaterial).not.toBeNull()
    disposeFacilityModelParts(parts)
  })

  it('flies while running, comes home when it stops, and then holds still', () => {
    const parts = buildBalloon()
    const rig = parts.animatedRoot!
    const restY = rig.position.y
    const cycle = hotAirBalloonCycleSeconds(
      parts.animation as Extract<typeof parts.animation, { kind: 'balloon-drift' }>,
    )

    // `balloon-drift` starts with a ground hold, so advance well past it.
    tickFacilityModel(parts, cycle * 0.4, true, 1, 1)
    expect(rig.position.y).toBeGreaterThan(restY)

    // Visitors stop coming mid-flight. A balloon left hanging in the sky with
    // its panel reading 「等待游客中」 was the bug; it lands first.
    const airborne = rig.position.clone()
    tickFacilityModel(parts, 3, false, 1, 1)
    expect(rig.position.equals(airborne)).toBe(false)

    tickFacilityModel(parts, cycle, false, 1, 1)
    expect(rig.position.y).toBeCloseTo(restY, 5)
    const landed = rig.position.clone()
    tickFacilityModel(parts, 30, false, 1, 1)
    expect(rig.position.equals(landed)).toBe(true)
    disposeFacilityModelParts(parts)
  })

  it('carries its riders into the sky instead of leaving them on the pad', () => {
    // The riders group used to hang off the static model root, so lift-off
    // left two little figures standing on the empty landing pad.
    const parts = buildBalloon()
    const rig = parts.animatedRoot!
    let riders: THREE.Object3D | undefined
    parts.group.traverse((object) => {
      if (object.name === 'Hot Air Balloon Riders') riders = object
    })
    expect(riders).toBeDefined()

    let ancestor = riders!.parent
    while (ancestor && ancestor !== rig) ancestor = ancestor.parent
    expect(ancestor).toBe(rig)
    disposeFacilityModelParts(parts)
  })

  it('keeps a dimmer ember when idle and goes dark at noon', () => {
    const parts = buildBalloon()
    const glow = parts.nightGlow!

    // Idle first, while it is still parked: once the balloon is airborne the
    // burner stays lit until it lands, however its status reads.
    tickFacilityModel(parts, 0.016, false, 1, 1)
    const idleNight = glow.spriteMaterial.opacity
    tickFacilityModel(parts, 0.016, true, 1, 1)
    const runningNight = glow.spriteMaterial.opacity
    tickFacilityModel(parts, 0.016, true, 0, 1)
    const runningNoon = glow.spriteMaterial.opacity

    expect(runningNight).toBeGreaterThan(idleNight)
    expect(idleNight).toBeGreaterThan(0)
    expect(runningNoon).toBeCloseTo(0, 10)
    disposeFacilityModelParts(parts)
  })

  it('brightens the burner only while running', () => {
    const parts = buildBalloon()
    const light = parts.runningLights[0]!
    tickFacilityModel(parts, 0.016, false, 1, 1)
    expect(light.material.emissiveIntensity).toBe(light.dimIntensity)
    tickFacilityModel(parts, 0.016, true, 1, 1)
    expect(light.material.emissiveIntensity).toBe(light.litIntensity)
    disposeFacilityModelParts(parts)
  })

  it('picks its palette deterministically from the facility id', () => {
    // A reloaded save — and a reloaded gallery — must not repaint the
    // balloon. See M11 §9.4.
    const colourOf = (facilityId: string) => {
      const parts = createHotAirBalloonModel({ worldWidth: 8, facilityId, flightRange: 0 })
      const envelope = parts.geometries
        .map((geometry) => geometry.getAttribute('color'))
        .find((attribute) => attribute !== undefined)!
      const first = [envelope.getX(0), envelope.getY(0), envelope.getZ(0)]
      disposeFacilityModelParts(parts)
      return first
    }
    expect(colourOf('balloon-a')).toEqual(colourOf('balloon-a'))
    // Different ids should generally differ; assert on a pair known to hash
    // apart rather than on all pairs, since 7 palettes will collide.
    expect(colourOf('balloon-a')).not.toEqual(colourOf('balloon-d'))
  })

  it('releases the night glow materials, which live outside parts.materials', () => {
    const parts = buildBalloon()
    expect(parts.nightGlow).not.toBeNull()
    disposeFacilityModelParts(parts)
    // `disposeNightGlow` clears the slot, which is how the renderer knows
    // the sprite material is gone.
    expect(parts.nightGlow).toBeNull()
  })
})
