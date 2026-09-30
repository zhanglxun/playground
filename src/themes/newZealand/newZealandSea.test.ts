import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { CELL_SIZE, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'
import {
  SEA_BEACH_WIDTH,
  SEA_SHELF_END,
  coastDistanceAt,
  createSea,
  seaBedColour,
  seaDepthAt,
} from './newZealandSea'
import { isSouthIslandLand } from './newZealandTerrain'
import { NEW_ZEALAND_THEME } from './newZealandTheme'

const groundY = NEW_ZEALAND_THEME.world.environment.groundSurfaceY
const waterY = NEW_ZEALAND_THEME.world.environment.waterLevel + 0.3
const dryBeachTop = groundY - 0.06 - waterY

/**
 * 回归：距离场最外两圈曾在模糊时被留成 0（= 陆地），海床沿场边缘抬成一条一格宽的
 * 浅滩，画面上就是库克山外海一条笔直的橄榄色线。
 */
describe('海岸距离场的边缘', () => {
  it('远离海岸的外海，包括场的最外圈，距离都大于浅滩范围', () => {
    const west = ORIGIN_WORLD_X - 60
    const east = ORIGIN_WORLD_X + 104 * CELL_SIZE + 60
    const north = ORIGIN_WORLD_Z - 60
    const south = ORIGIN_WORLD_Z + 300 * CELL_SIZE + 60
    for (const x of [west + 0.6, west + 1.5, west + 2.5, west + 3.5]) {
      for (const z of [60, 112, 200]) {
        expect(coastDistanceAt(x, z), `x=${x} z=${z}`).toBeGreaterThan(SEA_SHELF_END)
      }
    }
    for (const z of [north + 0.6, north + 1.5, south - 2.5, south - 1.5]) {
      expect(coastDistanceAt(0, z), `z=${z}`).toBeGreaterThan(SEA_SHELF_END)
    }
    for (const x of [east - 2.5, east - 1.5]) {
      expect(coastDistanceAt(x, 100), `x=${x}`).toBeGreaterThan(SEA_SHELF_END)
    }
  })
})

/** 海：海床由离岸距离驱动，水面半透明，岸线与外圈各有一片行进浪。 */
describe('新西兰的海', () => {
  it('离岸距离：陆地为 0，向海一侧近似等于到岸的直线距离', () => {
    // 南岛某一行的东岸外侧：从最后一个陆地格的右缘向东走。
    let coastX = 0
    const row = 190
    for (let x = 0; x < 104; x += 1) if (isSouthIslandLand(x, row)) coastX = x
    const edge = ORIGIN_WORLD_X + (coastX + 1) * CELL_SIZE
    const z = ORIGIN_WORLD_Z + (row + 0.5) * CELL_SIZE
    expect(coastDistanceAt(edge - 3, z)).toBe(0)
    for (const offset of [6, 12, 20]) {
      const distance = coastDistanceAt(edge + offset, z)
      // 模糊过一遍，允许一个格宽的误差。
      expect(distance).toBeGreaterThan(offset - 2.5)
      expect(distance).toBeLessThan(offset + 2.5)
    }
  })

  it('海床剖面：干沙滩 → 水线 → 浅滩 → 陡降，单调加深并在陆架尽头贴近深海', () => {
    let previous = -Infinity
    for (let distance = 0; distance <= SEA_SHELF_END + 4; distance += 0.5) {
      const depth = seaDepthAt(distance, dryBeachTop)
      expect(depth).toBeGreaterThanOrEqual(previous - 1e-9)
      previous = depth
    }
    expect(seaDepthAt(0, dryBeachTop)).toBeLessThan(-0.3)
    expect(seaDepthAt(SEA_BEACH_WIDTH, dryBeachTop)).toBeCloseTo(0.12, 1)
    expect(seaDepthAt(SEA_SHELF_END, dryBeachTop)).toBeGreaterThan(10)
  })

  it('颜色随水深变化：沙滩偏黄、浅滩偏青、深水偏蓝且更暗', () => {
    const sand = seaBedColour(-0.3, 0, 0, new THREE.Color())
    const shelf = seaBedColour(1.2, 0, 0, new THREE.Color())
    const deep = seaBedColour(10, 0, 0, new THREE.Color())
    expect(sand.r).toBeGreaterThan(sand.b)
    expect(shelf.b).toBeGreaterThan(shelf.r)
    const luma = (colour: THREE.Color) => colour.r * 0.3 + colour.g * 0.59 + colour.b * 0.11
    expect(luma(deep)).toBeLessThan(luma(shelf))
  })

  it('四层齐全，海面半透明且不写深度，浪片贴着水线而不是水底', () => {
    const sea = createSea({ groundY, waterY })
    const names = new Map<string, THREE.Mesh>()
    sea.root.traverse((object) => {
      if (object instanceof THREE.Mesh) names.set(object.name, object)
    })
    expect([...names.keys()].sort()).toEqual(
      ['半透明海面', '岸线行进浪', '外圈破浪', '海床', '深海'].sort(),
    )
    const surface = names.get('半透明海面')!.material as THREE.Material
    expect(surface.transparent).toBe(true)
    expect(surface.depthWrite).toBe(false)
    for (const name of ['岸线行进浪', '外圈破浪']) {
      const foam = names.get(name)!
      const positions = foam.geometry.getAttribute('position')
      expect(positions.count / 3, `${name} 面数`).toBeGreaterThan(1500)
      for (let index = 0; index < positions.count; index += 97) {
        // 浪片要么贴着水面上方一点点，要么跟着滩坡往上，绝不沉到水下。
        expect(positions.getY(index)).toBeGreaterThanOrEqual(waterY + 0.05)
      }
    }
    const bed = names.get('海床')!.geometry.getAttribute('position')
    expect(bed.count / 3).toBeGreaterThan(8_000)
    expect(bed.count / 3).toBeLessThan(25_000)
    sea.root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose()
        ;(object.material as THREE.Material).dispose()
      }
    })
  })

  it('update 只推进时间，不分配新对象', () => {
    const sea = createSea({ groundY, waterY })
    const before = sea.root.children.length
    for (let second = 0; second < 50; second += 1) sea.update(second)
    expect(sea.root.children.length).toBe(before)
  })
})
