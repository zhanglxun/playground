import { describe, expect, it } from 'vitest'
import { ROTOR_SPIN_SPEED } from '../../../rendering/facilities/facilityModels/facilityModelCtx'
import { HELI_SCALE, createHeliKits } from './heliModel'

const extent = (positions: number[], axis: 0 | 1 | 2) => {
  let lo = Infinity,
    hi = -Infinity
  for (let i = axis; i < positions.length; i += 3) {
    lo = Math.min(lo, positions[i]!)
    hi = Math.max(hi, positions[i]!)
  }
  return hi - lo
}

describe('钻井平台直升机的模型（来自冰川直升机，规划 1.16.0 H1）', () => {
  const kits = createHeliKits()

  it('splits the glacier helicopter into airframe, main rotor and tail rotor, without its own helipad', () => {
    expect(kits.body.triangles).toBeGreaterThan(150)
    expect(kits.main.kit.triangles).toBeGreaterThan(20)
    expect(kits.tail.kit.triangles).toBeGreaterThan(8)
    // 面数小：三份加起来不到 1,200 个三角面（并进共用网格的顶点容量也要够）。
    expect(kits.body.triangles + kits.main.kit.triangles + kits.tail.kit.triangles).toBeLessThan(1200)
    // 原模型的停机坪（半径 ~ 1.4 的圆盘）没混进机身：机身比旋翼窄得多。
    expect(extent(kits.body.positions, 0)).toBeLessThan(3)
  })

  it('is small enough for the helideck and the rotors are as wide as the original', () => {
    const length = extent(kits.body.positions, 2)
    expect(length).toBeGreaterThan(2)
    expect(length).toBeLessThan(5.2)
    expect(extent(kits.main.kit.positions, 0)).toBeCloseTo(4.4 * HELI_SCALE, 1)
    expect(kits.skidDrop).toBeGreaterThan(0)
  })

  it('keeps the original rotor axes and the shared rotor speed', () => {
    expect(kits.main.axis).toBe('y')
    expect(kits.tail.axis).toBe('x')
    expect(kits.main.speed).toBe(ROTOR_SPIN_SPEED)
    expect(kits.tail.speed).toBeGreaterThan(kits.main.speed)
    // 主旋翼在机身上方，尾旋翼在机尾（-z）。
    expect(kits.main.pivot[1]).toBeGreaterThan(extent(kits.body.positions, 1) * 0.6)
    expect(kits.tail.pivot[2]).toBeLessThan(-1)
  })
})
