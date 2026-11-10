import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { containsPoint, distanceToPolygon, outwardNormals } from '../shared/polygonField'
import { CLIFF_FORTRESS_THEME as theme } from './cliffFortressTheme'
import {
  BAY_SLOPE_RUN,
  SLOPE_ROWS,
  BEACH_TOP_Y,
  CLIFF_FOOT_Y,
  GROUND_Y,
  baySlopeHeight,
  bayHeadWeight,
  ISLANDS,
  buildIsland,
  cliffFaceColour,
  cliffHeightAt,
  islandAt,
  NECK_ARCHES,
  archCeiling,
  buildNeckArches,
} from './cliffFortressLand'
import { CLIFF_GRID, CLIFF_LAYOUT, terrainAt } from './cliffFortressTerrain'
import { createCliffFortressWorld } from './createCliffFortressWorld'

const brightness = (colour: THREE.Color) => (colour.r + colour.g + colour.b) / 3

describe('崖岛要塞陆地（0.9.0 R1 地形骨架）', () => {
  it('地面高度契约：两块岛（主岛含陆地颈与要塞礁岛、外岬）的平顶每个顶点都正好在 groundSurfaceY', () => {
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
      // 三角化偶尔会留下一个零面积的退化三角形（共线点），它的顶点法线为 0、不出像素，不算数。
      for (const i of used)
        if (Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > 0.5)
          expect(normal.getY(i)).toBeGreaterThan(0.99)
      top.dispose()
      cliff.dispose()
    }
  })

  it('外岬（机场）经陆地颈与主岛相连：颈上全是陆地，颈两侧的海峡仍是水', () => {
    // 颈（宽 8，中线 x = -3）：整条是平顶，士兵能一路走到机场。
    for (let z = -78; z <= -58; z += 2) {
      expect(islandAt(-3, z), `neck z=${z}`).toBeDefined()
      expect(cliffHeightAt(-3, z)).toBeCloseTo(GROUND_Y, 6)
    }
    // 颈两侧的海峡：宽度 10 以上、全是水。
    for (const x of [-14, -12, 7, 9]) {
      expect(islandAt(x, -69.5), `strait at x=${x}`).toBeUndefined()
      expect(terrainAt(x, -69.5)).toBe('water')
    }
    // 机场整块不可建。
    expect(terrainAt(CLIFF_LAYOUT.runway[0]!, CLIFF_LAYOUT.runway[1]!)).toBe('background')
  })

  it('两条陆地颈都有大拱洞：顶上是路、底下海水穿过（要塞颈有一小片沙滩，机场颈没有）', () => {
    // 拱洞净跨：要塞颈 ≥ 18、机场颈 ≥ 11（盖住整条海峡），拱顶离水面 ≥ 9。
    expect(NECK_ARCHES[0]!.half * 2).toBeGreaterThanOrEqual(18)
    expect(NECK_ARCHES[1]!.half * 2).toBeGreaterThanOrEqual(11)
    for (const arch of NECK_ARCHES) expect(arch.crown).toBeGreaterThanOrEqual(9)
    // 机场颈：海峡（z −75…−64）正中拱洞很高，路面（平顶）照样连通。
    expect(archCeiling(-3, -69.5)).toBeGreaterThan(9)
    expect(archCeiling(-3, -60)).toBe(-Infinity)
    for (let z = -78; z <= -58; z += 2) expect(cliffHeightAt(-3, z)).toBeCloseTo(GROUND_Y, 6)
    // 要塞颈中点同理。
    expect(archCeiling(30.75, 2)).toBeGreaterThan(9)
    const arches = buildNeckArches()
    expect(arches).toHaveLength(2)
    expect(arches[0]!.beach).not.toBeNull()
    expect(arches[1]!.beach).toBeNull()
    for (const arch of arches) {
      arch.vault.dispose()
      arch.beach?.dispose()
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

  it('平顶、缓坡、崖面之间没有缝：平顶边界点要么是崖沿、要么是缓坡顶', () => {
    const island = ISLANDS[0]!
    const { top, slope, cliff } = buildIsland(island)
    const key = (x: number, z: number) => `${x.toFixed(4)},${z.toFixed(4)}`
    const at = (geometry: THREE.BufferGeometry, y?: number) => {
      const set = new Set<string>()
      const position = geometry.getAttribute('position')
      for (let i = 0; i < position.count; i++)
        if (y === undefined || Math.abs(position.getY(i) - y) < 1e-6)
          set.add(key(position.getX(i), position.getZ(i)))
      return set
    }
    const rimAt8 = at(cliff, GROUND_Y)
    const slopeTop = at(slope, GROUND_Y)
    const topPosition = top.getAttribute('position')
    for (let i = 0; i < topPosition.count; i++) {
      const k = key(topPosition.getX(i), topPosition.getZ(i))
      expect(rimAt8.has(k) || slopeTop.has(k), k).toBe(true)
    }
    // 缓坡的坡脚那一排就是湾头的崖沿。
    const cliffAll = at(cliff)
    const slopePosition = slope.getAttribute('position')
    let rimMatches = 0
    for (let i = 0; i < slopePosition.count; i += SLOPE_ROWS + 1)
      if (cliffAll.has(key(slopePosition.getX(i), slopePosition.getZ(i)))) rimMatches += 1
    expect(rimMatches).toBe(slopePosition.count / (SLOPE_ROWS + 1))
    for (const geometry of [top, slope, cliff]) geometry.dispose()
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

  it('世界里：代码地形同步就位，灯塔与要塞都落在岛上', async () => {
    const world = createCliffFortressWorld(theme.world)
    const terrain = world.root.children.find((o) => o.userData.sceneElementId === 'cliff-terrain')!
    // 同步：`ready` 之前地形已经在。
    const parts = terrain.children.map((o) => o.name)
    expect(parts).toContain('cliff-terrain/top')
    expect(parts).toContain('cliff-terrain/cliff')
    expect(parts.some((name) => name.startsWith('崖壁石块/'))).toBe(true)
    expect(parts.some((name) => name.startsWith('礁岩/'))).toBe(true)
    await world.ready
    const names = new Set<string>()
    world.root.traverse((o) => {
      if (o instanceof THREE.Mesh) names.add(o.name)
    })
    expect([...names].some((name) => name.startsWith('cliff-paths/'))).toBe(false)
    expect(
      [...names].some((name) => name.startsWith('cliff-terrain/') && name.includes('stone')),
    ).toBe(false)
    for (const id of ['cliff-lighthouse', 'cliff-fort']) {
      const placement = theme.world.landmarks.find((p) => p.id === id)!
      expect(cliffHeightAt(placement.position[0], placement.position[2]), id).toBe(GROUND_Y)
      const group = world.root.children.find((o) => o.userData.sceneElementId === id)!
      expect(group.children.length, `${id} placeholder`).toBeGreaterThan(0)
    }
    world.dispose()
  })

  it('村落坐在湾头缓坡上：从坡顶一路落到接近沙滩，没有一栋掉进水里', async () => {
    const { buildVillage } = await import('./cliffFortressVillage')
    const sampled: number[] = []
    const parts = buildVillage((x, z) => {
      const height = cliffHeightAt(x, z)
      sampled.push(height)
      return height
    })
    expect(sampled.length).toBeGreaterThan(15)
    for (const height of sampled) {
      expect(height).toBeGreaterThanOrEqual(BEACH_TOP_Y)
      expect(height).toBeLessThanOrEqual(GROUND_Y)
    }
    // 概念图的"一级级往下落"：最低一栋与最高一栋差出好几级（村子收紧后约 3）。
    expect(Math.max(...sampled) - Math.min(...sampled)).toBeGreaterThan(2.5)
    Object.values(parts).forEach((geometry) => geometry.dispose())
  })

  it('机场在外岛上：跑道与机坪的整块占地离崖沿 ≥ 1，主岛上不再有跑道保留带', () => {
    const [rx, rz] = CLIFF_LAYOUT.runway as unknown as readonly [number, number]
    for (const dx of [-4.5, 0, 4.5])
      for (const dz of [-14, -7, 0, 7, 14, 16]) {
        expect(containsPoint(rx + dx, rz + dz, CLIFF_LAYOUT.outer), `${dx},${dz}`).toBe(true)
        expect(
          distanceToPolygon(rx + dx, rz + dz, CLIFF_LAYOUT.outer),
          `${dx},${dz}`,
        ).toBeGreaterThan(1)
      }
    // 原来跑道所在的那条带（x = -13.5，z −53…−9）：不再整条被保留，大部分是可建造地面。
    let buildable = 0,
      total = 0
    for (let z = -53; z <= -9; z += 2) {
      total++
      if (terrainAt(-13.5, z) === 'buildable') buildable++
    }
    expect(buildable / total).toBeGreaterThan(0.5)
  })

  it('轮廓数据：切海峡后仍是简单多边形，灯塔、村落锚点在主岛上，跑道在外岛上', () => {
    for (const [x, z] of [CLIFF_LAYOUT.lighthouse, [7, -15]] as const)
      expect(containsPoint(x!, z!, CLIFF_LAYOUT.main)).toBe(true)
    expect(
      containsPoint(CLIFF_LAYOUT.runway[0]!, CLIFF_LAYOUT.runway[1]!, CLIFF_LAYOUT.outer),
    ).toBe(true)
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

  describe('湾头缓坡（R2b）', () => {
    it('湾头崖沿降到接近水面，两端回到地面高度', () => {
      expect(bayHeadWeight(0)).toBe(0)
      expect(bayHeadWeight(1)).toBe(0)
      expect(bayHeadWeight(0.65)).toBe(1)
      const [hx, hz] = CLIFF_LAYOUT.bay.beachInnerEdge[25]!
      expect(cliffHeightAt(hx! + 0.01, hz! - 0.3)).toBeLessThan(BEACH_TOP_Y + 0.3)
      const [ex, ez] = CLIFF_LAYOUT.bay.beachInnerEdge[0]!
      expect(baySlopeHeight(ex!, ez!)).toBeUndefined()
    })

    it('从沙滩往内陆单调升高，走完一段缓坡就是平顶', () => {
      // 湾头中段沿内陆方向（-z）走。
      let previous = -Infinity
      for (let z = 8; z >= 8 - BAY_SLOPE_RUN - 2; z -= 0.5) {
        const height = cliffHeightAt(4.6, z)
        expect(height).toBeGreaterThanOrEqual(previous - 1e-9)
        previous = height
      }
      expect(cliffHeightAt(4.6, 8 - BAY_SLOPE_RUN - 1)).toBe(GROUND_Y)
    })

    it('地面契约：每一个可建格的中心和四角都精确落在 groundSurfaceY', () => {
      let buildable = 0
      for (let y = 0; y < CLIFF_GRID.height; y++)
        for (let x = 0; x < CLIFF_GRID.width; x++) {
          const cx = CLIFF_GRID.originWorldX + (x + 0.5) * CLIFF_GRID.cellSize
          const cz = CLIFF_GRID.originWorldZ + (y + 0.5) * CLIFF_GRID.cellSize
          if (terrainAt(cx, cz) !== 'buildable') continue
          buildable += 1
          for (const [dx, dz] of [
            [0, 0],
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ] as const)
            expect(cliffHeightAt(cx + dx, cz + dz), `cell ${x},${y}`).toBe(GROUND_Y)
        }
      expect(buildable).toBeGreaterThan(230)
    })

    it('湾头逐点射线：地形处处有面，网格与地形函数对得上、不会让房子悬空', () => {
      const world = createCliffFortressWorld(theme.world)
      const terrain = world.root.children.find(
        (o) => o.userData.sceneElementId === 'cliff-terrain',
      )!
      world.root.updateMatrixWorld(true)
      const raycaster = new THREE.Raycaster()
      let checked = 0
      for (let x = -12; x <= 18; x += 1.5)
        for (let z = -12; z <= 12; z += 1.5) {
          if (!islandAt(x, z)) continue
          raycaster.set(new THREE.Vector3(x, 40, z), new THREE.Vector3(0, -1, 0))
          // 只对平顶 + 缓坡那一批：崖壁石块与沙滩两端的礁石本来就会高出地形函数。
          const hit = raycaster.intersectObject(
            terrain.getObjectByName('cliff-terrain/top')!,
            false,
          )[0]
          expect(hit, `hole at ${x},${z}`).toBeDefined()
          // 缓坡网格沿轮廓法线扫、函数按到沙滩内缘的最近距离算，两端渐隐段会差一点；
          // 只允许网格**略高**（房子微微埋进坡里），不允许网格更低（房子悬空）。
          const gap = hit!.point.y - cliffHeightAt(x, z)
          // 崖高 12 之后坡更陡，西端渐隐段网格最多比函数低约 0.2：房子的石基座往下扎 2.4，
          // 只会多露出 0.2 的基座，不会悬空。
          expect(gap, `${x},${z}`).toBeGreaterThan(-0.3)
          expect(gap, `${x},${z}`).toBeLessThan(0.8)
          checked += 1
        }
      expect(checked).toBeGreaterThan(150)
      world.dispose()
    })
  })
})
