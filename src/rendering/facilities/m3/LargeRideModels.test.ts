import { describe, expect, it } from 'vitest'

import {
  createFerrisWheelModel,
  createM3LargeRideModel,
  createRollerCoasterModel,
} from './LargeRideModels'

describe('M3 large ride models', () => {
  it('animates the ferris wheel only while running', () => {
    const model = createFerrisWheelModel()
    const wheel = model.group.getObjectByName('Ferris Wheel Animated Root')
    expect(wheel).toBeDefined()
    model.update(1, false)
    expect(wheel?.rotation.z).toBe(0)
    model.update(1, true)
    expect(wheel?.rotation.z).toBeLessThan(0)
    model.dispose()
  })

  it('moves the coaster train around its fixed track', () => {
    const model = createRollerCoasterModel()
    const train = model.group.getObjectByName('Coaster Train Animated Root')
    const before = train?.position.clone()
    model.update(1, true)
    expect(train?.position.equals(before ?? train.position)).toBe(false)
    model.dispose()
  })

  it('dispatches models by their facility model key', () => {
    const model = createM3LargeRideModel('ferris-wheel-harbour-low-poly')
    expect(model.group.name).toBe('M3 Ferris Wheel')
    model.dispose()
  })
})
