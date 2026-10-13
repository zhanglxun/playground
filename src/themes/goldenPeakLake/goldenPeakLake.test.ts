import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { summarizeSceneCost } from '../../rendering/sceneCost'
import type { WorldAmbient } from '../shared/softMist'
import { validateThemePack } from '../validateThemePack'
import {
  ALPINE_GRID,
  ALPINE_GROUND_Y,
  ALPINE_TRANSIT_DEFINITIONS,
  EAST_PORTAL_INDEX,
  RAILWAY_BOOTH,
  RAIL_ROUTE,
  RAIL_Y,
  ROPEWAY,
  STATION_INDEX,
  TUNNELS,
  WEST_PORTAL_INDEX,
  boothOrigin,
} from '../../data/alpineTransit'
import { ALPINE_TRANSIT_FACILITY_MODELS } from '../../rendering/facilities/facilityModels/alpineTransitModels'
import { tickFacilityModel } from '../../rendering/facilities/facilityModels/facilityModelRuntime'
import { railLoopCarPose, ropewayCabinPose } from '../../rendering/facilities/transitMotion'
import { alpenglowAt, createAlpenglowUniforms } from './goldenPeakAlpenglow'
import { HORN_APEX, createBannerCloud } from './goldenPeakHorn'
import { createMassifRock, waterfallPath } from './goldenPeakMassif'
import { forestSpots } from './goldenPeakForest'
import {
  EAST_PORTAL,
  HORN_PAD,
  HORN_SURFACE,
  MASSIF_PAD,
  MASSIF_SURFACE,
  massifBackness,
} from './goldenPeakMountainShape'
import { createGoldenPeakLakeWorld } from './createGoldenPeakLakeWorld'
import { GOLDEN_PEAK_LAKE_THEME } from './goldenPeakLakeTheme'
import { GOLDEN_PEAK_V1_ENTRANCE } from './goldenPeakSaveMigrations'
import {
  DOME,
  DOME_SUMMIT,
  FALL_BEARING,
  GOLDEN_PEAK_GRID,
  GROUND_Y,
  HORN,
  HORN_SHOULDER,
  LAKE,
  VILLAGE,
  cellCentre,
  goldenPeakBuildableStats,
  goldenPeakHeight,
  goldenPeakTerrainAt,
  villageMask,
} from './goldenPeakLakeTerrain'

const LAKE_Y_FOR_TEST = 0.8

describe('金峰镜湖 · 地形（按概念图重排）', () => {
  it('主题包通过校验', () => {
    expect(() => validateThemePack(GOLDEN_PEAK_LAKE_THEME)).not.toThrow()
  })

  it('山体剖面处处圆滑：崖沿是圆肩、脊是圆脊，没有刀砍的折角（站台除外）', () => {
    // 沿每个方位往外取剖面，相邻两段（0.25 单位）的坡度变化不超过 3。R3 的竖向岩板与
    // 等高线棱锥在折线处会跳几十；用户要的是翡翠孤峰那种"温和、服帖"的山。
    const pads: [number, number][] = [
      [MASSIF_PAD.x, MASSIF_PAD.z],
      [HORN_PAD.x, HORN_PAD.z],
    ]
    for (const [surface, cx, cz] of [
      [MASSIF_SURFACE, DOME.x, DOME.z],
      [HORN_SURFACE, HORN.x, HORN.z],
    ] as const) {
      let worst = 0
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        let previous: number | null = null
        for (let r = 0; r < 95; r += 0.25) {
          const x = cx + Math.cos(a) * r,
            z = cz + Math.sin(a) * r
          if (pads.some(([px, pz]) => Math.hypot(x - px, z - pz) < 16)) {
            previous = null
            continue
          }
          const slope =
            (surface.height(x + Math.cos(a) * 0.25, z + Math.sin(a) * 0.25) -
              surface.height(x, z)) /
            0.25
          if (previous !== null) worst = Math.max(worst, Math.abs(slope - previous))
          previous = slope
        }
      }
      expect(worst).toBeLessThan(3)
    }
  })

  it('主岩壁跨越中段高度；局部岩肩有缓坡，主副雪峰之间存在高鞍部', () => {
    // 瀑布方位上有一段连续陡壁（坡度 > 2），落差超过 35：几级岩带在这里并成一面大墙。
    let run = 0,
      best = 0,
      top = 0
    for (let r = 15; r < 75; r += 0.25) {
      const x = DOME.x + Math.cos(FALL_BEARING) * r,
        z = DOME.z + Math.sin(FALL_BEARING) * r
      const s = MASSIF_SURFACE.sample(x, z)
      if (s.slope > 2) {
        if (run === 0) top = s.height
        run++
        best = Math.max(best, top - s.height)
      } else run = 0
    }
    expect(best).toBeGreaterThan(35)
    expect(MASSIF_SURFACE.sample(-66, -107).slope).toBeLessThan(0.3)
    expect(HORN_SURFACE.height(82, -140)).toBeGreaterThan(55)
    expect(HORN_SURFACE.height(82, -140)).toBeLessThan(HORN_APEX.h - 20)
    expect(DOME_SUMMIT.h).toBeGreaterThan(70)
  })

  it('尖峰比圆顶山高，是天际线上的一竖', () => {
    let tip = 0
    for (let dx = -8; dx <= 8; dx += 0.5)
      for (let dz = -8; dz <= 8; dz += 0.5)
        tip = Math.max(tip, goldenPeakHeight(HORN.x + dx, HORN.z + dz))
    expect(tip - GROUND_Y).toBeGreaterThan(80)
    expect(tip).toBeGreaterThan(GROUND_Y + DOME_SUMMIT.h + 8)
  })

  it('湖在画面中心：拱桥下与瀑布脚下都是水；两峰、小镇不可建', () => {
    expect(goldenPeakTerrainAt(LAKE.x, LAKE.z)).toBe('water')
    for (const s of [0.3, 0.5, 0.7]) {
      const i = Math.round(WEST_PORTAL_INDEX + (EAST_PORTAL_INDEX - WEST_PORTAL_INDEX) * s * 0.4)
      const [x, , z] = RAIL_ROUTE[i]!
      expect(goldenPeakHeight(x, z), `桥下 ${i}`).toBeLessThan(GROUND_Y)
    }
    const foot = waterfallPath().at(-1)!
    expect(goldenPeakHeight(foot.x, foot.z)).toBeLessThan(LAKE_Y_FOR_TEST)
    expect(goldenPeakTerrainAt(DOME.x, DOME.z)).toBe('background')
    expect(goldenPeakTerrainAt(HORN.x, HORN.z)).toBe('background')
  })

  it('小镇：贴着湖面的几级低台地往北抬，后面一段缓坡上到车站台（轨面高）', () => {
    const at = (u: number, v = 4) => {
      const x = VILLAGE.origin[0] + u * VILLAGE.up[0] + v * -VILLAGE.up[1],
        z = VILLAGE.origin[1] + u * VILLAGE.up[1] + v * VILLAGE.up[0]
      return goldenPeakHeight(x, z)
    }
    expect(at(17)).toBeGreaterThan(at(6) + 1)
    expect(at(28)).toBeGreaterThan(at(17) + 1)
    // 住宅区只比谷底高一点（不是一块方墩）。
    expect(at(28) - GROUND_Y).toBeLessThan(5)
    const station = RAIL_ROUTE[STATION_INDEX]!
    expect(goldenPeakHeight(station[0], station[2] + 3)).toBeCloseTo(RAIL_Y, 0)
    expect(villageMask(station[0], station[2] + 3)).toBeGreaterThan(0.9)
  })

  it('小镇外缘是缓坡，不是直壁：东面与南面落回草甸的坡度都不陡', () => {
    let steepest = 0
    for (let z = -88; z <= -24; z += 2)
      for (let x = VILLAGE.maxX - 2; x <= VILLAGE.maxX + 24; x += 0.5) {
        const slope = Math.abs(goldenPeakHeight(x + 0.5, z) - goldenPeakHeight(x - 0.5, z))
        steepest = Math.max(steepest, slope)
      }
    for (let x = VILLAGE.minX + 6; x <= VILLAGE.maxX; x += 2)
      for (let z = VILLAGE.maxZ - 2; z <= VILLAGE.maxZ + 12; z += 0.5)
        steepest = Math.max(
          steepest,
          Math.abs(goldenPeakHeight(x, z + 0.5) - goldenPeakHeight(x, z - 0.5)),
        )
    expect(steepest).toBeLessThan(1.3)
  })

  it('可建：陆地的三成以上（用户拍板 ≥ 30%），入口在可建草甸上', () => {
    const { ratio } = goldenPeakBuildableStats()
    expect(ratio).toBeGreaterThan(0.3)
    const { x, y } = GOLDEN_PEAK_LAKE_THEME.world.entrance
    expect(goldenPeakTerrainAt(...cellCentre(x, y))).toBe('buildable')
  })

  it('入口在山谷最南端；v1 存档迁移后在新入口补一格路、旧路不动、游客清空', () => {
    const { x, y } = GOLDEN_PEAK_LAKE_THEME.world.entrance
    expect(cellCentre(x, y)[1]).toBeGreaterThan(140)
    const migration = GOLDEN_PEAK_LAKE_THEME.saveMigrations![0]!
    expect(migration).toMatchObject({ fromVersion: 1, toVersion: 2 })
    const old = {
      roads: [{ coordinate: { ...GOLDEN_PEAK_V1_ENTRANCE }, visitorCount: 0 }],
      visitors: [{ id: 'v' }],
    } as unknown as Parameters<typeof migration.migrate>[0]
    const migrated = migration.migrate(old)
    expect(migrated.roads.map((r) => r.coordinate)).toEqual([GOLDEN_PEAK_V1_ENTRANCE, { x, y }])
    expect(migrated.visitors).toEqual([])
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
    const cost = summarizeSceneCost(world.root)
    expect(cost.triangles).toBeLessThanOrEqual(400000)
    expect(cost.drawCalls).toBeLessThanOrEqual(120)
    expect(cost.materials).toBeLessThanOrEqual(32)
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
    expect(gloaming.line).toBeGreaterThan(DOME_SUMMIT.h + GROUND_Y)
  })

  it('独立山体所有可见顶点与同一控制面一致，法线有限，资源可释放', () => {
    const part = createMassifRock(createAlpenglowUniforms())
    const position = part.geometry.getAttribute('position')
    const normal = part.geometry.getAttribute('normal')
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        z = position.getZ(i),
        h = MASSIF_SURFACE.height(x, z)
      // 山脚低处（< 3）跟着湖底下沉，其余都在控制面上。
      const expected = h < 3 ? Math.min(GROUND_Y + h, goldenPeakHeight(x, z)) : GROUND_Y + h
      expect(position.getY(i) - expected).toBeCloseTo(0.035, 3)
      expect(Number.isFinite(normal.getX(i) + normal.getY(i) + normal.getZ(i))).toBe(true)
    }
    part.geometry.dispose()
    part.material.dispose()
  })

  it('林子成片长在可承载的坡上：落地、不上正面陡崖、不压可建格、避开山站与隧道口', () => {
    const spots = forestSpots()
    expect(spots.length).toBeGreaterThan(2500)
    let onMassifFront = 0
    for (const p of spots) {
      expect(p.y).toBeCloseTo(goldenPeakHeight(p.x, p.z), 5)
      expect(goldenPeakTerrainAt(p.x, p.z)).toBe('background')
      for (const station of [ROPEWAY.summit, ROPEWAY.shoulder])
        expect(Math.hypot(p.x - station[0], p.z - station[2])).toBeGreaterThanOrEqual(8.5)
      for (const tunnel of TUNNELS)
        expect(Math.hypot(p.x - tunnel.portal[0], p.z - tunnel.portal[1])).toBeGreaterThanOrEqual(7)
      if (MASSIF_SURFACE.height(p.x, p.z) > 8 && massifBackness(p.x, p.z) < 0.05) {
        onMassifFront++
        expect(MASSIF_SURFACE.sample(p.x, p.z).slope).toBeLessThanOrEqual(1.15)
      }
    }
    // 左山正面有足够的成片树林，但刻意留出林间草坡，不能再沿每级台地描成连续腰带。
    expect(onMassifFront).toBeGreaterThan(120)
  })

  it('房子与教堂整栋离轨道中线至少 3.5，不压轨道', () => {
    const world = createGoldenPeakLakeWorld(GOLDEN_PEAK_LAKE_THEME.world)
    let plots: { x: number; z: number; r: number }[] = []
    world.root.traverse((o) => {
      if (Array.isArray(o.userData.housePlots)) plots = o.userData.housePlots
    })
    expect(plots.length).toBeGreaterThan(8)
    for (const p of plots) {
      let best = Infinity
      for (let i = 0; i < RAIL_ROUTE.length - 1; i++) {
        const a = RAIL_ROUTE[i]!,
          b = RAIL_ROUTE[i + 1]!
        const ex = b[0] - a[0],
          ez = b[2] - a[2]
        const t = THREE.MathUtils.clamp(((p.x - a[0]) * ex + (p.z - a[2]) * ez) / (ex * ex + ez * ez || 1), 0, 1)
        best = Math.min(best, Math.hypot(p.x - a[0] - ex * t, p.z - a[2] - ez * t))
      }
      expect(best).toBeGreaterThanOrEqual(p.r + 3.5 - 1e-6)
    }
    world.dispose()
  })

  it('瀑布从高处落进湖，整条在岩面之前', () => {
    const path = waterfallPath()
    expect(path[0]!.y - path.at(-1)!.y).toBeGreaterThan(45)
    for (const p of path) expect(goldenPeakHeight(p.x, p.z)).toBeLessThan(p.y + 0.5)
  })
})

describe('金峰镜湖 · S2 尖峰', () => {
  it('峰尖比圆顶山高，主峰肩站由同一曲面承托', () => {
    expect(GROUND_Y + HORN_APEX.h).toBeGreaterThan(GROUND_Y + DOME_SUMMIT.h + 12)
    expect(HORN_SHOULDER.height).toBeCloseTo(
      HORN_SURFACE.height(HORN_SHOULDER.x, HORN_SHOULDER.z),
      5,
    )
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

describe('金峰镜湖 · S3 小火车与双峰索道', () => {
  const railway = ALPINE_TRANSIT_FACILITY_MODELS['alpine-railway-low-poly']!
  const ropeway = ALPINE_TRANSIT_FACILITY_MODELS['alpine-ropeway-low-poly']!
  const buildInput = (id: 'alpine-railway' | 'alpine-ropeway') => {
    const definition = ALPINE_TRANSIT_DEFINITIONS[id]
    return {
      definition,
      worldWidth: definition.footprint.width * 2,
      worldDepth: definition.footprint.height * 2,
      facilityId: id,
      flightRange: 0,
    }
  }

  it('线路数据与主题网格、谷底高度一致', () => {
    expect(ALPINE_GRID.originWorldX).toBe(GOLDEN_PEAK_GRID.originWorldX)
    expect(ALPINE_GRID.originWorldZ).toBe(GOLDEN_PEAK_GRID.originWorldZ)
    expect(ALPINE_GRID.cellSize).toBe(GOLDEN_PEAK_GRID.cellSize)
    expect(ALPINE_GROUND_Y).toBe(GROUND_Y)
  })

  it('东隧道口岩壁的位置与线路数据一致', () => {
    const east = TUNNELS.find((t) => t.id === 'east')!
    expect([EAST_PORTAL.x, EAST_PORTAL.z]).toEqual([...east.portal])
    expect([EAST_PORTAL.ix, EAST_PORTAL.iz]).toEqual([...east.inward])
  })

  it('两个隧道口之间的轨道没被地形埋住；两个隧道顶上都压着山', () => {
    for (let i = WEST_PORTAL_INDEX + 1; i < EAST_PORTAL_INDEX; i++) {
      const [x, , z] = RAIL_ROUTE[i]!
      expect(goldenPeakHeight(x, z), `轨道点 ${i}`).toBeLessThan(RAIL_Y + 0.3)
    }
    for (const tunnel of TUNNELS) {
      const x = tunnel.portal[0] + tunnel.inward[0] * 5,
        z = tunnel.portal[1] + tunnel.inward[1] * 5
      expect(goldenPeakHeight(x, z), tunnel.id).toBeGreaterThan(RAIL_Y + 6)
    }
  })

  it('索道三个站落在山上：肩部站贴着尖峰岩肩，山顶站在圆顶山顶；第二段几乎水平', () => {
    const [sx, sy, sz] = ROPEWAY.shoulder
    expect(sy - goldenPeakHeight(sx, sz)).toBeGreaterThan(2)
    expect(sy - goldenPeakHeight(sx, sz)).toBeLessThan(10)
    const [tx, ty, tz] = ROPEWAY.summit
    expect(ty - goldenPeakHeight(tx, tz)).toBeGreaterThan(2)
    expect(ty - goldenPeakHeight(tx, tz)).toBeLessThan(10)
    expect(ROPEWAY.valley[1]).toBeGreaterThan(RAIL_Y + 4)
    expect(Math.abs(ROPEWAY.summit[1] - ROPEWAY.shoulder[1])).toBeLessThan(12)
  })

  it('山站基础落在岩肩，两条缆线的吊厢底面沿全线高于山体', () => {
    // 站台台面平整；站房坐在台面朝来缆一侧的边沿上（前半截探出去，下面是顺坡的石基础）。
    for (const [pad, station] of [
      [HORN_PAD, ROPEWAY.shoulder],
      [MASSIF_PAD, ROPEWAY.summit],
    ] as const) {
      const h = goldenPeakHeight(pad.x, pad.z)
      for (const dx of [-4.4, 0, 4.4])
        for (const dz of [-3.6, 0, 3.6])
          expect(Math.abs(goldenPeakHeight(pad.x + dx, pad.z + dz) - h)).toBeLessThan(0.35)
      expect(Math.abs(station[0] - pad.x)).toBeLessThanOrEqual(6)
      expect(Math.abs(station[2] - pad.z)).toBeLessThanOrEqual(5)
    }
    for (const [a, b, sag, bottom] of [
      [ROPEWAY.valley, ROPEWAY.shoulder, ROPEWAY.gondolaSag, 2.775],
      [ROPEWAY.shoulder, ROPEWAY.summit, ROPEWAY.tramSag, 4.44],
    ] as const) {
      let minimum = Infinity,
        worstT = 0
      const dx = b[0] - a[0],
        dz = b[2] - a[2],
        span = Math.hypot(dx, dz)
      const scale = bottom / 2.775
      for (let i = 0; i <= 100; i++) {
        const t = i / 100
        const x = a[0] + (b[0] - a[0]) * t,
          z = a[2] + (b[2] - a[2]) * t
        const y = a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t)
        for (const side of [-1, 1])
          for (const u of [-0.825, 0, 0.825])
            for (const v of [-0.775, 0, 0.775]) {
              const across = side * ROPEWAY.side + u * scale
              const along = v * scale
              const px = x - (dz / span) * across + (dx / span) * along
              const pz = z + (dx / span) * across + (dz / span) * along
              const clearance = y - bottom - goldenPeakHeight(px, pz)
              if (clearance < minimum) {
                minimum = clearance
                worstT = t
              }
            }
      }
      expect(minimum, `cabin bottom=${bottom} t=${worstT}`).toBeGreaterThan(0.1)
    }
  })

  it('小火车：停站时车头在月台，开出后先往东，一整圈单向、没有跳变', () => {
    const parts = railway(buildInput('alpine-railway'))
    const loop = parts.animation as Extract<typeof parts.animation, { kind: 'rail-loop' }>
    expect(loop.kind).toBe('rail-loop')
    const origin = boothOrigin(
      RAILWAY_BOOTH,
      ALPINE_TRANSIT_DEFINITIONS['alpine-railway'].footprint,
      GROUND_Y,
    )
    const station = RAIL_ROUTE[STATION_INDEX]!
    const atStation = railLoopCarPose(loop, 3, 0)
    expect(atStation.x + origin[0]).toBeCloseTo(station[0], 1)
    expect(atStation.z + origin[2]).toBeCloseTo(station[2], 1)
    const departed = railLoopCarPose(loop, loop.dwellSeconds + 4, 0)
    expect(departed.x).toBeGreaterThan(atStation.x)
    let previous = railLoopCarPose(loop, 0, 0)
    let hidden = 0
    for (let t = 0.05; t <= loop.cycleSeconds; t += 0.05) {
      const pose = railLoopCarPose(loop, t, 0)
      expect(Math.hypot(pose.x - previous.x, pose.z - previous.z)).toBeLessThan(0.6)
      if (!pose.visible) hidden++
      previous = pose
    }
    // 一圈里有一段在山里看不见，但大部分时间在外面。
    expect(hidden).toBeGreaterThan(20)
    expect(hidden).toBeLessThan(loop.cycleSeconds / 0.05 / 2)
    const end = railLoopCarPose(loop, loop.cycleSeconds - 0.01, 0)
    expect(Math.hypot(end.x - atStation.x, end.z - atStation.z)).toBeLessThan(0.3)
  })

  it('两个设施：预置、不可动不可拆、可跟随、不进建造菜单；跟随目标是机车与往返大厢', () => {
    const presets = GOLDEN_PEAK_LAKE_THEME.initialState.facilities
    expect(presets.map((f) => f.definitionId).sort()).toEqual(['alpine-railway', 'alpine-ropeway'])
    for (const f of presets) {
      expect(f.movable).toBe(false)
      expect(f.demolishable).toBe(false)
      expect(GOLDEN_PEAK_LAKE_THEME.facilities.presentations[f.definitionId]?.followable).toBe(true)
      expect(
        GOLDEN_PEAK_LAKE_THEME.facilities.menuItems.some((m) => m.definitionId === f.definitionId),
      ).toBe(false)
    }
    const train = railway(buildInput('alpine-railway'))
    expect(train.followTarget?.name).toBe('Locomotive')
    const cable = ropeway(buildInput('alpine-ropeway'))
    expect(cable.followTarget?.name).toBe('Tram cabin 0')
  })

  it('按时刻表运行：没有游客（不在"运行中"）也照样开', () => {
    const parts = railway(buildInput('alpine-railway'))
    expect(parts.scheduledService).toBe(true)
    tickFacilityModel(parts, 3, false, 0, 0)
    const parked = parts.followTarget!.position.clone()
    tickFacilityModel(parts, 15, false, 0, 0)
    expect(parts.followTarget!.position.distanceTo(parked)).toBeGreaterThan(5)
  })

  it('索道：两节大厢一上一下交错；吊厢一直在两站之间', () => {
    const parts = ropeway(buildInput('alpine-ropeway'))
    const way = parts.animation as Extract<typeof parts.animation, { kind: 'aerial-ropeway' }>
    const a = ropewayCabinPose(way, 1, 'tram', 0),
      b = ropewayCabinPose(way, 1, 'tram', 1)
    expect(Math.hypot(a.x - way.shoulder[0], a.z - way.shoulder[2])).toBeLessThan(1)
    expect(Math.hypot(b.x - way.summit[0], b.z - way.summit[2])).toBeLessThan(1)
    for (let t = 0; t < way.cycleSeconds; t += 2)
      for (let i = 0; i < way.gondolaCount; i++) {
        const g = ropewayCabinPose(way, t, 'gondola', i)
        expect(g.y).toBeGreaterThan(Math.min(way.valley[1], way.shoulder[1]) - way.gondolaSag - 1)
        expect(g.y).toBeLessThan(Math.max(way.valley[1], way.shoulder[1]) + 1)
      }
  })
})
