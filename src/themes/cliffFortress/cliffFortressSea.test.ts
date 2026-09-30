import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { CLIFF_FORTRESS_THEME as theme } from './cliffFortressTheme'
import {
  CLIFF_ABYSS_COLOUR,
  bayWeight,
  cliffSeaBedColour,
  cliffSeaDepth,
  createCliffSea,
} from './cliffFortressSea'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'
import { createCliffFortressWorld } from './createCliffFortressWorld'

const brightness = (colour: THREE.Color) => (colour.r + colour.g + colour.b) / 3
const colourAt = (distance: number, x: number, z: number) =>
  cliffSeaBedColour(cliffSeaDepth(distance), x, z, new THREE.Color())

/** 外岸上一个远离湾、远离礁斑的参考点：主岛西岸外。 */
const WEST = { x: -40, z: -20 }

describe('崖岛要塞的海（0.9.0 R2）', () => {
  it('水深：崖脚下就在水下，浅台缓降，过台缘陡降到深海', () => {
    expect(cliffSeaDepth(0)).toBeGreaterThan(0.8)
    expect(cliffSeaDepth(10)).toBeLessThan(3.5)
    expect(cliffSeaDepth(44)).toBeGreaterThan(9)
    let previous = -Infinity
    for (let d = 0; d <= 50; d += 0.5) {
      expect(cliffSeaDepth(d)).toBeGreaterThanOrEqual(previous)
      previous = cliffSeaDepth(d)
    }
  })

  it('三层水色：近岸青绿浅台比外海亮，外海是偏蓝的深色', () => {
    const shelf = colourAt(5, WEST.x, WEST.z)
    const open = colourAt(40, WEST.x, WEST.z)
    expect(brightness(shelf)).toBeGreaterThan(brightness(open) * 1.4)
    // 浅台是青绿：绿、蓝都明显高于红。
    expect(shelf.g).toBeGreaterThan(shelf.r * 1.8)
    expect(shelf.b).toBeGreaterThan(shelf.r * 1.8)
    // 外海是钴蓝：蓝是最强的通道。
    expect(open.b).toBeGreaterThan(open.g)
    expect(open.b).toBeGreaterThan(open.r * 2.5)
  })

  it('湾里是玉绿：同样的水深，比外岸更亮、更绿', () => {
    const [bx, bz] = CLIFF_LAYOUT.bay.boatWaterCenter as number[]
    expect(bayWeight(bx!, bz!)).toBeGreaterThan(0.9)
    expect(bayWeight(WEST.x, WEST.z)).toBe(0)
    const bay = colourAt(6, bx!, bz!)
    const outside = colourAt(6, WEST.x, WEST.z)
    expect(brightness(bay)).toBeGreaterThan(brightness(outside))
    expect(bay.g).toBeGreaterThan(outside.g)
  })

  it('深海面与海床在陆架尽头同色，交界处不出色阶', () => {
    const end = colourAt(60, WEST.x, WEST.z)
    expect(end.r).toBeCloseTo(CLIFF_ABYSS_COLOUR.r, 2)
    expect(end.g).toBeCloseTo(CLIFF_ABYSS_COLOUR.g, 2)
    expect(end.b).toBeCloseTo(CLIFF_ABYSS_COLOUR.b, 2)
  })

  it('离岛之间的海峡是一条浅水道，不是深海', () => {
    const sea = createCliffSea()
    // 通过海床网格取海峡中线处的深度：找离 (-2, -69.5) 最近的海床顶点。
    const bed = sea.root.getObjectByName('海床') as THREE.Mesh
    const position = bed.geometry.getAttribute('position')
    let best = Infinity,
      y = 0
    for (let i = 0; i < position.count; i++) {
      const d = Math.hypot(position.getX(i) + 2, position.getZ(i) + 69.5)
      if (d < best) {
        best = d
        y = position.getY(i)
      }
    }
    expect(best).toBeLessThan(3)
    expect(-y).toBeLessThan(4)
    sea.dispose()
  })

  it('世界里：海是 cliff-water，海床围住三块岛，贴着崖脚有一条冲刷带（不要外圈破浪）', async () => {
    const world = createCliffFortressWorld(theme.world)
    const water = world.root.children.find((o) => o.userData.sceneElementId === 'cliff-water')!
    expect(water.getObjectByName('岸线行进浪')).toBeDefined()
    expect(water.getObjectByName('外圈破浪')).toBeUndefined()
    const bed = water.getObjectByName('海床') as THREE.Mesh
    bed.geometry.computeBoundingBox()
    const box = bed.geometry.boundingBox!
    expect(box.min.z).toBeLessThan(-116)
    expect(box.max.z).toBeGreaterThan(97)
    expect(box.max.x).toBeGreaterThan(64)
    world.update(12)
    world.dispose()
  })
})
