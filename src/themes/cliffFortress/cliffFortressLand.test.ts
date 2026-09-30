import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { containsPoint, distanceToPolygon, outwardNormals } from '../shared/polygonField'
import { CLIFF_FORTRESS_THEME as theme } from './cliffFortressTheme'
import {
  CLIFF_FOOT_Y,
  GROUND_Y,
  ISLANDS,
  buildIsland,
  cliffFaceColour,
  cliffHeightAt,
  islandAt,
} from './cliffFortressLand'
import { CLIFF_LAYOUT, terrainAt } from './cliffFortressTerrain'
import { createCliffFortressWorld } from './createCliffFortressWorld'

const brightness = (colour: THREE.Color) => (colour.r + colour.g + colour.b) / 3

describe('崖岛要塞陆地（0.9.0 R1 地形骨架）', () => {
  it('地面高度契约：三块岛的平顶每个顶点都正好在 groundSurfaceY', () => {
    expect(GROUND_Y).toBe(theme.world.environment.groundSurfaceY)
    for (const island of ISLANDS) {
      const { top, cliff } = buildIsland(island)
      const position = top.getAttribute('position')
      for (let i = 0; i < position.count; i++) expect(position.getY(i)).toBe(GROUND_Y)
      // 平顶法线朝上：否则被背面剔除，只剩一圈崖面。三角化会丢掉重采样插进来的
      // 共线点，那些点不被任何面引用、法线为 0，所以只查被引用的顶点。
      const normal = top.getAttribute('normal')
      const used = new Set(top.getIndex()!.array)
      expect(used.size).toBeGreaterThan(20)
      for (const i of used) expect(normal.getY(i)).toBeGreaterThan(0.99)
      top.dispose()
      cliff.dispose()
    }
  })

  it('外伸岬岛是离岛：海峡宽 10 以上，海峡中线全是水', () => {
    const main = ISLANDS.find((island) => island.id === 'main')!.outline
    const outer = ISLANDS.find((island) => island.id === 'outer')!.outline
    let gap = Infinity
    for (const [x, z] of outer) gap = Math.min(gap, distanceToPolygon(x!, z!, main))
    expect(gap).toBeGreaterThan(10)
    for (let x = -14; x <= 10; x += 2) {
      expect(islandAt(x, -69.5), `strait at x=${x}`).toBeUndefined()
      expect(terrainAt(x, -69.5)).toBe('water')
    }
  })

  it('崖面从崖沿一直下到海床以下，且朝外', () => {
    for (const island of ISLANDS) {
      const { top, cliff } = buildIsland(island)
      cliff.computeBoundingBox()
      expect(cliff.boundingBox!.max.y).toBeCloseTo(GROUND_Y, 6)
      expect(cliff.boundingBox!.min.y).toBeLessThanOrEqual(CLIFF_FOOT_Y)
      // 抽查每个面：法线水平分量指向岛外（离轮廓更远的方向）。
      const position = cliff.getAttribute('position')
      const index = cliff.getIndex()!
      const a = new THREE.Vector3(),
        b = new THREE.Vector3(),
        c = new THREE.Vector3()
      let outward = 0,
        inward = 0
      for (let i = 0; i < index.count; i += 3 * 7) {
        a.fromBufferAttribute(position, index.getX(i))
        b.fromBufferAttribute(position, index.getX(i + 1))
        c.fromBufferAttribute(position, index.getX(i + 2))
        const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
        const centre = a.add(b).add(c).divideScalar(3)
        if (Math.hypot(normal.x, normal.z) < 0.3) continue
        const probe = centre.clone().addScaledVector(normal, 0.05)
        const nearer = distanceToPolygon(probe.x, probe.z, island.outline)
        const here = distanceToPolygon(centre.x, centre.z, island.outline)
        if (containsPoint(centre.x, centre.z, island.outline)) continue
        if (nearer >= here) outward += 1
        else inward += 1
      }
      expect(outward, island.id).toBeGreaterThan(inward * 9)
      top.dispose()
      cliff.dispose()
    }
  })

  it('崖面顶排正好落在轮廓上（平顶与崖面之间没有缝）', () => {
    const island = ISLANDS[0]!
    const { top, cliff } = buildIsland(island)
    const rim = new Set<string>()
    const key = (x: number, z: number) => `${x.toFixed(4)},${z.toFixed(4)}`
    const position = cliff.getAttribute('position')
    for (let i = 0; i < position.count; i++)
      if (position.getY(i) === GROUND_Y) rim.add(key(position.getX(i), position.getZ(i)))
    const topPosition = top.getAttribute('position')
    for (let i = 0; i < topPosition.count; i++)
      expect(rim.has(key(topPosition.getX(i), topPosition.getZ(i)))).toBe(true)
    top.dispose()
    cliff.dispose()
  })

  it('地形函数：岛上是地面高度，离岸越远越低，远海是崖脚高度', () => {
    expect(cliffHeightAt(7, -15)).toBe(GROUND_Y)
    expect(cliffHeightAt(0, -95)).toBe(GROUND_Y)
    expect(cliffHeightAt(53, 27)).toBe(GROUND_Y)
    expect(cliffHeightAt(100, 100)).toBe(CLIFF_FOOT_Y)
    // 主岛西岸外，沿 -x 走：单调不增。
    let previous = Infinity
    for (let x = -24; x >= -34; x -= 0.5) {
      const height = cliffHeightAt(x, -20)
      expect(height).toBeLessThanOrEqual(previous + 1e-9)
      previous = height
    }
  })

  it('崖面分层上色：顶缘浅、水线近黑', () => {
    const top = brightness(cliffFaceColour(7.8, 3, 3))
    const face = brightness(cliffFaceColour(4, 3, 3))
    const wet = brightness(cliffFaceColour(0, 3, 3))
    expect(top).toBeGreaterThan(face)
    expect(face).toBeGreaterThan(wet * 1.8)
  })

  it('世界里：代码地形同步就位，旧网格只剩灯塔/要塞/折桥三组占位，且都落在岛上', async () => {
    const world = createCliffFortressWorld(theme.world)
    const terrain = world.root.children.find((o) => o.userData.sceneElementId === 'cliff-terrain')!
    // 同步：`ready` 之前地形已经在。
    expect(terrain.children.length).toBe(2)
    await world.ready
    const names = new Set<string>()
    world.root.traverse((o) => {
      if (o instanceof THREE.Mesh) names.add(o.name)
    })
    expect([...names].some((name) => name.startsWith('cliff-paths/'))).toBe(false)
    expect([...names].some((name) => name.startsWith('cliff-terrain/') && name.includes('stone'))).toBe(false)
    for (const id of ['cliff-lighthouse', 'cliff-fort']) {
      const placement = theme.world.landmarks.find((p) => p.id === id)!
      expect(cliffHeightAt(placement.position[0], placement.position[2]), id).toBe(GROUND_Y)
      const group = world.root.children.find((o) => o.userData.sceneElementId === id)!
      expect(group.children.length, `${id} placeholder`).toBeGreaterThan(0)
    }
    world.dispose()
  })

  it('村落按地形函数落位：每栋取到的地面都是岛上的地面高度', async () => {
    const { buildVillage } = await import('./cliffFortressVillage')
    const sampled: number[] = []
    const parts = buildVillage((x, z) => {
      const height = cliffHeightAt(x, z)
      sampled.push(height)
      return height
    })
    expect(sampled.length).toBeGreaterThan(15)
    for (const height of sampled) expect(height).toBe(GROUND_Y)
    Object.values(parts).forEach((geometry) => geometry.dispose())
  })

  it('轮廓数据：切海峡后仍是简单多边形，灯塔、跑道、村落锚点都在主岛上', () => {
    for (const [x, z] of [CLIFF_LAYOUT.lighthouse, CLIFF_LAYOUT.runway, [7, -15]] as const)
      expect(containsPoint(x!, z!, CLIFF_LAYOUT.main)).toBe(true)
    for (const island of ISLANDS) {
      // 外法线在轮廓各点都真的指向外面——轮廓自交会让这条不成立。
      const normals = outwardNormals(island.outline)
      let outside = 0
      island.outline.forEach(([x, z], i) => {
        const [nx, nz] = normals[i]!
        if (!containsPoint(x! + nx * 0.3, z! + nz * 0.3, island.outline)) outside += 1
      })
      expect(outside / island.outline.length, island.id).toBeGreaterThan(0.97)
    }
  })
})
