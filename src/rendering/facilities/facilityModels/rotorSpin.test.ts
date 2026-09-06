import { describe, expect, it } from 'vitest'

import {
  disposeFacilityModelParts,
  ROTOR_SPIN_SPEED,
  TAIL_ROTOR_SPIN_SPEED,
} from './facilityModelCtx'
import { createBiplaneRunwayModel } from './biplaneRunwayModel'
import { createGlacierHelicopterModel } from './glacierHelicopterModel'

/**
 * 两架飞行器共享一套旋翼转速。
 *
 * 它们各有一条航线（`heli-tour` / `runway-flight`），但动力输出的观感必须一致——
 * 曾经主旋翼写死 9、螺旋桨写死 26，同屏放在一起时直升机像在滑翔。这组断言把
 * "两边共用同一个常量"钉死，避免下次调其中一个时又分叉。
 */
describe('旋翼转速契约', () => {
  const build = () => ({
    heli: createGlacierHelicopterModel({ worldWidth: 8, worldDepth: 8, flightRange: 0 }),
    biplane: createBiplaneRunwayModel({ worldWidth: 18, worldDepth: 8, flightRange: 0 }),
  })

  it('直升机主旋翼与双翼机螺旋桨转速相同', () => {
    const { heli, biplane } = build()
    const mainRotor = heli.spinningParts.find((part) => part.object.name === 'Main Rotor')
    const propeller = biplane.spinningParts.find((part) => part.object.name === 'Propeller')

    expect(mainRotor?.speed).toBe(ROTOR_SPIN_SPEED)
    expect(propeller?.speed).toBe(ROTOR_SPIN_SPEED)
    expect(mainRotor?.speed).toBe(propeller?.speed)

    disposeFacilityModelParts(heli)
    disposeFacilityModelParts(biplane)
  })

  it('尾桨比主旋翼快，但仍在不会看成倒转的范围内', () => {
    const { heli, biplane } = build()
    const tailRotor = heli.spinningParts.find((part) => part.object.name === 'Tail Rotor')
    expect(tailRotor?.speed).toBe(TAIL_ROTOR_SPIN_SPEED)
    expect(TAIL_ROTOR_SPIN_SPEED).toBeGreaterThan(ROTOR_SPIN_SPEED)

    // 叶片有旋转对称性，转向能否被看对取决于**每帧转过的角度 < 对称周期的一半**。
    // 按最低的 30fps 校核：主旋翼 4 叶（周期 90°）、尾桨 2 叶（周期 180°）。
    const worstCaseFrameSeconds = 1 / 30
    expect(ROTOR_SPIN_SPEED * worstCaseFrameSeconds).toBeLessThan(Math.PI / 4)
    expect(TAIL_ROTOR_SPIN_SPEED * worstCaseFrameSeconds).toBeLessThan(Math.PI / 2)

    disposeFacilityModelParts(heli)
    disposeFacilityModelParts(biplane)
  })
})
