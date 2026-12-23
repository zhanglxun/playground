import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

import { summarizeSceneCost } from '../../rendering/sceneCost'
import { themeRegistry } from '../index'
import { validateThemePack } from '../validateThemePack'
import { FLIGHT, SEA_DROP, getWhaleController } from './whaleDirector'
import { WHALE_ISLE_THEME } from './whaleIsleTheme'
import { CORALS, HOUSES, WATER_HOUSES } from './whaleIsleLayout'
import { POOL, POOL_Y, REEFS, STEPS } from './whaleIslePlaces'
import { planToWorld } from './whaleShape'
import {
  GROUND_Y,
  SPRING,
  WHALE_GRID,
  cellCentre,
  isleHeight,
  isleHeightAt,
} from './whaleIsleTerrain'

const createWorld = () => WHALE_ISLE_THEME.createWorld(WHALE_ISLE_THEME.world)

describe('鲸屿主题', () => {
  it('通过主题包校验，已在正式名单里', () => {
    expect(() => validateThemePack(WHALE_ISLE_THEME)).not.toThrow()
    expect(themeRegistry.list().some(({ id }) => id === 'whale-isle')).toBe(true)
  })

  it('可建格数量够开一座乐园，且地面严格等于 groundSurfaceY', () => {
    const { mapGrid, entrance } = WHALE_ISLE_THEME.world
    const blocked = new Set(
      mapGrid.terrainOverrides?.map(({ coordinate: { x, y } }) => `${x},${y}`),
    )
    let buildable = 0
    for (let y = 0; y < WHALE_GRID.height; y++)
      for (let x = 0; x < WHALE_GRID.width; x++) {
        if (blocked.has(`${x},${y}`)) continue
        buildable++
        expect(isleHeightAt(...cellCentre(x, y))).toBeCloseTo(GROUND_Y, 2)
      }
    expect(buildable).toBeGreaterThan(1700)
    expect(blocked.has(`${entrance.x},${entrance.y}`)).toBe(false)
  })

  it('会占地的预置物都压在保护格上，水上的都真的在水上', () => {
    const overrides = new Map(
      WHALE_ISLE_THEME.world.mapGrid.terrainOverrides?.map((o) => [
        `${o.coordinate.x},${o.coordinate.y}`,
        o.terrain,
      ]),
    )
    const terrainAt = (s: number, n: number) => {
      const [x, z] = planToWorld(s, n)
      return overrides.get(
        `${Math.floor((x - WHALE_GRID.originWorldX) / 2)},${Math.floor((z - WHALE_GRID.originWorldZ) / 2)}`,
      )
    }
    for (const house of HOUSES) expect(terrainAt(house.s, house.n), house.model).toBeDefined()
    for (const { s, n } of WATER_HOUSES) expect(isleHeight(s, n)).toBeLessThan(-1)
    for (const { s, n } of CORALS) expect(isleHeight(s, n)).toBeLessThan(-2)
  })

  it('温泉台地是平的、水面高过池底，石阶从草地接到台地上', () => {
    for (let a = 0; a < 6.28; a += 0.4) {
      const h = isleHeight(
        POOL.s + (Math.cos(a) * POOL.rx) / 1.5,
        POOL.n + (Math.sin(a) * POOL.rz) / 1.5,
      )
      expect(Math.abs(h - SPRING.height)).toBeLessThan(0.3)
      expect(h).toBeLessThan(POOL_Y)
    }
    expect(isleHeight(STEPS.s, STEPS.n + 1.6)).toBeCloseTo(GROUND_Y, 2)
    expect(isleHeight(STEPS.s, STEPS.n - 1.9)).toBeGreaterThan(SPRING.height - 0.4)
    for (const { s, n } of REEFS) expect(isleHeight(s, n)).toBeLessThan(-1)
  })

  it('叫醒只认第一次；睡着时不走，醒后往前走', () => {
    const world = createWorld()
    const whale = getWhaleController(world.root)!
    world.update(5)
    expect(whale.acting().awake).toBe(0)
    whale.wake(5)
    whale.wake(20)
    world.update(45)
    expect(whale.acting().awake).toBe(1)
    expect(whale.acting().travel).toBeGreaterThan(100)
    whale.sleep()
    world.update(46)
    expect(whale.acting().travel).toBe(0)
    world.dispose()
  })

  it('渲染开销在预算内：平时、长满三片、飞在天上都算', () => {
    const world = createWorld()
    const whale = getWhaleController(world.root)!
    whale.wake(0)
    whale.setMood({ joyful: true, lean: 0 })
    whale.setMemory('sydney')
    whale.setRoute('warm')
    const costs: Record<string, ReturnType<typeof summarizeSceneCost>> = {}
    for (let t = 0; t <= 40; t += 0.25) world.update(t)
    costs.cruise = summarizeSceneCost(world.root)
    whale.grow(3, true)
    world.update(41)
    costs.grown = summarizeSceneCost(world.root)
    whale.fly(41)
    for (let t = 41; t <= 41 + FLIGHT.aloft + 2; t += 0.25) world.update(t)
    costs.aloft = summarizeSceneCost(world.root)
    for (const [when, cost] of Object.entries(costs)) {
      expect(cost.triangles, when).toBeLessThan(400_000)
      expect(cost.drawCalls, when).toBeLessThanOrEqual(42)
    }
    world.dispose()
  })

  it('飞天是海往下沉：岛和它上面的一切一寸不动，天亮后海面回到原处', () => {
    const world = createWorld()
    const whale = getWhaleController(world.root)!
    whale.wake(0)
    whale.fly(100)
    world.update(100 + FLIGHT.aloft)
    expect(whale.acting().level).toBeCloseTo(-SEA_DROP)
    expect(world.root.position.y).toBe(0)
    world.update(100 + FLIGHT.end)
    expect(whale.acting().level).toBeCloseTo(0)
    world.dispose()
  })

  it('释放：几何与材质全部 dispose，重复调用无害', () => {
    const world = createWorld()
    const spies: ReturnType<typeof vi.fn>[] = []
    const seen = new Set<unknown>()
    world.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return
      const materials = Array.isArray(o.material) ? o.material : [o.material]
      for (const item of [o.geometry, ...materials] as THREE.BufferGeometry[]) {
        if (seen.has(item)) continue
        seen.add(item)
        const spy = vi.fn()
        item.addEventListener('dispose', spy)
        spies.push(spy)
      }
    })
    world.dispose()
    world.dispose()
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1)
  })
})
