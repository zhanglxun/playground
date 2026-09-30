import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { AORAKI_SUMMIT, RANGE_RIDGE, rangeHeightAt } from './newZealandRange'
import { SNOW_LINE, createRangeMesh, rangeFaceColour } from './newZealandRangeMesh'
import {
  CELL_SIZE,
  NEW_ZEALAND_TERRAIN,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  classifyCell,
  isRangeCell,
} from './newZealandTerrain'
import { NEW_ZEALAND_THEME } from './newZealandTheme'

/**
 * 南阿尔卑斯是一条脊线高度场，不是一堆锥。这些断言断在"看得见"的量上：
 * 上一版山体 266 个三角面、最高 22，单元测试全绿却谈不上是山。
 */
describe('南阿尔卑斯山脊', () => {
  it('库克山是全岛最高点，且高于翡翠孤峰的 48', () => {
    expect(AORAKI_SUMMIT.height).toBeGreaterThan(48)
    expect(rangeHeightAt(AORAKI_SUMMIT.x, AORAKI_SUMMIT.z)).toBeGreaterThan(48)
  })

  it('脊线上至少有 4 个彼此被鞍部隔开的山峰', () => {
    let peaks = 0
    for (let index = 1; index < RANGE_RIDGE.length - 1; index += 1) {
      const node = RANGE_RIDGE[index]!
      if (
        node.height > RANGE_RIDGE[index - 1]!.height &&
        node.height > RANGE_RIDGE[index + 1]!.height
      ) {
        peaks += 1
      }
    }
    expect(peaks).toBeGreaterThanOrEqual(4)
  })

  it('山面有真实的起伏：网格三角面数量与高差都远超旧版的 266 面', () => {
    const { mesh } = createRangeMesh(NEW_ZEALAND_THEME.world.environment.groundSurfaceY)
    const triangles = mesh.geometry.getAttribute('position').count / 3
    expect(triangles).toBeGreaterThan(5_000)
    expect(triangles).toBeLessThan(40_000)
    mesh.geometry.computeBoundingBox()
    expect(mesh.geometry.boundingBox!.max.y).toBeGreaterThan(50)
    mesh.geometry.dispose()
  })

  it('雪线以上是雪、以下是草与岩，山顶不会退化成一色', () => {
    const summit = rangeFaceColour(55, 0.2, 0, 0, 0)
    const foot = rangeFaceColour(1, 0.02, 0, 0, 0)
    const brightness = (colour: THREE.Color) => (colour.r + colour.g + colour.b) / 3
    expect(brightness(summit)).toBeGreaterThan(0.85)
    expect(foot.g).toBeGreaterThan(foot.r)
    expect(SNOW_LINE).toBeLessThan(AORAKI_SUMMIT.height)
  })

  it('山脚的保护格由高度场推导：山头格是保护格，预置公园一格都没被吞', () => {
    const summitCell = {
      x: Math.floor((AORAKI_SUMMIT.x - ORIGIN_WORLD_X) / CELL_SIZE),
      y: Math.floor((AORAKI_SUMMIT.z - ORIGIN_WORLD_Z) / CELL_SIZE),
    }
    expect(classifyCell(summitCell.x, summitCell.y)).toBe('protected')
    expect(NEW_ZEALAND_TERRAIN.aorakiRange.length).toBeGreaterThan(200)
    for (const road of NEW_ZEALAND_THEME.initialState.roads) {
      expect(isRangeCell(road.x, road.y), `道路 (${road.x},${road.y}) 压在山上`).toBe(false)
    }
    for (const facility of NEW_ZEALAND_THEME.initialState.facilities) {
      const { x, y } = facility.gridPosition
      expect(classifyCell(x, y), `${facility.id} 起点不可建`).toBe('buildable')
    }
  })

  it('默认镜头下，山脊的遮挡带碰不到预置公园', () => {
    // 正交相机：高 h 的山遮住其身后 h / tan(仰角) 的地面，沿视线水平方向。
    const { initialPosition, initialTarget } = NEW_ZEALAND_THEME.world.camera
    const dx = initialTarget[0] - initialPosition[0]
    const dz = initialTarget[2] - initialPosition[2]
    const horizontal = Math.hypot(dx, dz)
    const tanElevation = initialPosition[1] / horizontal
    const direction = { x: dx / horizontal, z: dz / horizontal }
    const park = {
      minX: ORIGIN_WORLD_X + 37 * CELL_SIZE,
      maxX: ORIGIN_WORLD_X + 66 * CELL_SIZE,
      minZ: ORIGIN_WORLD_Z + 188 * CELL_SIZE,
      maxZ: ORIGIN_WORLD_Z + 202 * CELL_SIZE,
    }
    let worst = Infinity
    for (let x = -50; x <= 20; x += 2) {
      for (let z = 30; z <= 230; z += 2) {
        const height = rangeHeightAt(x, z)
        if (height < 8) continue
        const reach = height / tanElevation
        for (let step = 0; step <= reach; step += 2) {
          const shadowX = x + direction.x * step
          const shadowZ = z + direction.z * step
          const inside =
            shadowX >= park.minX &&
            shadowX <= park.maxX &&
            shadowZ >= park.minZ &&
            shadowZ <= park.maxZ
          // 山自己的高度随距离衰减：走到 step 时地面已被遮住的条件是 height - step*tan > 0。
          if (inside && height - step * tanElevation > 0) worst = Math.min(worst, step)
        }
      }
    }
    expect(worst, '山脊遮住了预置公园').toBe(Infinity)
  })
})

describe('山体表面层理与坡脚碎石（0.7.0 R2）', () => {
  it('山腰有层理：中段高度沿山坡方向出现台阶，山顶与山脚不受影响', async () => {
    const { STRATA_STEP } = await import('./newZealandRange')
    expect(STRATA_STEP).toBeGreaterThan(2.5)
    // 库克山山顶高度仍按脊线剖面（层理在山顶线上遮罩为零）。
    expect(rangeHeightAt(AORAKI_SUMMIT.x, AORAKI_SUMMIT.z)).toBeGreaterThan(
      AORAKI_SUMMIT.height * 0.85,
    )
    // 沿垂直脊线方向由山顶走向山脚：坡度突然变缓的"岩架"处，相邻两步的落差远小于前后。
    let shelves = 0
    for (const dz of [6, 9, 14]) {
      const row: number[] = []
      for (let step = 0; step <= 40; step += 1) {
        row.push(rangeHeightAt(AORAKI_SUMMIT.x + 2 + step * 0.6, AORAKI_SUMMIT.z + dz))
      }
      for (let index = 1; index < row.length - 1; index += 1) {
        const before = row[index - 1]! - row[index]!
        const here = row[index]! - row[index + 1]!
        const after = row[index + 1]! - (row[index + 2] ?? 0)
        if (row[index]! > 12 && here < 0.55 * Math.min(before, after)) shelves += 1
      }
    }
    expect(shelves).toBeGreaterThanOrEqual(1)
  })

  it('层理让山面出现明暗岩带：同一坡度下不同高度的岩石色不同', () => {
    const a = rangeFaceColour(24, 0.4, 0, 3, 5)
    const b = rangeFaceColour(24 + 1.7, 0.4, 0, 3, 5)
    expect(a.equals(b)).toBe(false)
  })
})

describe('坡脚碎石堆', () => {
  it('只落在山面之上、坡脚的坡地上，数量克制', async () => {
    const { collectBoulders } = await import('./newZealandScree')
    const boulders = collectBoulders()
    expect(boulders.length).toBeGreaterThan(120)
    expect(boulders.length).toBeLessThanOrEqual(320)
    for (const boulder of boulders) {
      expect(rangeHeightAt(boulder.x, boulder.z)).toBeCloseTo(boulder.surface, 6)
      expect(boulder.surface).toBeGreaterThan(0.6)
      expect(boulder.surface).toBeLessThanOrEqual(13)
    }
    expect(collectBoulders()).toEqual(boulders)
  })
})
