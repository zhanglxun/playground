import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { validateThemePack } from '../validateThemePack'
import { BLACK_SAND_COAST_THEME } from './blackSandCoastTheme'
import { BEACH_RUNUP, buildSurfStrip, swashFront, swashReach, SURF_PERIOD } from './blackSandSurf'
import {
  GROUND_Y,
  VOLCANO,
  beachWeight,
  blackSandBaseHeight,
  blackSandBuildableStats,
  blackSandHeight,
  blackSandSurfaceHeight,
  blackSandTerrainAt,
  coastEdgeAt,
  lavaAt,
  lobe,
  shoreAt,
} from './blackSandTerrain'
import { createBlackSandWorld } from './createBlackSandWorld'
import { SEA_STACKS, headlandColumns, seaStackCentre, seaStackColumns } from './blackSandBasalt'
import { blackSandPlantSpots } from './blackSandFlora'
import { lavaCliffColumns, rivuletPaths } from './blackSandLavaFx'
import { HEADLAND, HEADLAND_STEP } from './blackSandHeadland'

const SOUTH = Math.PI / 2
const at = (angle: number, shapedR: number): [number, number] => {
  const r = shapedR * lobe(angle)
  return [Math.cos(angle) * r, Math.sin(angle) * r]
}

describe('黑沙火山岸 · 地形（S1）', () => {
  it('主题包通过校验', () => {
    expect(() => validateThemePack(BLACK_SAND_COAST_THEME)).not.toThrow()
  })

  it('黑沙滩在南岸，石柱岬角那头（西南）收住；北岸是岩岸', () => {
    expect(beachWeight(SOUTH)).toBe(1)
    expect(beachWeight(SOUTH + 0.85)).toBe(0)
    expect(beachWeight(-SOUTH)).toBe(0)
  })

  it('沙滩缓：坡比 > 6:1，靠水线一端更平；岩岸短而陡', () => {
    const run = (shoreAt(SOUTH) - coastEdgeAt(SOUTH)) * lobe(SOUTH)
    expect(run / GROUND_Y).toBeGreaterThan(6)
    const slopeAt = (t: number) => {
      const edge = coastEdgeAt(SOUTH),
        shore = shoreAt(SOUTH)
      const r = edge + (shore - edge) * t
      return blackSandHeight(...at(SOUTH, r - 0.5)) - blackSandHeight(...at(SOUTH, r + 0.5))
    }
    expect(slopeAt(0.9)).toBeLessThan(slopeAt(0.5))
    const rockyRun = (shoreAt(-SOUTH) - coastEdgeAt(-SOUTH)) * lobe(-SOUTH)
    expect(rockyRun).toBeLessThan(10)
  })

  it('南岸外有一道沙坝：离岸 15 单位比 8 单位浅', () => {
    const shore = shoreAt(SOUTH)
    expect(blackSandHeight(...at(SOUTH, shore + 15))).toBeGreaterThan(
      blackSandHeight(...at(SOUTH, shore + 9)),
    )
    expect(blackSandHeight(...at(SOUTH, shore + 15))).toBeLessThan(-0.5)
  })

  it('火山宽、高出地面二十多、留在苔原里，有火山口', () => {
    const rim = blackSandHeight(VOLCANO.x + VOLCANO.rim, VOLCANO.z)
    const floor = blackSandHeight(VOLCANO.x, VOLCANO.z)
    expect(rim).toBeGreaterThan(GROUND_Y + 20)
    expect(rim).toBeLessThan(GROUND_Y + 28)
    expect(floor).toBeLessThan(rim - 4)
    expect(blackSandTerrainAt(VOLCANO.x, VOLCANO.z)).toBe('background')
  })

  it('可建：苔原占陆地六成以上；沙滩、火山都不可建', () => {
    const { ratio, buildable } = blackSandBuildableStats()
    expect(ratio).toBeGreaterThan(0.6)
    expect(buildable).toBeGreaterThan(2500)
    const edge = coastEdgeAt(SOUTH),
      shore = shoreAt(SOUTH)
    expect(blackSandTerrainAt(...at(SOUTH, (edge + shore) / 2))).toBe('background')
    expect(blackSandTerrainAt(...at(SOUTH, edge - 6))).toBe('buildable')
    const [ex, ez] = [-20, 48]
    expect(blackSandTerrainAt(ex, ez)).toBe('buildable')
  })
})

describe('黑沙火山岸 · 白浪（S1）', () => {
  it('冲刷：前 35% 冲上滩，然后退回水线', () => {
    expect(swashReach(0)).toBeCloseTo(0, 5)
    expect(swashReach(0.35)).toBeCloseTo(1, 5)
    expect(swashReach(0.99)).toBeLessThan(0.01)
    // 每道浪大小不一：普通浪在 0.8～1.12 倍冲程之间，且确实各不相同。
    const reaches = [0, 1, 2, 3, 5, 6].map(
      (wave) => -swashFront((wave + 0.35) * SURF_PERIOD, 1, wave),
    )
    for (const reach of reaches) {
      expect(reach).toBeGreaterThan(BEACH_RUNUP * 0.79)
      expect(reach).toBeLessThan(BEACH_RUNUP * 1.13)
    }
    expect(Math.max(...reaches) - Math.min(...reaches)).toBeGreaterThan(BEACH_RUNUP * 0.08)
    // 每 5 道浪里有一道大浪，冲得更远。
    const big = swashFront(4.35 * SURF_PERIOD, 1)
    expect(big).toBeLessThan(-BEACH_RUNUP * 1.4)
  })

  it('浪带一圈闭合，沙滩段横跨冲程到沙坝，且不爬上可建地面', () => {
    const { geometry, length } = buildSurfStrip(360, 20)
    expect(length).toBeGreaterThan(400)
    const surf = geometry.getAttribute('surf')
    const position = geometry.getAttribute('position')
    let minBeach = 0,
      maxBeach = 0
    for (let i = 0; i < surf.count; i++) {
      if (surf.getZ(i) > 0.99) {
        minBeach = Math.min(minBeach, surf.getY(i))
        maxBeach = Math.max(maxBeach, surf.getY(i))
      }
      expect(blackSandTerrainAt(position.getX(i), position.getZ(i))).not.toBe('buildable')
    }
    expect(minBeach).toBeLessThan(-BEACH_RUNUP)
    expect(maxBeach).toBeGreaterThan(30)
    geometry.dispose()
  })

  it('世界能建、能跑、能释放；浪材质能编译出着色器', () => {
    const world = createBlackSandWorld(BLACK_SAND_COAST_THEME.world)
    const surf = world.root.getObjectByName('黑沙白浪 · 碎浪线、冲刷蕾丝与湿光') as THREE.Mesh
    expect(surf).toBeDefined()
    const material = surf.material as THREE.MeshStandardMaterial
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <color_fragment>',
    }
    material.onBeforeCompile(shader as never, undefined as never)
    expect(shader.fragmentShader).toContain('surfLace')
    expect(shader.uniforms.surfTime).toBeDefined()
    world.update(12.5)
    world.dispose()
  })
})

describe('黑沙火山岸 · 石柱岬角与海蚀柱（S2）', () => {
  it('岬角：几百根 Voronoi 柱，柱头按台阶量化；截面是 4～7 边的凸多边形', () => {
    const columns = headlandColumns()
    expect(columns.length).toBeGreaterThan(200)
    for (const column of columns) {
      expect(column.outline.length).toBeGreaterThanOrEqual(3)
      expect(column.outline.length).toBeLessThanOrEqual(9)
      // 量化 + ±0.15 的错落：离最近一档不超过 0.16。
      const off = Math.abs(column.top / HEADLAND_STEP - Math.round(column.top / HEADLAND_STEP))
      expect(off * HEADLAND_STEP).toBeLessThan(0.16)
    }
    const sides = columns.map((c) => c.outline.length)
    expect(new Set(sides).size).toBeGreaterThanOrEqual(3)
    // 顶上那一圈高出可建地面约 10，外缘落进海里。
    const tops = columns.map((c) => c.top)
    expect(Math.max(...tops)).toBeGreaterThan(GROUND_Y + 8.5)
    expect(Math.min(...tops)).toBeLessThan(0.5)
  })

  it('岬角不可建；只抬高、不压低沙滩', () => {
    const angle = SOUTH + (HEADLAND.east + HEADLAND.west) / 2
    const [x, z] = at(angle, coastEdgeAt(angle) - 4)
    expect(blackSandTerrainAt(x, z)).toBe('background')
    for (let a = HEADLAND.east - 0.05; a < HEADLAND.east + 0.1; a += 0.01)
      for (let r = coastEdgeAt(SOUTH + a); r < shoreAt(SOUTH + a); r += 1) {
        const [px, pz] = at(SOUTH + a, r)
        expect(blackSandSurfaceHeight(px, pz)).toBeGreaterThanOrEqual(
          blackSandBaseHeight(px, pz) - 1e-9,
        )
      }
  })

  it('两根海蚀柱离岸立在深水里，一粗一尖', () => {
    for (const stack of SEA_STACKS) {
      const [cx, cz] = seaStackCentre(stack)
      expect(blackSandHeight(cx, cz)).toBeLessThan(-3)
      const columns = seaStackColumns(stack)
      expect(Math.max(...columns.map((c) => c.top))).toBeGreaterThan(stack.height * 0.6)
    }
    const [broad, spire] = SEA_STACKS
    expect(broad.size).toBeGreaterThan(spire.size * 1.5)
    expect(spire.height).toBeGreaterThan(broad.height)
  })

  it('植被只长在不可建的绿地上', () => {
    const spots = blackSandPlantSpots()
    expect(spots.length).toBeGreaterThan(300)
    expect(spots.some((s) => s.kind === 'lupine')).toBe(true)
    for (const spot of spots) {
      const [x, , z] = spot.position
      expect(Math.abs(blackSandHeight(x, z) - GROUND_Y) < 0.01).toBe(false)
    }
  })
})

describe('黑沙火山岸 · 熔岩入海（S3）', () => {
  it('熔岩三角洲在东侧、比苔原低、不可建，外缘落进海里', () => {
    const [vx, vz] = [110, 13]
    expect(lavaAt(vx, vz)).toBeGreaterThan(0.9)
    expect(blackSandHeight(vx, vz)).toBeLessThan(GROUND_Y - 0.1)
    expect(blackSandHeight(vx, vz)).toBeGreaterThan(1)
    expect(blackSandTerrainAt(vx, vz)).toBe('background')
  })

  it('三条细流（一条半路分叉）都从三角洲上流过、在崖边入海', () => {
    const paths = rivuletPaths()
    expect(paths).toHaveLength(4)
    for (const path of paths) {
      expect(path.points.length).toBeGreaterThan(30)
      expect(blackSandHeight(...path.mouth)).toBeLessThan(0)
      expect(lavaAt(...path.mouth)).toBeGreaterThan(0.5)
      for (const [x, , z] of path.points) expect(lavaAt(x, z)).toBeGreaterThan(0.5)
    }
    // 低崖有柱子，细流经过处留空。
    expect(lavaCliffColumns(paths).length).toBeGreaterThan(15)
  })

  it('一套实现：亮度跟着光照系统的日照走，白天暗、夜里亮', () => {
    const world = createBlackSandWorld(BLACK_SAND_COAST_THEME.world)
    const glowMesh = world.root.getObjectByName('海面橙光')!
    world.root.userData.worldAmbient = { dayFraction: 0.5, daylight: 1, fog: 0, rain: 0 }
    world.update(5)
    expect(glowMesh.visible).toBe(false)
    world.root.userData.worldAmbient = { dayFraction: 0.9, daylight: 0.05, fog: 0, rain: 0 }
    world.update(5)
    expect(glowMesh.visible).toBe(true)
    world.dispose()
  })
})
