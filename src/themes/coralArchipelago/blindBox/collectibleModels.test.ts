import { describe, expect, it } from 'vitest'
import { BOX_EGGS, MECHA_ROBOTS, TOYS } from './toyCatalog'
import { eggKit, toyKit, vehicleKit } from './toyModels'
import { robotKit } from './robotModels'

function checkModel(kit: ReturnType<typeof toyKit>) {
  const geometry = kit.build()
  const points = geometry.getAttribute('position')
  expect(points.count).toBeGreaterThan(0)
  expect(Array.from(points.array).every(Number.isFinite)).toBe(true)
  expect(geometry.boundingBox!.min.y).toBeGreaterThanOrEqual(-0.001)
  expect(geometry.boundingBox!.max.y).toBeLessThan(2)
  geometry.dispose()
}
describe('盲盒模型', () => {
  it('每种恐龙、机器人零件和彩蛋都能生成可展示的几何体', () => {
    for (const toy of TOYS.filter((item) => item.dino || item.mecha)) checkModel(toyKit(toy))
    for (const egg of BOX_EGGS) checkModel(eggKit(egg))
  })
  it('六位角色都有整机和各自的变形形态', () => {
    expect(MECHA_ROBOTS).toHaveLength(6)
    for (const robot of MECHA_ROBOTS) {
      checkModel(robotKit(robot))
      checkModel(vehicleKit(robot))
    }
  })
})
