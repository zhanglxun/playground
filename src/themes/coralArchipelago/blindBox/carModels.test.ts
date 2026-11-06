import { describe, expect, it } from 'vitest'
import { TOYS } from './toyCatalog'
import { toyKit } from './toyModels'

describe('赛车图鉴模型', () => {
  it('每辆车都有有限的几何数据，底部贴近地面，尺寸适合现有展台', () => {
    const cars = TOYS.filter((toy) => toy.car)
    expect(cars).toHaveLength(12)
    for (const car of cars) {
      const geometry = toyKit(car).build()
      const position = geometry.getAttribute('position')
      expect(position.count, car.id).toBeGreaterThan(0)
      expect(Array.from(position.array).every(Number.isFinite), car.id).toBe(true)
      const box = geometry.boundingBox!
      expect(box.min.y, car.id).toBeGreaterThanOrEqual(-0.001)
      expect(box.max.y, car.id).toBeLessThan(1)
      expect(box.max.z - box.min.z, car.id).toBeLessThan(1.4)
      geometry.dispose()
    }
  })
})
