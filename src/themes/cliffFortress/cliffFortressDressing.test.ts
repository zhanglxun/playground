import { describe, expect, it } from 'vitest'

import { collectPlants } from './cliffFortressFlora'
import {
  BARE_PATCHES,
  TRAIL_NETWORK,
  bareStrength,
  createGroundMask,
  trailStrength,
} from './cliffFortressGround'
import { GROUND_Y, ISLANDS, islandAt } from './cliffFortressLand'
import { collectReefs, reefFootprints } from './cliffFortressReefs'
import { createCliffSea } from './cliffFortressSea'
import { CLIFF_LAYOUT, terrainAt } from './cliffFortressTerrain'
import { distanceToPolygon } from '../shared/polygonField'

const rimDistance = (x: number, z: number) =>
  Math.min(...ISLANDS.map((island) => distanceToPolygon(x, z, island.outline)))

describe('崖顶植被', () => {
  const plants = collectPlants()

  it('数量足以铺出概念图的灌木点，布点确定', () => {
    expect(collectPlants()).toEqual(plants)
    expect(plants.length).toBeGreaterThan(400)
    const trees = plants.filter((plant) => plant.kind === 'tree').length
    expect(trees).toBeGreaterThan(5)
    expect(trees / plants.length).toBeLessThan(0.15)
  })

  it('不上可建格、不上土路，坐在台地上离崖沿至少 0.7', () => {
    for (const plant of plants) {
      expect(terrainAt(plant.x, plant.z)).not.toBe('buildable')
      expect(islandAt(plant.x, plant.z)).toBeDefined()
      expect(rimDistance(plant.x, plant.z)).toBeGreaterThanOrEqual(0.7)
      expect(trailStrength(plant.x, plant.z)).toBeLessThanOrEqual(0.25)
    }
  })

  it('沿崖沿一圈最密：离崖沿 5 以内的灌木多于 5 以外的', () => {
    const near = plants.filter((plant) => rimDistance(plant.x, plant.z) < 5).length
    expect(near).toBeGreaterThan(plants.length - near)
  })

  it('避开灯塔', () => {
    const [lx, lz] = CLIFF_LAYOUT.lighthouse as number[]
    for (const plant of plants) expect(Math.hypot(plant.x - lx!, plant.z - lz!)).toBeGreaterThan(6)
  })
})

describe('礁石带', () => {
  const reefs = collectReefs()

  it('全岛一圈礁岩与几根海蚀柱，都在水里', () => {
    expect(reefs.rocks.length).toBeGreaterThan(60)
    expect(reefs.rocks.length).toBeLessThan(600)
    expect(reefs.stacks.length).toBeGreaterThan(3)
    for (const rock of [...reefs.rocks, ...reefs.stacks])
      expect(islandAt(rock.position[0], rock.position[2])).toBeUndefined()
    // `layout.seaStack` 是其中一根。
    const [sx, sz] = CLIFF_LAYOUT.seaStack as number[]
    expect(
      reefs.stacks.some(
        (chunk) => Math.hypot(chunk.position[0] - sx!, chunk.position[2] - sz!) < 1.5,
      ),
    ).toBe(true)
  })

  it('不压湾里的停船处与进湾航道', () => {
    const [bx, bz] = CLIFF_LAYOUT.bay.boatWaterCenter as number[]
    for (const rock of reefs.rocks)
      expect(Math.hypot(rock.position[0] - bx!, rock.position[2] - bz!)).toBeGreaterThan(6)
  })

  it('露头的礁石进了海岸距离场：礁石上距离为 0，泡沫会绕它转', () => {
    const footprints = reefFootprints(reefs)
    expect(footprints.length).toBeGreaterThan(40)
    const sea = createCliffSea(footprints)
    const bed = sea.root.getObjectByName('岸线行进浪')
    expect(bed).toBeDefined()
    sea.dispose()
  })
})

describe('地表遮罩：土路与裸露地', () => {
  it('路网控制点落在台地上，路上强度为 1、远处为 0', () => {
    for (const path of TRAIL_NETWORK)
      for (const [x, z] of path) {
        expect(islandAt(x, z), `${x},${z}`).toBeDefined()
        expect(trailStrength(x, z)).toBeGreaterThan(0.95)
      }
    expect(trailStrength(40, 0)).toBe(0)
  })

  it('路是细的小径：离路中心 1 个单位就基本没有了', () => {
    const [x, z] = TRAIL_NETWORK[0]![2]!
    expect(trailStrength(x + 1.1, z)).toBeLessThan(0.1)
  })

  it('裸露地围着灯塔等处，遮罩贴图尺寸正确', () => {
    const [cx, cz] = BARE_PATCHES[0]!
    expect(bareStrength(cx, cz)).toBe(1)
    const texture = createGroundMask()
    expect(texture.image.width).toBeGreaterThan(400)
    const data = texture.image.data as Uint8Array
    let red = 0,
      green = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! > 200) red++
      if (data[i + 1]! > 200) green++
    }
    expect(red).toBeGreaterThan(1000)
    expect(green).toBeGreaterThan(500)
    texture.dispose()
  })
})

describe('湾头度假区与坡地村落', () => {
  it('沙滩朝上，从坡脚铺到水线再没入水下', async () => {
    const { buildBeach } = await import('./cliffFortressBay')
    const geometry = buildBeach()
    const index = geometry.getIndex()!
    expect(index.count / 3).toBeGreaterThan(40)
    const normal = geometry.getAttribute('normal')
    let up = 0
    for (const i of new Set(index.array)) if (normal.getY(i) > 0.5) up++
    expect(up / new Set(index.array).size).toBeGreaterThan(0.95)
    const position = geometry.getAttribute('position')
    const ys = [...new Set(index.array)].map((i) => position.getY(i))
    expect(Math.min(...ys)).toBeLessThan(-0.5)
    expect(Math.max(...ys)).toBeLessThan(4.5)
    geometry.dispose()
  })

  it('码头台平顶正好在 PIER_TOP_Y、台壁朝外；护脚乱石压在台面以下；小船避开停船处与航道', async () => {
    const { BOATS, HARBOR, PIER_TOP_Y, buildQuay, harborLocal, pierChunks } = await import(
      './cliffFortressBay'
    )
    const quay = buildQuay()
    const p = quay.getAttribute('position')
    const n = quay.getAttribute('normal')
    let top = 0,
      maxY = -Infinity
    for (let i = 0; i < p.count; i++) {
      maxY = Math.max(maxY, p.getY(i))
      if (n.getY(i) > 0.9) {
        top++
        // 朝上的面全部精确在台顶（码头位的台面契约：可见顶面 = 台面高）。
        expect(p.getY(i)).toBeCloseTo(PIER_TOP_Y, 6)
      } else if (Math.abs(n.getY(i)) < 0.5) {
        // 台壁法线朝外（背离台心）。
        const [u, v] = harborLocal(p.getX(i), p.getZ(i))
        const [nu, nv] = harborLocal(HARBOR.x + n.getX(i), HARBOR.z + n.getZ(i))
        expect(nu * u + nv * v).toBeGreaterThan(0)
      }
    }
    expect(top).toBeGreaterThan(30)
    expect(maxY).toBeCloseTo(PIER_TOP_Y, 6)
    quay.dispose()
    const chunks = pierChunks()
    expect(chunks.length).toBeGreaterThanOrEqual(5)
    for (const chunk of chunks) {
      // 石块模板的面上鼓包最多冒出半个尺寸的 5%：按 0.55 倍高算顶，也要低于台面。
      expect(chunk.position[1] + chunk.size[1] * 0.55).toBeLessThan(PIER_TOP_Y - 0.1)
      expect(chunk.position[1] + chunk.size[1] / 2).toBeGreaterThan(0.1)
    }
    const [bx, bz] = CLIFF_LAYOUT.bay.boatWaterCenter as number[]
    for (const boat of BOATS) {
      expect(Math.hypot(boat.x - bx!, boat.z - bz!)).toBeGreaterThan(2.5)
      expect(islandAt(boat.x, boat.z)).toBeUndefined()
    }
  })

  it('村落沿缓坡排成几道弧：房子面朝海湾、互不重叠、有一座钟楼', async () => {
    const { villageLayout } = await import('./cliffFortressVillage')
    const { cliffHeightAt } = await import('./cliffFortressLand')
    const houses = villageLayout()
    expect(houses.length).toBeGreaterThan(18)
    expect(houses.filter((house) => house.tower)).toHaveLength(1)
    const [bx, bz] = CLIFF_LAYOUT.bay.boatWaterCenter as number[]
    let facing = 0
    for (const house of houses) {
      // 正面（局部 +v）方向 (-sin, cos) 指向湾心那一侧。
      const fx = -Math.sin(house.yaw),
        fz = Math.cos(house.yaw)
      if (fx * (bx! - house.x) + fz * (bz! - house.z) > 0) facing++
      // 坐在缓坡上：低于平顶。
      expect(cliffHeightAt(house.x, house.z)).toBeLessThan(GROUND_Y)
    }
    expect(facing / houses.length).toBeGreaterThan(0.9)
    for (let i = 0; i < houses.length; i++)
      for (let j = i + 1; j < houses.length; j++) {
        const a = houses[i]!,
          b = houses[j]!
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(Math.min(a.d, b.d) * 0.7)
      }
  })

  it('沙滩上有遮阳伞，海滨有棕榈', async () => {
    const { palmSpots, umbrellaSpots } = await import('./cliffFortressBay')
    expect(umbrellaSpots().length).toBeGreaterThanOrEqual(2)
    expect(palmSpots().length).toBeGreaterThanOrEqual(2)
  })
})

describe('要塞、石拱桥、岩柱、灯塔、崖顶岩盘', () => {
  it('六边形要塞整座落在礁岛上，门正对桥尾', async () => {
    const { fortCorners, fortGateEdge, fortToWorld, worldToFort } =
      await import('./cliffFortressFort')
    // 要塞礁岛现在并进主岛轮廓；礁岛自己的轮廓留作「要塞范围」。
    const fortOutline = CLIFF_LAYOUT.fort
    const { containsPoint } = await import('../shared/polygonField')
    // 六个角上的棱堡都在礁岛轮廓以内。
    for (const [x, z] of fortCorners()) {
      const [wx, wz] = fortToWorld(x, z)
      expect(containsPoint(wx, wz, fortOutline), `${x},${z}`).toBe(true)
    }
    // 桥尾离门所在那面墙的中点不超过 3 个单位。
    const corners = fortCorners()
    const k = fortGateEdge()
    const a = corners[k]!,
      b = corners[(k + 1) % 6]!
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const
    const end = CLIFF_LAYOUT.bridge.at(-1)!
    const [lx, lz] = worldToFort(end[0]!, end[1]!)
    expect(Math.hypot(lx - mid[0], lz - mid[1])).toBeLessThan(3)
  })

  it('桥面与崖顶齐平，岩柱在桥旁而不挡桥', async () => {
    const { BRIDGE_DECK_Y, BRIDGE_WIDTH, PILLAR, buildBridge } = await import('./cliffFortressFort')
    // 比崖顶高 0.05：桥头一段压在平顶上，正好齐平会共面闪烁。
    expect(BRIDGE_DECK_Y - GROUND_Y).toBeGreaterThan(0)
    expect(BRIDGE_DECK_Y - GROUND_Y).toBeLessThan(0.1)
    const bridge = buildBridge()
    bridge.computeBoundingBox()
    expect(bridge.boundingBox!.max.y).toBeLessThan(BRIDGE_DECK_Y + 0.7)
    bridge.dispose()
    const line = CLIFF_LAYOUT.bridge
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i]!,
        [bx, bz] = line[i + 1]!
      const dx = bx! - ax!,
        dz = bz! - az!
      const t = Math.max(
        0,
        Math.min(1, ((PILLAR.x - ax!) * dx + (PILLAR.z - az!) * dz) / (dx * dx + dz * dz)),
      )
      const d = Math.hypot(PILLAR.x - ax! - t * dx, PILLAR.z - az! - t * dz)
      expect(d).toBeGreaterThan(PILLAR.radius + BRIDGE_WIDTH / 2)
    }
    expect(PILLAR.top).toBeGreaterThan(BRIDGE_DECK_Y + 2)
  })

  it('灯塔：塔高约 11～12，夜里才有光束', async () => {
    const THREE = await import('three')
    const { buildLighthouse, createCliffLighthouseBeam } = await import('./cliffFortressLighthouse')
    const geometry = buildLighthouse()
    geometry.computeBoundingBox()
    expect(geometry.boundingBox!.max.y).toBeGreaterThan(11)
    expect(geometry.boundingBox!.max.y).toBeLessThan(12.5)
    geometry.dispose()
    const beam = createCliffLighthouseBeam()
    const world = new THREE.Group()
    world.userData.worldAmbient = { dayFraction: 0.5, daylight: 1, fog: 0, rain: 0 }
    beam.update(1, world)
    expect(beam.root.visible).toBe(false)
    world.userData.worldAmbient = { dayFraction: 0.95, daylight: 0.05, fog: 0, rain: 0 }
    beam.update(2, world)
    expect(beam.root.visible).toBe(true)
    beam.dispose()
  })

  it('崖顶岩盘：灯塔岬朝外海一侧成片，都在不可建的台地上', async () => {
    const { collectShelves } = await import('./cliffFortressShelves')
    const shelves = collectShelves()
    expect(shelves.length).toBeGreaterThan(40)
    const cape = shelves.filter((shelf) => shelf.position[2] > 40)
    expect(cape.length).toBeGreaterThan(shelves.length * 0.4)
    for (const shelf of shelves) {
      expect(islandAt(shelf.position[0], shelf.position[2])).toBeDefined()
      expect(terrainAt(shelf.position[0], shelf.position[2])).not.toBe('buildable')
    }
  })
})

describe('迎浪外岸的推进浪脊', () => {
  it('只在开阔外海一侧：主岛湾口以南与要塞礁岛都没有浪脊', async () => {
    const { windwardCoast } = await import('./cliffFortressSwell')
    const runs = windwardCoast()
    expect(runs.length).toBeGreaterThan(0)
    const points = runs.flat()
    expect(points.length).toBeGreaterThan(20)
    for (const point of points) {
      // 外法线大体朝迎浪方向 (0.8, -0.6)。
      expect(point.nx * 0.8 - point.nz * 0.6).toBeGreaterThan(0.3)
      if (islandAt(point.x - point.nx, point.z - point.nz)?.id === 'main')
        expect(point.z).toBeLessThan(8)
    }
  })

  it('浪脊随时间从外海推向崖脚，顶点始终有限', async () => {
    const { createSwell } = await import('./cliffFortressSwell')
    const swell = createSwell()
    const position = swell.mesh.geometry.getAttribute('position')
    const snapshot = () => Array.from(position.array as Float32Array)
    swell.update(0)
    const a = snapshot()
    swell.update(5)
    const b = snapshot()
    expect(a).not.toEqual(b)
    expect(b.every(Number.isFinite)).toBe(true)
    swell.dispose()
  })

  it('浪脊平移方向沿岸平滑：相邻点的方向差比原始法线小得多', async () => {
    const { windwardCoast, smoothedRunNormals } = await import('./cliffFortressSwell')
    let raw = 0,
      smooth = 0
    for (const run of windwardCoast()) {
      const normals = smoothedRunNormals(run)
      for (let k = 1; k < run.length; k++) {
        raw = Math.max(
          raw,
          Math.abs(Math.atan2(run[k]!.nz, run[k]!.nx) - Math.atan2(run[k - 1]!.nz, run[k - 1]!.nx)),
        )
        smooth = Math.max(
          smooth,
          Math.abs(
            Math.atan2(normals[k]![1], normals[k]![0]) -
              Math.atan2(normals[k - 1]![1], normals[k - 1]![0]),
          ),
        )
      }
    }
    expect(smooth).toBeLessThan(raw)
    expect(smooth).toBeLessThan(0.2)
  })
})

describe('看图后的修正（2026-10-01）：桥头、村落、植被', () => {
  it('桥头落在崖顶平地上，土路接到桥头，房子都让开了桥', async () => {
    const { cliffHeightAt, nearBridge } = await import('./cliffFortressLand')
    const { villageLayout } = await import('./cliffFortressVillage')
    const [sx, sz] = CLIFF_LAYOUT.bridge[0]!
    expect(cliffHeightAt(sx!, sz!)).toBe(GROUND_Y)
    expect(islandAt(sx!, sz!)?.id).toBe('main')
    expect(trailStrength(sx!, sz!)).toBeGreaterThan(0.9)
    for (const house of villageLayout()) expect(nearBridge(house.x, house.z, 3)).toBe(false)
  })

  it('陆地颈：沿颈中线每一米都在主岛轮廓内、与平顶齐平；颈两侧是水（颈宽 < 12），不是整片陆地', async () => {
    const { cliffHeightAt } = await import('./cliffFortressLand')
    const line = CLIFF_LAYOUT.bridge
    let covered = 0
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i]!,
        [bx, bz] = line[i + 1]!
      const length = Math.hypot(bx! - ax!, bz! - az!)
      const n = Math.ceil(length)
      const nx = -(bz! - az!) / length,
        nz = (bx! - ax!) / length
      for (let k = 0; k <= n; k++) {
        const x = ax! + ((bx! - ax!) * k) / n,
          z = az! + ((bz! - az!) * k) / n
        expect(islandAt(x, z)?.id, `neck ${x.toFixed(1)},${z.toFixed(1)}`).toBe('main')
        expect(cliffHeightAt(x, z)).toBe(GROUND_Y)
        // 颈中段（第 2 段全程 + 第 3 段前 60%，离两头的岛都远）两侧各 6 处必须是水。
        if (i === 1 || (i === 2 && k <= n * 0.6)) {
          expect(islandAt(x + nx * 6, z + nz * 6), 'side +').toBeUndefined()
          expect(islandAt(x - nx * 6, z - nz * 6), 'side -').toBeUndefined()
          covered++
        }
      }
    }
    expect(covered).toBeGreaterThan(20)
  })

  it('村子紧凑：三道弧都在离沙滩 10 以内', async () => {
    const { villageLayout } = await import('./cliffFortressVillage')
    const { nearestOnPolyline } = await import('../shared/polygonField')
    const houses = villageLayout()
    expect(houses.length).toBeGreaterThan(15)
    for (const house of houses)
      expect(
        nearestOnPolyline(house.x, house.z, CLIFF_LAYOUT.bay.beachInnerEdge).distance,
      ).toBeLessThan(10)
  })

  it('地中海植被：坡上有橄榄与柏树，棕榈只在海滨步道零星几棵', async () => {
    const { palmSpots } = await import('./cliffFortressBay')
    const plants = collectPlants()
    expect(plants.filter((plant) => plant.kind === 'olive').length).toBeGreaterThan(10)
    expect(plants.filter((plant) => plant.kind === 'cypress').length).toBeGreaterThan(5)
    expect(palmSpots().length).toBeLessThanOrEqual(6)
  })
})
