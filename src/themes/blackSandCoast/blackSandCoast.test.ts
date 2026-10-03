import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { validateThemePack } from '../validateThemePack'
import { BLACK_SAND_COAST_THEME } from './blackSandCoastTheme'
import { BEACH_RUNUP, buildSurfStrip, swashFront, swashReach, SURF_PERIOD } from './blackSandSurf'
import {
  GROUND_Y,
  VOLCANO,
  beachWeight,
  blackSandBuildableStats,
  blackSandHeight,
  blackSandTerrainAt,
  coastEdgeAt,
  lobe,
  shoreAt,
} from './blackSandTerrain'
import { createBlackSandWorld } from './createBlackSandWorld'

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

  it('火山矮而宽、留在苔原里，有火山口', () => {
    const rim = blackSandHeight(VOLCANO.x + VOLCANO.rim, VOLCANO.z)
    const floor = blackSandHeight(VOLCANO.x, VOLCANO.z)
    expect(rim).toBeGreaterThan(GROUND_Y + 13)
    expect(rim).toBeLessThan(GROUND_Y + 20)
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
    expect(swashFront(0.35 * SURF_PERIOD, 1, 0)).toBeCloseTo(-BEACH_RUNUP, 5)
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
