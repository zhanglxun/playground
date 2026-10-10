import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import type { WorldAmbient } from '../shared/softMist'
import { validateThemePack } from '../validateThemePack'
import { alpenglowAt, createAlpenglowUniforms } from './goldenPeakAlpenglow'
import { HORN_APEX, createBannerCloud, hornLatticePoints } from './goldenPeakHorn'
import { FALL_X, createGraniteWall, graniteLedgeSpots, wallFaceZAt } from './goldenPeakWall'
import { createGoldenPeakLakeWorld } from './createGoldenPeakLakeWorld'
import { GOLDEN_PEAK_LAKE_THEME } from './goldenPeakLakeTheme'
import {
  GOLDEN_PEAK_GRID,
  GROUND_Y,
  HORN,
  LAKE,
  MASSIF,
  TOWN,
  cellCentre,
  goldenPeakBuildableStats,
  goldenPeakHeight,
  goldenPeakTerrainAt,
  hornRelief,
  massifCrest,
  massifFootZ,
} from './goldenPeakLakeTerrain'

describe('金峰镜湖 · 地形（G0 灰模）', () => {
  it('主题包通过校验', () => {
    expect(() => validateThemePack(GOLDEN_PEAK_LAKE_THEME)).not.toThrow()
  })

  it('巨墙：东段墙顶高出谷底 55 以上，墙面在 7 个单位进深里拔起 40 以上', () => {
    const x = -25
    const foot = massifFootZ(x)
    const crest = goldenPeakHeight(x, foot - MASSIF.faceDepth - 2) - GROUND_Y
    expect(crest).toBeGreaterThan(55)
    const rise =
      goldenPeakHeight(x, foot - MASSIF.faceDepth * 0.9) - goldenPeakHeight(x, foot + 0.5)
    expect(rise).toBeGreaterThan(40)
  })

  it('尖峰比墙顶高，是天际线上的一竖', () => {
    let tip = 0
    for (let dx = -6; dx <= 6; dx += 0.5) tip = Math.max(tip, goldenPeakHeight(HORN.x + dx, HORN.z))
    expect(tip - GROUND_Y).toBeGreaterThan(62)
    expect(tip).toBeGreaterThan(goldenPeakHeight(-25, massifFootZ(-25) - MASSIF.faceDepth - 2))
  })

  it('两峰之间是峡谷：谷底远低于两侧', () => {
    const z = -100
    const gorge = goldenPeakHeight(9, z)
    expect(gorge).toBeLessThan(GROUND_Y + 6)
    expect(goldenPeakHeight(-20, z)).toBeGreaterThan(gorge + 40)
    expect(goldenPeakHeight(70, z)).toBeGreaterThan(gorge + 20)
  })

  it('湖心是水，两峰、小镇不可建', () => {
    expect(goldenPeakTerrainAt(LAKE.x, LAKE.z)).toBe('water')
    expect(goldenPeakTerrainAt(-60, -100)).toBe('background')
    expect(goldenPeakTerrainAt(HORN.x, HORN.z)).toBe('background')
    expect(goldenPeakTerrainAt((TOWN.minX + TOWN.maxX) / 2, (TOWN.minZ + TOWN.maxZ) / 2)).toBe(
      'background',
    )
  })

  it('可建：陆地的三成以上（用户拍板 ≥ 30%），入口在可建草甸上', () => {
    const { ratio } = goldenPeakBuildableStats()
    expect(ratio).toBeGreaterThan(0.3)
    const { x, y } = GOLDEN_PEAK_LAKE_THEME.world.entrance
    expect(goldenPeakTerrainAt(...cellCentre(x, y))).toBe('buildable')
  })

  it('可建区几乎全部从入口连通（湖与河切出的碎块不超过 3%）', () => {
    const { width, height } = GOLDEN_PEAK_GRID
    const buildable = new Uint8Array(width * height)
    let total = 0
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (goldenPeakTerrainAt(...cellCentre(x, y)) === 'buildable') {
          buildable[y * width + x] = 1
          total++
        }
    const { x: ex, y: ey } = GOLDEN_PEAK_LAKE_THEME.world.entrance
    const seen = new Uint8Array(width * height)
    const queue = [ey * width + ex]
    seen[queue[0]!] = 1
    let reached = 0
    while (queue.length) {
      const i = queue.pop()!
      reached++
      const x = i % width,
        y = (i - x) / width
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const j = ny * width + nx
        if (buildable[j] && !seen[j]) {
          seen[j] = 1
          queue.push(j)
        }
      }
    }
    expect(reached / total).toBeGreaterThan(0.97)
  })

  it('世界能建、能释放；地标锚点就位', () => {
    const world = createGoldenPeakLakeWorld(GOLDEN_PEAK_LAKE_THEME.world)
    world.update(3)
    expect(world.root.getObjectByName('金峰镜湖 · 谷底、巨墙、尖峰与森林坡')).toBeDefined()
    expect(world.root.getObjectByName('湖面')).toBeDefined()
    const ids = new Set<string>()
    world.root.traverse((o) => {
      if (typeof o.userData.sceneElementId === 'string') ids.add(o.userData.sceneElementId)
    })
    expect(ids).toEqual(
      new Set(['golden-peak-terrain', 'golden-peak-water', 'golden-peak-wall', 'golden-peak-horn']),
    )
    world.dispose()
  })
})

describe('金峰镜湖 · S1 巨墙与日照金山', () => {
  const ambient = (hour: number, extra: Partial<WorldAmbient> = {}): WorldAmbient => ({
    dayFraction: hour / 24,
    daylight: Math.min(1, Math.max(0, Math.sin(((hour - 5) / 14) * Math.PI))),
    fog: 0,
    rain: 0,
    ...extra,
  })

  it('日照线只在傍晚出现：正午与夜里为 0，雾天收掉', () => {
    expect(alpenglowAt(ambient(12)).strength).toBe(0)
    expect(alpenglowAt(ambient(22)).strength).toBe(0)
    expect(alpenglowAt(ambient(17.625)).strength).toBeGreaterThan(0.8)
    expect(alpenglowAt(ambient(17.625, { fog: 1 })).strength).toBe(0)
  })

  it('"黄昏"日照线在墙半腰，"暮色"只剩尖峰顶', () => {
    const dusk = alpenglowAt(ambient(17.625)).line
    expect(dusk).toBeGreaterThan(GROUND_Y + 25)
    expect(dusk).toBeLessThan(GROUND_Y + 60)
    const gloaming = alpenglowAt(ambient(18.875))
    expect(gloaming.strength).toBeGreaterThan(0.2)
    let tip = 0
    for (let dx = -8; dx <= 8; dx += 0.5) tip = Math.max(tip, goldenPeakHeight(HORN.x + dx, HORN.z))
    expect(gloaming.line).toBeLessThan(tip)
    expect(gloaming.line).toBeGreaterThan(massifCrest(-20) + GROUND_Y)
  })

  it('墙体网格站在地形墙面前面：任何一个顶点都没有被地形顶穿', () => {
    const { mesh } = createGraniteWall(createAlpenglowUniforms())
    const position = mesh.geometry.getAttribute('position')
    let worst = -Infinity
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i)
      // 底行埋在碎石坡里、收口行埋在穹顶里，是刻意的。
      if (y < GROUND_Y + 12) continue
      if (i % 13 === 12) continue
      worst = Math.max(worst, goldenPeakHeight(x, z) - y)
    }
    expect(worst).toBeLessThan(1)
    mesh.geometry.dispose()
  })

  it('瀑布整条在墙面之前；岩台上有可种树的位置', () => {
    for (let y = 12; y < GROUND_Y + massifCrest(FALL_X) * 0.95; y += 4)
      expect(goldenPeakHeight(FALL_X, wallFaceZAt(y) + 0.9)).toBeLessThan(y)
    expect(graniteLedgeSpots().length).toBeGreaterThan(8)
  })
})

describe('金峰镜湖 · S2 尖峰', () => {
  it('尖峰网格站在尖峰表面外面：除了埋进林坡的最下一圈，没有顶点陷进山体', () => {
    const points = hornLatticePoints()
    const perRing = (points.length - 1) / 15
    let worst = -Infinity
    points.forEach((p, k) => {
      if (k < perRing) return
      // 只比尖峰自己的表面：北、东山脚并进四周森林坡，那里林坡本来就盖过网格。
      worst = Math.max(worst, GROUND_Y + hornRelief(p.x, p.z) - p.y)
    })
    expect(worst).toBeLessThan(0.3)
  })

  it('峰尖就是地形最高点，比巨墙穹顶高；四条主棱上每圈都有顶点', () => {
    const apex = hornLatticePoints().at(-1)!
    expect(apex.y).toBeGreaterThan(GROUND_Y + HORN_APEX.h)
    let dome = 0
    for (let x = -120; x <= -5; x += 2)
      for (let z = -140; z <= -70; z += 2) dome = Math.max(dome, goldenPeakHeight(x, z))
    expect(apex.y).toBeGreaterThan(dome)
  })

  it('旗云白天晴天在、雨天与夜里收掉；傍晚被染暖', () => {
    const root = new THREE.Group()
    const banner = createBannerCloud(root)
    const at = (hour: number, rain = 0): WorldAmbient => ({
      dayFraction: hour / 24,
      daylight: Math.min(1, Math.max(0, Math.sin(((hour - 5) / 14) * Math.PI))),
      fog: 0,
      rain,
    })
    banner.update(3, at(12))
    expect(banner.mesh.visible).toBe(true)
    const noon = (banner.mesh.material as THREE.MeshBasicMaterial).color.clone()
    banner.update(3, at(17.625))
    const dusk = (banner.mesh.material as THREE.MeshBasicMaterial).color
    expect(dusk.b / dusk.r).toBeLessThan(noon.b / noon.r)
    banner.update(3, at(12, 1))
    expect(banner.mesh.visible).toBe(false)
    banner.update(3, at(23))
    expect(banner.mesh.visible).toBe(false)
    banner.dispose()
  })
})
