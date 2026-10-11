import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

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
import {
  HORN_APEX,
  createBannerCloud,
  hornLatticePoints,
  peakLatticeChecks,
  peakSurfaceAt,
} from './goldenPeakHorn'
import {
  createMassifRock,
  massifBandPoints,
  massifLedgeSpots,
  waterfallPath,
} from './goldenPeakMassif'
import { createGoldenPeakLakeWorld } from './createGoldenPeakLakeWorld'
import { GOLDEN_PEAK_LAKE_THEME } from './goldenPeakLakeTheme'
import {
  DOME,
  DOME_SUMMIT,
  GOLDEN_PEAK_GRID,
  GROUND_Y,
  HORN,
  HORN_SHOULDER,
  LAKE,
  PORTAL_BEARING,
  TIER_RISERS,
  VILLAGE,
  cellCentre,
  domeInset,
  domeOutline,
  goldenPeakBuildableStats,
  goldenPeakHeight,
  goldenPeakTerrainAt,
  ledgeWidth,
  tierFootInset,
  tierTopY,
  villageMask,
} from './goldenPeakLakeTerrain'

const LAKE_Y_FOR_TEST = 0.8

describe('金峰镜湖 · 地形（按概念图重排）', () => {
  it('主题包通过校验', () => {
    expect(() => validateThemePack(GOLDEN_PEAK_LAKE_THEME)).not.toThrow()
  })

  it('圆顶山：正面是 6 级退台，每级岩面近乎直立、台面平；山顶在中央', () => {
    const theta = Math.PI / 2 + 0.3
    for (let k = 0; k < TIER_RISERS.length; k++) {
      const inset = tierFootInset(k, theta)
      const r = domeOutline(theta) - inset
      const at = (d: number) =>
        goldenPeakHeight(DOME.x + Math.cos(theta) * (r - d), DOME.z + Math.sin(theta) * (r - d))
      // 岩面：2.2 单位里升起一整级；台面：平。
      expect(at(2.4) - at(-0.2), `第 ${k} 级岩面`).toBeGreaterThan(TIER_RISERS[k]! * 0.75)
      if (ledgeWidth(theta, k) > 3) expect(Math.abs(at(2.6) - at(2.6 + ledgeWidth(theta, k) * 0.6))).toBeLessThan(0.3)
    }
    expect(DOME_SUMMIT.h + GROUND_Y).toBeGreaterThan(70)
    expect(Math.hypot(DOME_SUMMIT.x - DOME.x, DOME_SUMMIT.z - DOME.z)).toBeLessThan(25)
  })

  it('两侧台面宽（种得下一排排树），正面窄（几级连成一面高墙）', () => {
    expect(ledgeWidth(0.15)).toBeGreaterThan(6)
    expect(ledgeWidth(Math.PI - 0.15)).toBeGreaterThan(6)
    expect(ledgeWidth(Math.PI / 2)).toBeLessThan(ledgeWidth(0.15) * 0.75)
  })

  it('西隧道口开在第二级岩面墙脚，第一级台面正好是轨面', () => {
    const west = TUNNELS.find((t) => t.id === 'west')!
    const { theta } = domeInset(west.portal[0], west.portal[1])
    expect(Math.abs(theta - PORTAL_BEARING)).toBeLessThan(0.02)
    expect(tierTopY(0, theta)).toBeCloseTo(RAIL_Y, 5)
    expect(goldenPeakHeight(west.portal[0], west.portal[1])).toBeCloseTo(RAIL_Y, 0)
  })

  it('尖峰比圆顶山高，是天际线上的一竖', () => {
    let tip = 0
    for (let dx = -8; dx <= 8; dx += 0.5)
      for (let dz = -8; dz <= 8; dz += 0.5) tip = Math.max(tip, goldenPeakHeight(HORN.x + dx, HORN.z + dz))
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

  it('小镇台地：一级级朝东北抬起，最上一级就是车站台（轨面高）', () => {
    const at = (u: number) => {
      const x = VILLAGE.origin[0] + u * VILLAGE.up[0] + 4 * -VILLAGE.up[1],
        z = VILLAGE.origin[1] + u * VILLAGE.up[1] + 4 * VILLAGE.up[0]
      return goldenPeakHeight(x, z)
    }
    expect(at(18)).toBeGreaterThan(at(8) + 2)
    expect(at(29)).toBeGreaterThan(at(18) + 2)
    expect(at(40)).toBeGreaterThan(at(29) + 2)
    const station = RAIL_ROUTE[STATION_INDEX]!
    expect(goldenPeakHeight(station[0], station[2] + 3)).toBeCloseTo(RAIL_Y, 0)
    expect(villageMask(station[0], station[2] + 3)).toBeGreaterThan(0.9)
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
    expect(gloaming.line).toBeGreaterThan(DOME_SUMMIT.h + GROUND_Y)
  })

  it('岩块带站在地形岩面外面：没有一个顶点被高度场顶穿', () => {
    let worst = -Infinity
    for (const p of massifBandPoints()) worst = Math.max(worst, goldenPeakHeight(p.x, p.z) - p.y)
    expect(worst).toBeLessThan(0.6)
    const { mesh } = createMassifRock(createAlpenglowUniforms())
    expect(mesh.geometry.getAttribute('position').count).toBeGreaterThan(1500)
    mesh.geometry.dispose()
  })

  it('每一级台面上都有一排树（层次感：岩块 / 树 / 岩块 / 树）', () => {
    const spots = massifLedgeSpots()
    expect(spots.length).toBeGreaterThan(200)
    for (let k = 0; k < TIER_RISERS.length; k++) {
      const onTier = spots.filter((p) => Math.abs(p.y - tierTopY(k, domeInset(p.x, p.z).theta)) < 0.7)
      expect(onTier.length, `第 ${k} 级台面`).toBeGreaterThan(10)
    }
  })

  it('瀑布从高处落进湖，整条在岩面之前', () => {
    const path = waterfallPath()
    expect(path[0]!.y - path.at(-1)!.y).toBeGreaterThan(45)
    for (const p of path) expect(goldenPeakHeight(p.x, p.z)).toBeLessThan(p.y + 0.5)
  })
})

describe('金峰镜湖 · S2 尖峰', () => {
  it('每座峰的网格站在它自己的表面外面：除了埋进山裙的最下一圈，没有顶点陷进山体', () => {
    for (const { peak, points, perRing } of peakLatticeChecks()) {
      let worst = -Infinity
      points.forEach((p, k) => {
        if (k < perRing) return
        worst = Math.max(worst, GROUND_Y + peakSurfaceAt(peak, p.x, p.z) - p.y)
      })
      expect(worst, peak.id).toBeLessThan(0.3)
    }
  })

  it('峰尖就是地形最高点，比圆顶山高；中间站岩肩在主峰七成高处', () => {
    const apex = hornLatticePoints().at(-1)!
    expect(apex.y).toBeGreaterThan(GROUND_Y + HORN_APEX.h)
    expect(apex.y).toBeGreaterThan(GROUND_Y + DOME_SUMMIT.h)
    expect(HORN_SHOULDER.height / HORN.tip).toBeGreaterThan(0.75)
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
    expect(sy - goldenPeakHeight(sx, sz)).toBeLessThan(6)
    const [tx, ty, tz] = ROPEWAY.summit
    expect(ty - goldenPeakHeight(tx, tz)).toBeGreaterThan(2)
    expect(ty - goldenPeakHeight(tx, tz)).toBeLessThan(6)
    expect(ROPEWAY.valley[1]).toBeGreaterThan(RAIL_Y + 4)
    expect(Math.abs(ROPEWAY.summit[1] - ROPEWAY.shoulder[1])).toBeLessThan(12)
  })

  it('小火车：停站时车头在月台，开出后先往东，一整圈单向、没有跳变', () => {
    const parts = railway(buildInput('alpine-railway'))
    const loop = parts.animation as Extract<typeof parts.animation, { kind: 'rail-loop' }>
    expect(loop.kind).toBe('rail-loop')
    const origin = boothOrigin(RAILWAY_BOOTH, ALPINE_TRANSIT_DEFINITIONS['alpine-railway'].footprint, GROUND_Y)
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
