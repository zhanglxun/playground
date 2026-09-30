import { describe, expect, it } from 'vitest'

import { LAKES, lakeAtCell, lakeCentre, lakeContains, lakeOutline } from './newZealandLakes'
import { classifyCell, isSouthIslandLand, isCoastalFringe } from './newZealandTerrain'
import { NEW_ZEALAND_TERRAIN } from './newZealandTerrain'

describe('南岛湖泊', () => {
  it('有四座湖：普卡基、蒂卡波、瓦纳卡、瓦卡蒂普', () => {
    expect(LAKES.map((lake) => lake.id)).toEqual([
      'lake-pukaki',
      'lake-tekapo',
      'lake-wanaka',
      'lake-wakatipu',
    ])
  })

  it('每座湖的轮廓是一个有面积的简单多边形，湖心在自己的轮廓里', () => {
    for (const lake of LAKES) {
      const outline = lakeOutline(lake)
      expect(outline.points.length).toBeGreaterThan(40)
      // 鞋带公式：面积不为 0，且不是一条线。
      let area = 0
      for (let index = 0; index < outline.points.length; index += 1) {
        const [x1, z1] = outline.points[index]!
        const [x2, z2] = outline.points[(index + 1) % outline.points.length]!
        area += x1 * z2 - x2 * z1
      }
      expect(Math.abs(area) / 2, `${lake.id} 面积太小`).toBeGreaterThan(150)
      const centre = lakeCentre(lake)
      expect(lakeContains(lake, centre.x, centre.z), `${lake.id} 湖心不在轮廓内`).toBe(true)
    }
  })

  it('湖的格子全在南岛陆地上，且不和海岸带、桥廊相接，也不压在山上', () => {
    const mountain = new Set(NEW_ZEALAND_TERRAIN.aorakiRange.map(({ x, y }) => `${x}:${y}`))
    for (const lake of LAKES) {
      let cells = 0
      for (let y = 140; y < 300; y += 1) {
        for (let x = 0; x < 104; x += 1) {
          if (lakeAtCell(x, y)?.id !== lake.id) continue
          cells += 1
          expect(isSouthIslandLand(x, y), `${lake.id} (${x},${y}) 不在陆地上`).toBe(true)
          expect(mountain.has(`${x}:${y}`), `${lake.id} (${x},${y}) 压在山上`).toBe(false)
          expect(classifyCell(x, y)).toBe('water')
          // 湖岸不能直接是海：否则湖会和海连成一片。
          expect(isCoastalFringe(x, y)).toBe(false)
        }
      }
      expect(cells, `${lake.id} 格子太少`).toBeGreaterThan(20)
    }
  })

  it('四座湖彼此分开，不相互粘连', () => {
    for (const a of LAKES) {
      for (const b of LAKES) {
        if (a.id >= b.id) continue
        const outlineB = lakeOutline(b)
        for (const [x, z] of lakeOutline(a).points) {
          expect(outlineB.points.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 2.5)).toBe(false)
        }
      }
    }
  })
})
