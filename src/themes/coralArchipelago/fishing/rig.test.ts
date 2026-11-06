import { describe, expect, it } from 'vitest'
import { ARCHIPELAGO_LAYOUT } from '../archipelagoGeometry'
import { freighterFits, freighterRoute } from '../blindBox/freighterRoute'
import { CHART_PIECES, FISH_SPECIES, groundUnlocked, pickSpecies } from './fishingRules'
import { groundSites, groundSpotCandidates } from './fishingGrounds'
import {
  RIG_COLUMNS,
  RIG_HALF_X,
  RIG_HALF_Z,
  RIG_HELIDECK,
  RIG_LAMPS,
  RIG_SCALE,
  rigBlocks,
  rigGeometry,
} from './rigGeometry'
import { FishingSpots, fishingSpotCandidates, seededRandom } from './fishingSpots'

describe('废弃钻井平台', () => {
  it('unlocks only with its three charts and gives the boat four reachable spots', () => {
    const charts = CHART_PIECES.filter((piece) => piece.ground === 'rig').map((piece) => piece.id)
    expect(charts).toHaveLength(3)
    expect(groundUnlocked('rig', new Set(charts.slice(0, 2)))).toBe(false)
    expect(groundUnlocked('rig', new Set(charts))).toBe(true)
    const site = groundSites(ARCHIPELAGO_LAYOUT).find((s) => s.ground.id === 'rig')!
    const spots = groundSpotCandidates(ARCHIPELAGO_LAYOUT).filter((s) => s.ground === 'rig')
    expect(spots).toHaveLength(4)
    expect(rigBlocks(site, site.x, site.z)).toBe(true)
    for (const spot of spots) expect(rigBlocks(site, spot.x, spot.z)).toBe(false)
    const geometry = rigGeometry(-7)
    geometry.computeBoundingBox()
    expect(geometry.boundingBox!.max.y).toBeGreaterThan(16)
    expect(geometry.getIndex()!.count / 3).toBeLessThan(9000)
    geometry.dispose()
  })
  it('keeps an active fishing spot at each open ground', () => {
    const spots = new FishingSpots(
      [...fishingSpotCandidates(ARCHIPELAGO_LAYOUT), ...groundSpotCandidates(ARCHIPELAGO_LAYOUT)],
      seededRandom(3),
    )
    spots.setGrounds(new Set(['wreck', 'glow', 'rig']), null)
    for (const ground of ['wreck', 'glow', 'rig'])
      expect(spots.active.some((spot) => spot.ground === ground)).toBe(true)
  })
  it('keeps the freighter route clear and limits the new fish to the rig', () => {
    const sites = groundSites(ARCHIPELAGO_LAYOUT)
    const route = freighterRoute(ARCHIPELAGO_LAYOUT, sites)
    for (let d = 0; d < route.length; d += 2)
      expect(freighterFits(ARCHIPELAGO_LAYOUT, sites, route.poseAt(d))).toBe(true)
    const fish = FISH_SPECIES.filter((s) => s.id.startsWith('rig-'))
    expect(fish).toHaveLength(7)
    for (const species of fish) {
      expect(Object.values(species.zones).every((w) => w === 0)).toBe(true)
      expect(species.grounds?.rig).toBeGreaterThan(0)
    }
    const caught = new Set<string>()
    for (let i = 0; i < 1000; i++)
      caught.add(
        pickSpecies(
          'open',
          false,
          (i + 0.5) / 1000,
          { night: false, rain: false },
          undefined,
          'rig',
        ).id,
      )
    for (const species of fish) expect(caught.has(species.id)).toBe(true)
  })
  it('is a modern semi-submersible: inset columns, a deck that overhangs them, a cantilevered helideck, lit at night', () => {
    // 柱子都收在甲板范围里面，不在四个角上；甲板（含露台）比柱子圈宽出一截。
    for (const [x, z] of RIG_COLUMNS) {
      expect(Math.abs(x)).toBeLessThan(RIG_HALF_X - 3 * RIG_SCALE)
      expect(Math.abs(z)).toBeLessThan(RIG_HALF_Z)
    }
    expect(RIG_COLUMNS.length).toBeGreaterThanOrEqual(6)
    const geometry = rigGeometry(-7)
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    expect(box.max.x).toBeGreaterThan(12 * RIG_SCALE)
    expect(box.min.x).toBeLessThan(-12 * RIG_SCALE)
    expect(box.max.y).toBeGreaterThan(22 * RIG_SCALE)
    // 比沉船（水面以上约 21 × 14、高 5）大得多的地标，但不庞大：塔高不超过 20。
    expect(box.max.y).toBeLessThan(20)
    // 颜色多：顶点色至少有十几种不同的颜色。
    const colors = geometry.getAttribute('color')
    const seen = new Set<string>()
    for (let i = 0; i < colors.count; i += 7)
      seen.add([colors.getX(i), colors.getY(i), colors.getZ(i)].map((c) => c.toFixed(2)).join(','))
    expect(seen.size).toBeGreaterThanOrEqual(15)
    expect(geometry.getIndex()!.count / 3).toBeGreaterThan(2500)
    geometry.dispose()
    // 停机坪挑在甲板外面：底下的水面船也不能进去，钓点却够得着。
    const site = { x: 0, z: 0 }
    expect(rigBlocks(site, RIG_HELIDECK.x, RIG_HELIDECK.z)).toBe(true)
    expect(rigBlocks(site, RIG_HELIDECK.x, RIG_HELIDECK.z + RIG_HELIDECK.radius - 0.5)).toBe(true)
    // 夜里的灯：障碍灯闪、火焰跳、窗和边灯常亮，颜色不止一种。
    expect(RIG_LAMPS.length).toBeGreaterThanOrEqual(25)
    expect(new Set(RIG_LAMPS.map((lamp) => lamp.kind))).toEqual(new Set(['steady', 'blink', 'flicker']))
    expect(new Set(RIG_LAMPS.map((lamp) => lamp.color)).size).toBeGreaterThanOrEqual(6)
  })
})
