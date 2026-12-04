import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { TIDAL_FLATS_THEME } from './tidalFlatsTheme'
import { TIDE_BOOK, createTidalForaging, forageSpots } from './tidalForaging'
import { createTideState, updateTideState } from './tidalTide'
import { ISLET, creekCarve, tidalHeight } from './tidalTerrain'
import { getThemeInteractable } from '../shared/themeInteractable'

const stateAt = (hour: number) =>
  updateTideState(createTideState(), { dayFraction: hour / 24, daylight: 0.8, fog: 0, rain: 0 })

/** 正交相机那样从斜上方往下打的一条射线，正好穿过 (x, y, z)。 */
function rayThrough(x: number, y: number, z: number) {
  const direction = new THREE.Vector3(-0.1, -0.8, -0.6).normalize()
  return new THREE.Ray(new THREE.Vector3(x, y, z).addScaledVector(direction, -200), direction)
}

describe('赶海候选点', () => {
  const spots = forageSpots()
  it('每种东西都有足够的候选点', () => {
    for (const entry of TIDE_BOOK)
      expect(spots.filter((s) => s.species === entry.id).length, entry.name).toBeGreaterThanOrEqual(
        4,
      )
  })
  it('都在地面上、不在潮沟里；潮池里的在小岛脚下', () => {
    for (const s of spots) {
      expect(s.y).toBeCloseTo(tidalHeight(s.x, s.z), 6)
      if (s.species !== 'mudskipper') expect(creekCarve(s.x, s.z)).toBeLessThan(0.05)
      if (s.species === 'anemone' || s.species === 'octopus')
        expect(Math.hypot(s.x - ISLET.x, s.z - ISLET.z)).toBeLessThan(ISLET.shelf + 3)
    }
  })
})

describe('跟着潮水出现', () => {
  it('满潮时一样都看不见，低潮时满地都是，最低潮才有小章鱼', () => {
    const foraging = createTidalForaging()
    foraging.update(stateAt(9), 1)
    expect(foraging.visibleItems()).toHaveLength(0)
    foraging.update(stateAt(15), 2)
    const low = foraging.visibleItems()
    expect(low.length).toBeGreaterThan(12)
    expect(new Set(low.map((i) => i.species)).size).toBeGreaterThanOrEqual(7)
    expect(low.some((i) => i.species === 'octopus')).toBe(true)
    // 涨回一半：小章鱼的潮池先被淹。
    foraging.update(stateAt(17.5), 3)
    expect(foraging.visibleItems().some((i) => i.species === 'octopus')).toBe(false)
    foraging.dispose()
  })
})

describe('点一下收下', () => {
  it('射线点中就能收；收过的不再能点；下一潮换一批', () => {
    const foraging = createTidalForaging()
    foraging.update(stateAt(15), 1)
    const [first] = foraging.visibleItems()
    expect(first).toBeDefined()
    const ray = rayThrough(first!.x, first!.y + 0.2, first!.z)
    expect(foraging.pick(ray)).toBe(first!.id)
    const find = foraging.collect(first!.id)
    expect(find?.entryId).toBe(first!.species)
    expect(foraging.pick(ray)).not.toBe(first!.id)
    expect(foraging.collect(first!.id)).toBeNull()
    // 点在空泥地上什么都不点中。
    expect(foraging.pick(rayThrough(-170, 3, -170))).toBeNull()
    // 过一个满潮再到低潮：新的一批，id 都换了。
    const before = new Set(foraging.visibleItems().map((i) => i.id))
    foraging.update(stateAt(21), 2)
    foraging.update(stateAt(24 + 3), 3)
    const after = foraging.visibleItems()
    expect(after.length).toBeGreaterThan(5)
    expect(after.some((i) => before.has(i.id))).toBe(false)
    foraging.dispose()
  })
})

describe('接入世界', () => {
  it('世界根上挂着可拾取接口，图鉴与任务指标前缀一致', () => {
    const world = TIDAL_FLATS_THEME.createWorld(TIDAL_FLATS_THEME.world)
    const interactable = getThemeInteractable(world.root)
    expect(interactable?.collectionId).toBe('tideflat')
    expect(interactable?.entries).toHaveLength(16)
    expect(interactable?.bookGroups?.length).toBe(4)
    const metrics = TIDAL_FLATS_THEME.missions.definitions.flatMap((m) =>
      m.objectives.map((o) => o.metric),
    )
    expect(metrics).toContain('tideflat:collected')
    expect(metrics).toContain('tideflat:species')
    world.dispose()
  })
})
