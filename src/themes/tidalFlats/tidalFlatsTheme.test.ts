import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { summarizeSceneCost } from '../../rendering/sceneCost'
import { themeRegistry } from '../index'
import { listThemesForTools } from '../drafts'
import { validateThemePack } from '../validateThemePack'
import { CARNIVAL_FACILITY_IDS } from '../../data/carnivalFacilities'
import { isLocalOnlyTheme } from '../../save/localOnlyThemes'
import { TIDAL_FLATS_THEME } from './tidalFlatsTheme'
import { exposedFor, mirrorColourAt } from './tidalTide'
import { HIGH_TIDE, LOW_TIDE, tideLevel } from './tidalTerrain'

function worldAt(hour: number) {
  const world = TIDAL_FLATS_THEME.createWorld(TIDAL_FLATS_THEME.world)
  world.root.userData.worldAmbient = { dayFraction: hour / 24, daylight: 0.8, fog: 0, rain: 0 }
  world.update(10)
  return world
}

describe('潮汐滩涂草稿主题', () => {
  it('通过主题包校验；开发环境可玩、存档只存本机', () => {
    expect(() => validateThemePack(TIDAL_FLATS_THEME)).not.toThrow()
    // vitest 跑在开发模式下：DEV_PLAYABLE_THEMES 里有它；线上构建没有（见 themes/index.ts）。
    expect(themeRegistry.list().some((theme) => theme.id === 'tidal-flats')).toBe(
      import.meta.env.DEV,
    )
    expect(isLocalOnlyTheme('tidal-flats')).toBe(true)
    expect(
      listThemesForTools(themeRegistry.list()).some((theme) => theme.id === 'tidal-flats'),
    ).toBe(true)
  })

  it('设施与事件文案是滩涂自己的，没有串黑沙岸（检查清单 §5）', () => {
    const { presentations, definitions } = TIDAL_FLATS_THEME.facilities
    const texts = [
      ...Object.values(presentations).flatMap((p) => [p.name, p.description]),
      ...Object.values(definitions).flatMap((d) => [d.name, d.description]),
      ...Object.values(TIDAL_FLATS_THEME.events ?? {}).flatMap((e) => [e.name, e.activeLabel]),
    ].join('\n')
    for (const word of [
      '火山',
      '熔岩',
      '苔原',
      '冰岛',
      '玄武岩',
      '间歇泉',
      '冰川',
      '海鹦',
      '黑沙',
      '潟湖',
      '孤峰',
    ])
      expect(texts).not.toContain(word)
    expect(presentations['observation-tower']?.name).toBe('观潮塔')
    // 嘉年华共享件仍在（外层注入），菜单里能建花车。
    for (const id of CARNIVAL_FACILITY_IDS) expect(definitions[id]).toBeDefined()
    expect(Object.keys(TIDAL_FLATS_THEME.content?.decorations ?? {}).length).toBeGreaterThan(0)
  })

  it('入口格可建造', () => {
    const { entrance, mapGrid } = TIDAL_FLATS_THEME.world
    const blocked = mapGrid.terrainOverrides?.find(
      ({ coordinate }) => coordinate.x === entrance.x && coordinate.y === entrance.y,
    )
    expect(blocked).toBeUndefined()
  })

  it('水面跟着潮位升降', () => {
    for (const hour of [0, 6, 12, 15, 18]) {
      const world = worldAt(hour)
      const water = world.root.getObjectByName('随潮位升降的浊水海面')!
      expect(water.position.y).toBeCloseTo(tideLevel(hour / 24), 6)
      world.dispose()
    }
  })

  it('地标挂在世界定义说的位置', () => {
    const world = worldAt(18)
    world.root.updateMatrixWorld(true)
    for (const placement of TIDAL_FLATS_THEME.world.landmarks) {
      let found: THREE.Object3D | undefined
      world.root.traverse((o) => {
        if (o.userData.sceneElementId === placement.id) found = o
      })
      expect(found, placement.id).toBeDefined()
      const p = found!.getWorldPosition(new THREE.Vector3())
      expect([p.x, p.y, p.z]).toEqual([...placement.position])
    }
    world.dispose()
  })

  it('渲染开销在预算内', () => {
    const world = worldAt(18)
    const cost = summarizeSceneCost(world.root)
    expect(cost.triangles).toBeLessThanOrEqual(400_000)
    expect(cost.drawCalls).toBeLessThanOrEqual(40)
    world.dispose()
  })

  it('销毁后释放全部几何体、材质与纹理', () => {
    const world = worldAt(18)
    const disposed = new Set<unknown>()
    const resources = new Set<{
      dispose(): void
      addEventListener(t: 'dispose', f: () => void): void
    }>()
    world.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      resources.add(o.geometry)
      for (const m of [o.material].flat()) {
        resources.add(m)
        for (const value of Object.values(m))
          if (value instanceof THREE.Texture) resources.add(value)
      }
    })
    for (const r of resources) r.addEventListener('dispose', () => disposed.add(r))
    world.dispose()
    expect(disposed.size).toBe(resources.size)
    expect(world.root.children).toHaveLength(0)
  })
})

describe('潮相与湿痕', () => {
  it('刚露出水面的地方"露出时间"接近 0，高地永远不湿', () => {
    // 退潮中，潮位正好在 0.0 附近。
    const theta = Math.acos((0 - 0.25) / 0.95)
    expect(exposedFor(0.001, theta)).toBeLessThan(0.01)
    expect(exposedFor(0.8, theta)).toBeGreaterThan(0.3)
    expect(exposedFor(-0.3, theta)).toBe(0)
    expect(exposedFor(HIGH_TIDE + 0.1, 1)).toBe(Infinity)
    expect(exposedFor(LOW_TIDE - 0.1, Math.PI)).toBe(0)
  })

  it('涨潮时，水线前方的泥已经晒了很久', () => {
    // 潮相 1.5π：涨潮中段。刚高出水面 1 厘米的泥，露出时间应该很长。
    const theta = 1.5 * Math.PI
    const level = 0.25 + 0.95 * Math.cos(theta)
    expect(exposedFor(level + 0.01, theta)).toBeGreaterThan(1.4)
  })

  it('天色倒影：18 点最暖，正午偏冷，午夜很暗', () => {
    const dusk = mirrorColourAt(18, new THREE.Color())
    const noon = mirrorColourAt(12, new THREE.Color())
    const night = mirrorColourAt(0, new THREE.Color())
    expect(dusk.r).toBeGreaterThan(dusk.b * 1.5)
    expect(noon.b).toBeGreaterThan(noon.r)
    expect(night.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(0.05)
  })
})
