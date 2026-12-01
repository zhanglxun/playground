import { describe, expect, it } from 'vitest'
import { BOX_EGGS, MECHA_PARTS, MECHA_ROBOTS, TOYS } from './toyCatalog'
import { eggKit, toyKit, vehicleKit } from './toyModels'
import { robotKit, robotPartKit } from './robotModels'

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
  it('霸王龙尾巴从身体向后逐渐收尖', () => {
    const trex = TOYS.find((item) => item.dino?.kind === 'trex')!
    const positions = toyKit(trex).positions
    const section = (z: number) => {
      let width = 0
      for (let i = 0; i < positions.length; i += 3)
        if (Math.abs(positions[i + 2]! - z) < 0.001) width = Math.max(width, Math.abs(positions[i]!))
      return width
    }
    const tip = section(-0.59)
    const root = section(-0.17)
    expect(tip).toBeGreaterThan(0)
    expect(root).toBeGreaterThan(tip * 3)
  })
  it('21 位角色都有整机、蓝图零件和各自的变形形态', () => {
    expect(MECHA_ROBOTS).toHaveLength(21)
    for (const robot of MECHA_ROBOTS) {
      checkModel(robotKit(robot))
      checkModel(vehicleKit(robot))
      for (const part of MECHA_PARTS) checkModel(robotPartKit(robot, part))
    }
  })
})
