import { describe, expect, it } from 'vitest'
import type { FishingInput, FishingSnapshot } from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import { ARCHIPELAGO_LAYOUT, shoreDistance } from '../archipelagoGeometry'
import { archipelagoBerths, isArchipelagoNavigable } from '../archipelagoNavigation'
import {
  CHART_PIECES,
  DISCOVERIES,
  FISH_CATALOG,
  FISH_SPECIES,
  GROUNDS,
  ODDITIES,
  TREASURES,
  discoveryCollection,
  groundUnlocked,
  groundVisitId,
  pickSpecies,
  type FishSpecies,
} from './fishingRules'
import { groundSites, groundSpotCandidates } from './fishingGrounds'
import { FishingSession } from './fishingSession'
import { fishingSpotCandidates, seededRandom } from './fishingSpots'
import { treasureSpots } from './fishingTreasures'

const layout = ARCHIPELAGO_LAYOUT
const sites = groundSites(layout)
const FRAME = 1 / 60
const NONE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }
const DAY = { night: false, rain: false }
const NIGHT = { night: true, rain: false }
const bottle = ODDITIES.find((item) => item.id === 'drift-bottle')!

function harness(seed = 3) {
  const session = new FishingSession(
    [...fishingSpotCandidates(layout), ...groundSpotCandidates(layout)],
    seededRandom(seed),
  )
  session.treasureSpots = treasureSpots(layout)
  session.groundSites = sites
  session.mapIslands = layout.islands.map((island) => ({
    x: island.center[0],
    z: island.center[1],
    r: island.radius,
  }))
  const pose: BoatPose = { x: 0, z: 0, heading: 0, speed: 0 }
  const step = (input: Partial<FishingInput> = {}) => {
    session.update(FRAME, pose, { ...NONE, ...input })
    return session.snapshot()
  }
  const sailTo = (x: number, z: number) => {
    pose.x = x
    pose.z = z
    let snap: FishingSnapshot | null = null
    for (let i = 0; i < 5; i++) snap = step()
    return snap
  }
  const idsOf = (prefix: string) => DISCOVERIES.filter((d) => d.id.startsWith(prefix)).map((d) => d.id)
  return { session, pose, step, sailTo, idsOf }
}

describe('钓场的位置（规划 1.14.0 N1）', () => {
  it('finds every ground on open water, away from the islands and the berths, and apart from each other', () => {
    expect(sites.map((site) => site.ground.id)).toEqual(GROUNDS.map((ground) => ground.id))
    const berths = archipelagoBerths(layout)
    for (const { ground, x, z } of sites) {
      expect(isArchipelagoNavigable(layout, x, z), ground.id).toBe(true)
      for (const island of layout.islands) expect(shoreDistance(island, x, z)).toBeGreaterThan(20)
      for (const berth of berths) expect(Math.hypot(berth.x - x, berth.z - z)).toBeGreaterThan(20)
    }
    for (const a of sites)
      for (const b of sites)
        if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(45)
  })

  it('hides the wreck reef far from the main island, so finding it is a surprise', () => {
    const home = layout.islands.find((island) => island.id === 'build')!
    const wreck = sites.find((site) => site.ground.id === 'wreck')!
    expect(shoreDistance(home, wreck.x, wreck.z)).toBeGreaterThan(70)
    // 还在能开船到的范围里：钓场的钓点圈都在软边界（130）以内。
    expect(Math.hypot(wreck.x, wreck.z + 9) + 13.5).toBeLessThan(130)
    for (const candidate of groundSpotCandidates(layout).filter((c) => c.ground === 'wreck'))
      expect(Math.hypot(candidate.x, candidate.z + 9)).toBeLessThan(130)
  })

  it('puts the fishing spots in a ring around the centre, all on water the boat can reach', () => {
    const candidates = groundSpotCandidates(layout)
    expect(candidates).toHaveLength(GROUNDS.length * 4)
    for (const candidate of candidates) {
      expect(candidate.ground).toBeDefined()
      expect(isArchipelagoNavigable(layout, candidate.x, candidate.z)).toBe(true)
      const site = sites.find((item) => item.ground.id === candidate.ground)!
      expect(Math.hypot(candidate.x - site.x, candidate.z - site.z)).toBeLessThan(site.ground.radius)
    }
  })

  it('keeps every chart piece apart from the treasures and from each other', () => {
    const spots = treasureSpots(layout)
    expect(spots).toHaveLength(TREASURES.length + CHART_PIECES.length)
    for (const a of spots)
      for (const b of spots)
        if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.treasure.id}/${b.treasure.id}`).toBeGreaterThan(14)
  })
})

describe('钓场的鱼群', () => {
  it('draws the ordinary fish of the water when the ground has no fish of its own', () => {
    const ordinary = pickSpecies('open', false, 0.4, DAY)
    // 发光湾还没有独有的鱼（A2）：钓到的就是这片水原来的鱼。
    expect(pickSpecies('open', false, 0.4, DAY, undefined, 'glow').id).toBe(ordinary.id)
  })

  it('draws a ground-only fish `exclusiveChance` of the time, and only inside that ground', () => {
    const grouper: FishSpecies = {
      ...FISH_SPECIES[0]!,
      id: 'test-grouper',
      zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
      grounds: { glow: 3 },
    }
    ;(FISH_SPECIES as FishSpecies[]).push(grouper)
    try {
      const chance = GROUNDS.find((ground) => ground.id === 'glow')!.exclusiveChance
      let exclusive = 0
      const N = 4000
      for (let i = 0; i < N; i++)
        if (pickSpecies('open', false, (i + 0.5) / N, DAY, undefined, 'glow').id === 'test-grouper')
          exclusive++
      expect(exclusive / N).toBeCloseTo(chance, 1)
      // 别的钓场、普通水域里从来抽不到。
      for (let i = 0; i < 400; i++) {
        const roll = (i + 0.5) / 400
        expect(pickSpecies('open', false, roll, DAY).id).not.toBe('test-grouper')
        expect(pickSpecies('open', false, roll, DAY, undefined, 'wreck').id).not.toBe('test-grouper')
      }
      // 图鉴：独有的鱼放在自己钓场那一页，不落进某片水域。
      expect(FISH_CATALOG.zoneGuides?.['沉船礁']).toBeTruthy()
    } finally {
      ;(FISH_SPECIES as FishSpecies[]).pop()
    }
  })
})

describe('沉船礁的鱼群（规划 1.14.0 A1）', () => {
  const wreck = FISH_SPECIES.filter((species) => species.grounds?.wreck)

  it('has eight fish of its own: six fish and two jellyfish, two of them rare', () => {
    expect(wreck.map((s) => s.id).sort()).toEqual(
      ['angelfish', 'barracuda', 'boxfish', 'butterflyfish', 'grouper', 'moon-jelly', 'moray-eel', 'pink-jelly'].sort(),
    )
    expect(wreck.filter((s) => s.look.shape === 'jellyfish')).toHaveLength(2)
    expect(wreck.filter((s) => s.rarity === 'rare').map((s) => s.id).sort()).toEqual(['moray-eel', 'pink-jelly'])
  })

  it('only turns up in the ground, never in the four ordinary waters', () => {
    for (const species of wreck) {
      expect(Object.values(species.zones).every((weight) => weight === 0), species.id).toBe(true)
      expect(species.grounds!.wreck!).toBeGreaterThan(0)
    }
  })

  it('draws them 60% of the time in the ground, and every one of them shows up', () => {
    const N = 6000
    const seen = new Map<string, number>()
    for (let i = 0; i < N; i++) {
      const species = pickSpecies('open', false, (i + 0.5) / N, DAY, undefined, 'wreck')
      seen.set(species.id, (seen.get(species.id) ?? 0) + 1)
    }
    const own = wreck.reduce((sum, s) => sum + (seen.get(s.id) ?? 0), 0)
    expect(own / N).toBeCloseTo(0.6, 1)
    for (const species of wreck) expect(seen.get(species.id), species.id).toBeGreaterThan(0)
  })

  it('files them on their own book page with where to find them', () => {
    const page = FISH_CATALOG.pages.find((p) => p.label === '沉船礁')!
    expect(page.entries.map((entry) => entry.id).sort()).toEqual(wreck.map((s) => s.id).sort())
    for (const entry of page.entries) expect(entry.whereToFind).toBe('只在沉船礁')
    expect(FISH_CATALOG.pages.slice(-3).map((p) => p.label)).toEqual(['沉船礁', '发光湾', '废弃钻井平台'])
  })

  it('gives each a distinct body or shape, so the held fish are not all the same fish', () => {
    const bodies = wreck.map((s) => `${s.look.shape}:${s.look.body ?? ''}`)
    expect(new Set(bodies).size).toBe(wreck.length - 0 - (bodies.filter((b) => b.startsWith('jellyfish')).length - 1))
  })
})

describe('发光湾的鱼群（规划 1.14.0 A2）', () => {
  const glow = FISH_SPECIES.filter((species) => species.grounds?.glow)

  it('has six of its own (five jellyfish and a firefly squid), all night-only and all glowing', () => {
    // 内容扩充 4：从 4 种补到 6 种——警报水母、萤火鱿。
    expect(glow.map((s) => s.id).sort()).toEqual(
      [
        'alarm-jelly',
        'box-jellyfish',
        'glowing-bream',
        'comb-jelly',
        'crystal-jelly',
        'firefly-squid',
        'immortal-jelly',
        'noctiluca-jelly',
      ].sort(),
    )
    for (const species of glow) {
      expect(species.look.shape, species.id).toBe(
        species.id === 'firefly-squid' ? 'cuttlefish' : species.id === 'glowing-bream' ? 'fish' : 'jellyfish',
      )
      expect(species.condition, species.id).toBe('night')
      expect(species.glow, species.id).toMatch(/^#[0-9a-f]{6}$/)
      expect(Object.values(species.zones).every((weight) => weight === 0), species.id).toBe(true)
    }
    expect(glow.filter((s) => s.rarity === 'rare').map((s) => s.id).sort()).toEqual([
      'alarm-jelly',
      'box-jellyfish',
      'immortal-jelly',
    ])
    // 每种的光颜色不一样：夜里一眼分得出。
    expect(new Set(glow.map((s) => s.glow)).size).toBe(8)
  })

  it('draws them 70% of the time at night, and never by day', () => {
    const N = 6000
    let own = 0
    for (let i = 0; i < N; i++)
      if (pickSpecies('open', false, (i + 0.5) / N, NIGHT, undefined, 'glow').grounds?.glow) own++
    expect(own / N).toBeCloseTo(0.7, 1)
    for (let i = 0; i < 400; i++)
      expect(pickSpecies('open', false, (i + 0.5) / 400, DAY, undefined, 'glow').grounds).toBeUndefined()
  })

  it('files them on their own book page, marked night-only', () => {
    const page = FISH_CATALOG.pages.find((p) => p.label === '发光湾')!
    expect(page.entries).toHaveLength(8)
    for (const entry of page.entries) {
      expect(entry.whereToFind).toBe('只在发光湾（只在夜里）')
      expect(entry.conditionLabel).toBe('只在夜里')
      // 每种都有简介和钓法小贴士（内容扩充 4）。
      expect(entry.observation, entry.id).toBeTruthy()
      expect(entry.tip, entry.id).toBeTruthy()
    }
  })
})

describe('海图碎片与钓场开放', () => {
  it('reveals chart pieces only after every treasure is found, then unlocks a ground on the third piece', () => {
    const h = harness()
    const treasures = h.idsOf('')
      .filter((id) => !id.startsWith('chart-'))
    h.session.setTreasureProgress(1, [])
    expect(h.session.revealedTreasures[0]!.treasure.id).toBe(TREASURES[0]!.id)
    // 宝物都找到了，再捞到的瓶子才揭开碎片。
    h.session.setTreasureProgress(treasures.length + 1, treasures)
    expect(h.session.revealedTreasures.map((s) => s.treasure.id)).toEqual(['chart-wreck-1'])
    expect(h.session.unlockedGrounds).toHaveLength(0)
    const wreck = h.idsOf('chart-wreck')
    h.session.setTreasureProgress(treasures.length + 3, [...treasures, ...wreck.slice(0, 2)])
    expect(h.session.unlockedGrounds).toHaveLength(0)
    h.session.setTreasureProgress(treasures.length + 3, [...treasures, ...wreck])
    expect(h.session.unlockedGrounds.map((g) => g.id)).toEqual(['wreck'])
    // 发光湾的碎片要等沉船礁找齐才轮到。
    h.session.setTreasureProgress(treasures.length + 6, [...treasures, ...wreck])
    expect(h.session.revealedTreasures[0]!.treasure.id).toBe('chart-glow-1')
  })

  it('opens a bottle on a chart piece with a map that points at it', () => {
    const h = harness()
    const treasures = TREASURES.map((t) => t.id)
    h.session.setTreasureProgress(treasures.length, treasures)
    const spot = h.session.spots.active[0]!
    h.pose.x = spot.x + 3
    h.pose.z = spot.z
    ;(h.session as unknown as { phase: unknown }).phase = {
      kind: 'reeling',
      spot,
      landing: { x: spot.x, z: spot.z },
      species: bottle,
      perfect: false,
      strike: 'normal',
      progress: 0.999,
      tension: 0,
      run: 0,
      countering: false,
      struggleTimer: Infinity,
      assist: false,
      behavior: 'default',
      grace: 0,
      reversals: [],
      holdSeconds: 0,
      releaseSeconds: 0,
      clampSeconds: 0,
    }
    let snap = h.step({ action: true })
    for (let i = 0; i < 600 && snap?.phase === 'reeling'; i++) snap = h.step({ action: true })
    if (snap?.phase !== 'result') throw new Error('没收上来')
    const caught = snap.catch!
    expect(caught.note).toBe(CHART_PIECES[0]!.clue)
    const chart = caught.chart!
    expect(chart.islands).toHaveLength(layout.islands.length)
    expect(chart.emoji).toBe('🗺️')
    // 默认镜头：画面右是 (+x, +z)。目标点的画面坐标 = 世界坐标按画面方向投影。
    const target = h.session.treasureSpots.find((s) => s.treasure.id === 'chart-wreck-1')!
    expect(chart.target.x).toBeCloseTo((target.x + target.z) * Math.SQRT1_2, 5)
    expect(chart.target.y).toBeCloseTo((target.x - target.z) * Math.SQRT1_2, 5)
  })

  it('finds a chart piece like a treasure, and the third one lights up the ground', () => {
    const h = harness()
    const treasures = TREASURES.map((t) => t.id)
    const wreck = h.idsOf('chart-wreck')
    h.session.setTreasureProgress(30, [...treasures, ...wreck.slice(0, 2)])
    const last = h.session.treasureSpots.find((s) => s.treasure.id === wreck[2])!
    const found = h.sailTo(last.x + 1, last.z)
    expect(found).toMatchObject({ phase: 'found', treasureId: wreck[2] })
    expect(h.session.takeDiscoveries()).toEqual([wreck[2]])
    expect(h.session.unlockedGrounds.map((g) => g.id)).toEqual(['wreck'])
    expect(discoveryCollection(wreck[2]!)).toBe('charts')
    expect(discoveryCollection('golden-coconut')).toBe('treasures')
    expect(groundUnlocked('wreck', new Set(wreck))).toBe(true)
  })
})

describe('钓场开放后', () => {
  const unlockWreck = (h: ReturnType<typeof harness>) => {
    const done = [...TREASURES.map((t) => t.id), ...h.idsOf('chart-wreck')]
    h.session.setTreasureProgress(30, [...done, ...h.idsOf('chart-glow')])
    return done
  }

  it('puts a fishing spot in the ground as soon as it opens, and takes it away when it closes', () => {
    const h = harness()
    h.step()
    expect(h.session.spots.active.some((spot) => spot.ground)).toBe(false)
    unlockWreck(h)
    h.step()
    expect(h.session.spots.active.filter((spot) => spot.ground === 'wreck')).toHaveLength(1)
    // 发光湾白天不开放：夜里才有钓点。
    expect(h.session.spots.active.some((spot) => spot.ground === 'glow')).toBe(false)
    h.session.conditions = NIGHT
    h.step()
    expect(h.session.spots.active.some((spot) => spot.ground === 'glow')).toBe(true)
    h.session.conditions = DAY
    h.step()
    expect(h.session.spots.active.some((spot) => spot.ground === 'glow')).toBe(false)
    expect(h.session.spots.active).toHaveLength(5)
  })

  it('welcomes the boat the first time it arrives, once', () => {
    const h = harness()
    unlockWreck(h)
    const site = sites.find((item) => item.ground.id === 'wreck')!
    expect(h.session.guideTarget()).toMatchObject({ kind: 'ground', label: '沉船礁' })
    const arrived = h.sailTo(site.x, site.z)
    expect(arrived).toMatchObject({ phase: 'found', treasureId: groundVisitId('wreck'), name: '沉船礁' })
    expect(h.session.takeDiscoveries()).toEqual([groundVisitId('wreck')])
    expect(discoveryCollection(groundVisitId('wreck'))).toBe('charts')
    // 开走再回来不会再弹。
    h.pose.speed = 2
    h.step()
    h.pose.speed = 0
    h.sailTo(0, 0)
    h.session.takeDiscoveries()
    h.sailTo(site.x, site.z)
    expect(h.session.takeDiscoveries()).toEqual([])
    expect(h.session.guideTarget()).toMatchObject({ id: 'chart-rig-1' })
  })

  it('does not welcome the boat to the night ground in daylight', () => {
    const h = harness()
    unlockWreck(h)
    h.session.setTreasureProgress(30, [...DISCOVERIES.map((d) => d.id), groundVisitId('wreck')])
    const site = sites.find((item) => item.ground.id === 'glow')!
    expect(h.sailTo(site.x, site.z)?.phase).not.toBe('found')
    h.session.conditions = NIGHT
    expect(h.sailTo(site.x, site.z + 0.5)).toMatchObject({ phase: 'found', name: '发光湾' })
  })

  it('logs casts in a ground under the ground name', () => {
    const h = harness()
    unlockWreck(h)
    h.session.setTreasureProgress(30, [...DISCOVERIES.filter((d) => d.ground !== 'rig').map((d) => d.id), groundVisitId('wreck')])
    h.step()
    const spot = h.session.spots.active.find((s) => s.ground === 'wreck')!
    h.pose.x = spot.x + 3
    h.pose.z = spot.z
    h.step()
    h.step({ actionPressed: true })
    h.step({ actionPressed: true })
    h.step({ cancelPressed: true })
    expect(h.session.takeCastRecords().map((r) => r.zone)).toEqual(['wreck'])
  })
})

describe('指路（规划 1.14.0 N2）', () => {
  it('gives exactly one target at a time: the next thing the bottles revealed', () => {
    const h = harness()
    expect(h.session.guideTarget()).toBeNull()
    h.session.setTreasureProgress(2, [])
    const target = h.session.guideTarget()!
    expect(target).toMatchObject({ kind: 'treasure', id: TREASURES[0]!.id, emoji: TREASURES[0]!.emoji })
    const spot = h.session.treasureSpots.find((s) => s.treasure.id === target.id)!
    expect([target.x, target.z]).toEqual([spot.x, spot.z])
    h.session.setTreasureProgress(TREASURES.length + 1, TREASURES.map((t) => t.id))
    expect(h.session.guideTarget()).toMatchObject({ kind: 'chart', id: 'chart-wreck-1' })
  })
})

describe('图鉴「海图」页', () => {
  it('lists every piece and every ground, filed in their own collection and apart from the fish', () => {
    const charts = FISH_CATALOG.charts!
    expect(charts.entries).toHaveLength(CHART_PIECES.length + GROUNDS.length)
    expect(charts.entries.every((entry) => entry.collection === 'charts' && entry.kind === 'chart')).toBe(true)
    expect(new Set(charts.entries.map((entry) => entry.id)).size).toBe(charts.entries.length)
    for (const entry of charts.entries) expect(entry.id).toMatch(/^[a-z][a-z0-9-]{0,63}$/)
    // 不算进鱼的收集进度。
    const fishIds = new Set(FISH_CATALOG.pages.flatMap((page) => page.entries.map((entry) => entry.id)))
    for (const entry of charts.entries) expect(fishIds.has(entry.id)).toBe(false)
  })
})
