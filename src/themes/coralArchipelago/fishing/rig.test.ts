import { describe, expect, it } from 'vitest'
import { ARCHIPELAGO_LAYOUT } from '../archipelagoGeometry'
import { freighterFits, freighterRoute } from '../blindBox/freighterRoute'
import { CHART_PIECES, FISH_SPECIES, groundUnlocked, pickSpecies } from './fishingRules'
import { groundSites, groundSpotCandidates } from './fishingGrounds'
import { rigBlocks, rigGeometry } from './rigGeometry'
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
    expect(geometry.getIndex()!.count / 3).toBeLessThan(5000)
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
    expect(fish).toHaveLength(5)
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
})
