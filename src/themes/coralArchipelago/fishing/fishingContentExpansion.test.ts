import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  getBoatFishing,
  isKeepsakeShape,
  type FishingCatch,
  type FishingInput,
  type OddityShape,
} from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import { ARCHIPELAGO_LAYOUT } from '../archipelagoGeometry'
import {
  CHART_PIECES,
  FISHING_TUNING as T,
  FISH_CATALOG,
  FISH_SPECIES,
  GROUNDS,
  KEEPSAKES,
  ODDITIES,
  fishingTimeOfDay,
  pickSpecies,
  speciesActive,
  shinyLook,
  TREASURES,
  type FishSpecies,
} from './fishingRules'
import { FishingSession, pickKeepsake } from './fishingSession'
import { oddityGeometry } from './oddityModels'
import { SILHOUETTE_PROPORTIONS, createReefLife, silhouetteOf } from './reefLife'
import { groundSites } from './fishingGrounds'
import { fishingSpotCandidates, seededRandom } from './fishingSpots'
import { createCatchFish } from './fishModels'
import { dayFractionForLabel } from '../../../domain/weather/dayCycle'
import { summarizeSceneCost } from '../../../rendering/sceneCost'
import { CORAL_ARCHIPELAGO_THEME } from '../coralArchipelagoTheme'

/**
 * 内容扩充五项（规划 1.14.0 §18）：异色版、大小纪录、小收藏、发光湾补满、清晨 / 黄昏的鱼。
 */
const candidates = fishingSpotCandidates(ARCHIPELAGO_LAYOUT)
const FRAME = 1 / 60
const NONE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }

/** 直接从快收满的那一刻开始收线，按住并顶对方向，返回钓上来的东西。 */
function land(species: FishSpecies, seed: number): FishingCatch | null {
  const session = new FishingSession(candidates, seededRandom(seed))
  const spot = session.spots.active[0]!
  const pose: BoatPose = { x: spot.x + 3, z: spot.z, heading: 0, speed: 0 }
  ;(session as unknown as { phase: unknown }).phase = {
    kind: 'reeling',
    spot,
    landing: { x: spot.x, z: spot.z },
    species,
    perfect: false,
    strike: 'normal',
    progress: 0.98,
    tension: 0,
    run: 0,
    countering: false,
    struggleTimer: species.oddity ? Infinity : 5,
    assist: false,
    behavior: species.behavior ?? 'default',
    grace: 0,
    reversals: [],
    holdSeconds: 0,
    releaseSeconds: 0,
    clampSeconds: 0,
  }
  let snap = session.snapshot()
  for (let t = 0; t < 5 && snap?.phase === 'reeling'; t += FRAME) {
    session.update(FRAME, pose, { ...NONE, action: true, steer: (-snap.run || 0) as -1 | 0 | 1 })
    snap = session.snapshot()
  }
  return snap?.phase === 'result' ? snap.catch : null
}

describe('异色版（内容扩充 1）', () => {
  it('turns up about 3% of the time, and never for an oddity', () => {
    const clown = FISH_SPECIES.find((s) => s.id === 'clownfish')!
    let shiny = 0
    const tries = 4000
    for (let seed = 1; seed <= tries; seed++) {
      const fish = land(clown, seed)!
      expect(fish.speciesId).toBe('clownfish')
      if (fish.shiny) {
        shiny++
        expect(fish.look).toBe(shinyLook(clown.look))
        expect(fish.color).toBe(fish.look.color)
      } else expect(fish.look).toBe(clown.look)
    }
    expect(T.shinyChance).toBe(0.03)
    expect(shiny / tries).toBeGreaterThan(0.02)
    expect(shiny / tries).toBeLessThan(0.04)
    for (const oddity of ODDITIES)
      for (let seed = 1; seed <= 300; seed++) expect(land(oddity, seed)!.shiny).toBeUndefined()
  })

  it('only repaints: same shape, proportions, pattern and fins, a clearly different colour', () => {
    for (const species of FISH_SPECIES) {
      const shiny = shinyLook(species.look)
      expect(shiny).toBe(shinyLook(species.look))
      expect({ ...shiny, color: '', accent: '', tail: '' }).toEqual({
        ...species.look,
        color: '',
        accent: '',
        tail: '',
      })
      expect(shiny.color, species.id).not.toBe(species.look.color)
    }
    // 本来就是金黄色的鱼换成樱粉色，不然看不出是异色。
    const butterfly = FISH_SPECIES.find((s) => s.id === 'butterflyfish')!
    expect(shinyLook(butterfly.look).color).toBe('#f7a8cf')
    expect(shinyLook(FISH_SPECIES.find((s) => s.id === 'blue-tang')!.look).color).toBe('#f3c54a')
  })

  it('shows the shiny fish in hand on the very same mesh: no new material, no new faces', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const held = createCatchFish(ctx, 'Held catch')
    const clown = FISH_SPECIES.find((s) => s.id === 'clownfish')!
    held.show(clown.look)
    const visible = () =>
      held.group.children.filter((child) => child.visible) as THREE.InstancedMesh[]
    const [plain] = visible()
    const plainColor = Array.from(
      (plain!.geometry.getAttribute('aColor') as THREE.BufferAttribute).array.slice(0, 3),
    )
    const materials = new Set(held.group.children.map((child) => (child as THREE.Mesh).material))
    held.show(shinyLook(clown.look))
    const [shiny] = visible()
    expect(shiny).toBe(plain)
    expect(new Set(held.group.children.map((child) => (child as THREE.Mesh).material))).toEqual(
      materials,
    )
    const shinyColor = Array.from(
      (shiny!.geometry.getAttribute('aColor') as THREE.BufferAttribute).array.slice(0, 3),
    )
    expect(shinyColor).not.toEqual(plainColor)
    ctx.dispose()
  })

  it('gives every fish in the book a shiny look for its badge, and no oddity one', () => {
    for (const entry of FISH_CATALOG.pages.flatMap((page) => page.entries))
      expect(entry.shinyLook, entry.id).toBeDefined()
    for (const entry of FISH_CATALOG.extras!.entries) expect(entry.shinyLook).toBeUndefined()
    expect(FISH_CATALOG.shinyChance).toBe(T.shinyChance)
  })
})

describe('小收藏（内容扩充 3）', () => {
  const ZONES = ['shallow', 'reef', 'drop', 'open'] as const
  const NIGHT = { night: true, rain: false }
  const DAY = { night: false, rain: false }

  it('has ten keepsakes with their own ids that the cloud book accepts', () => {
    expect(KEEPSAKES).toHaveLength(10)
    const ids = KEEPSAKES.map((item) => item.id)
    const taken = new Set([...FISH_SPECIES, ...ODDITIES].map((s) => s.id))
    for (const id of ids) {
      expect(taken.has(id), id).toBe(false)
      // `collection_entries.entry_id` 的约束。
      expect(id).toMatch(/^[a-z][a-z0-9-]{0,63}$/)
    }
    expect(new Set(ids).size).toBe(ids.length)
    for (const item of KEEPSAKES) {
      expect(item.oddity).toBe(true)
      expect(item.keepsake).toBe(true)
      expect(isKeepsakeShape(item.look.shape), item.id).toBe(true)
      expect(item.sizeCm[0]).toBeGreaterThan(0)
    }
  })

  it('can bring up something in every water, and some only in deep water or one ground', () => {
    const found = (zone: (typeof ZONES)[number], conditions = DAY, ground?: 'wreck' | 'glow' | 'rig') => {
      const ids = new Set<string>()
      for (let i = 0; i < 2000; i++)
        ids.add(pickKeepsake(zone, (i + 0.5) / 2000, conditions, ground).id)
      return ids
    }
    for (const zone of ZONES) expect(found(zone).size, zone).toBeGreaterThanOrEqual(3)
    // 鹦鹉螺只在外海；海边的宝贝螺外海没有。
    expect(found('open').has('nautilus-shell')).toBe(true)
    expect(found('shallow').has('nautilus-shell')).toBe(false)
    expect(found('open').has('cowrie')).toBe(false)
    // 钓场独有的两件：只在那个钓场；夜光螺还要等天黑。
    for (const zone of ZONES) {
      expect(found(zone, NIGHT).has('wreck-coin')).toBe(false)
      expect(found(zone, NIGHT).has('glow-turban')).toBe(false)
    }
    expect(found('open', DAY, 'wreck').has('wreck-coin')).toBe(true)
    expect(found('open', NIGHT, 'glow').has('glow-turban')).toBe(true)
    expect(found('open', DAY, 'glow').has('glow-turban')).toBe(false)
    // 所有小收藏都捞得到。
    const all = new Set<string>()
    for (const zone of ZONES)
      for (const ground of [undefined, ...GROUNDS.map((g) => g.id)])
        for (const id of found(zone, NIGHT, ground)) all.add(id)
    expect(all).toEqual(new Set(KEEPSAKES.map((item) => item.id)))
  })

  it('takes 3% from the fish and leaves the oddities, and the drift bottles, where they were', () => {
    expect(T.keepsakeChance).toBe(0.03)
    expect(T.oddityChance).toBe(0.12)
  })

  it('reels in without a fight, files under keepsakes, never shiny, and leaves the spot full', () => {
    for (const item of KEEPSAKES) {
      const fish = land(item, 3)!
      expect(fish.collection).toBe('keepsakes')
      expect(fish.shiny).toBeUndefined()
      expect(fish.look).toBe(item.look)
    }
    const session = new FishingSession(candidates, seededRandom(1))
    const spot = session.spots.active[0]!
    const pose: BoatPose = { x: spot.x + 3, z: spot.z, heading: 0, speed: 0 }
    const before = spot.fishLeft
    ;(session as unknown as { phase: unknown }).phase = {
      kind: 'reeling',
      spot,
      landing: { x: spot.x, z: spot.z },
      species: KEEPSAKES[0]!,
      perfect: false,
      strike: 'normal',
      progress: 0,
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
    let peak = 0
    let snap = session.snapshot()
    for (let t = 0; t < 30 && snap?.phase === 'reeling'; t += FRAME) {
      expect(snap.run).toBe(0)
      peak = Math.max(peak, snap.tension)
      session.update(FRAME, pose, { ...NONE, action: true })
      snap = session.snapshot()
    }
    expect(snap?.phase === 'result' && snap.outcome).toBe('caught')
    expect(peak).toBeLessThan(0.5)
    expect(spot.fishLeft).toBe(before)
  })

  it('builds a small vertex-coloured model for each, big enough to see in the hand', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const held = createCatchFish(ctx, 'Held catch')
    const materials = new Set<unknown>()
    for (const item of KEEPSAKES) {
      const geometry = oddityGeometry(item.look.shape as OddityShape, item.look)
      const triangles = geometry.getAttribute('position').count / 3
      expect(triangles, item.id).toBeLessThan(500)
      expect(geometry.getAttribute('color')).toBeDefined()
      expect([...geometry.getAttribute('position').array].every(Number.isFinite)).toBe(true)
      geometry.computeBoundingBox()
      const size = geometry.boundingBox!.getSize(new THREE.Vector3())
      // 长约 0.6～0.8，和漂流瓶差不多：照实的几厘米在这个画幅里看不见。
      expect(Math.max(size.x, size.y, size.z), item.id).toBeGreaterThan(0.5)
      expect(Math.max(size.x, size.y, size.z), item.id).toBeLessThan(1.2)
      held.show(item.look)
      const shown = held.group.children.filter((child) => child.visible) as THREE.Mesh[]
      expect(shown.map((mesh) => mesh.name)).toEqual([`Held catch · ${item.look.shape}`])
      materials.add(shown[0]!.material)
    }
    // 全部共用怪东西那一种材质。
    expect(materials.size).toBe(1)
    // 同一种样子、不同颜色（绿 / 蓝海玻璃）是两块不同颜色的网格。
    const green = oddityGeometry(
      'sea-glass',
      KEEPSAKES.find((k) => k.id === 'green-sea-glass')!.look,
    )
    const blue = oddityGeometry('sea-glass', KEEPSAKES.find((k) => k.id === 'blue-sea-glass')!.look)
    expect(green.getAttribute('color').array[0]).not.toBe(blue.getAttribute('color').array[0])
    ctx.dispose()
  })

  it('files them on their own book page, apart from the fish', () => {
    const page = FISH_CATALOG.keepsakes!
    expect(page.label).toBe('小收藏')
    expect(page.entries.map((entry) => entry.id)).toEqual(KEEPSAKES.map((item) => item.id))
    for (const entry of page.entries) {
      expect(entry.collection).toBe('keepsakes')
      expect(entry.kind).toBe('keepsake')
      expect(entry.whereToFind).toBeTruthy()
    }
    const fishIds = new Set(FISH_CATALOG.pages.flatMap((p) => p.entries.map((entry) => entry.id)))
    for (const item of KEEPSAKES) expect(fishIds.has(item.id)).toBe(false)
    expect(page.entries.find((entry) => entry.id === 'wreck-coin')!.whereToFind).toBe('只在沉船礁')
    expect(page.entries.find((entry) => entry.id === 'glow-turban')!.whereToFind).toBe(
      '只在发光湾（只在夜里）',
    )
  })
})

/** 水下影子：这些形状自己就是一种影子（或就是普通鱼形），其余形状必须在剪影比例表里有一行。 */
const NATIVE_SILHOUETTE_SHAPES = new Set(['fish', 'ray', 'lamprey', 'garden-eel', 'jellyfish'])

describe('每种鱼在水下都有正确大小的影子（守新鱼）', () => {
  it('has a silhouette proportion row for every shape that is not a silhouette of its own', () => {
    for (const species of FISH_SPECIES) {
      if (!NATIVE_SILHOUETTE_SHAPES.has(species.look.shape))
        expect(SILHOUETTE_PROPORTIONS[species.look.shape], species.id).toBeDefined()
      expect(['fish', 'ray', 'lamprey', 'jellyfish']).toContain(silhouetteOf(species))
    }
  })
})

describe('发光湾补满（内容扩充 4）', () => {
  const NIGHT = { night: true, rain: false }
  const glowFish = FISH_SPECIES.filter((species) => species.grounds?.glow)

  it('has six of its own, with sensible sizes', () => {
    expect(glowFish).toHaveLength(8)
    const squid = glowFish.find((s) => s.id === 'firefly-squid')!
    expect(squid.sizeCm[0]).toBeGreaterThanOrEqual(4)
    expect(squid.sizeCm[1]).toBeLessThanOrEqual(10)
    const alarm = glowFish.find((s) => s.id === 'alarm-jelly')!
    expect(alarm.sizeCm[1]).toBeLessThanOrEqual(30)
    for (const species of glowFish) expect(species.sizeCm[0]).toBeLessThan(species.sizeCm[1])
  })

  it('hooks every one of them at night in the bay', () => {
    const ids = new Set<string>()
    for (let i = 0; i < 4000; i++)
      ids.add(pickSpecies('open', false, (i + 0.5) / 4000, NIGHT, undefined, 'glow').id)
    for (const species of glowFish) expect(ids.has(species.id), species.id).toBe(true)
  })

  it('swims all six round a bay spot at night, glowing', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const life = createReefLife(ctx, new THREE.Group(), ARCHIPELAGO_LAYOUT)
    const site = groundSites(ARCHIPELAGO_LAYOUT).find((s) => s.ground.id === 'glow')!
    const spot = { id: 600, x: site.x, z: site.z, zone: 'open' as const, ground: 'glow' as const }
    life.update(1, null, NIGHT, [spot])
    life.update(1.1, null, NIGHT, [spot])
    const shown = new Set(
      life.fish
        .filter((one) => !one.hidden && Math.hypot(one.x - spot.x, one.z - spot.z) < 8)
        .map((one) => one.species.id),
    )
    // A spot shows at most six fish; successive spots select across the full pool.
    for (let id = 601; id < 609; id++) {
      life.update(id - 599, null, NIGHT, [{ ...spot, id }])
      for (const one of life.fish.filter((fish) => !fish.hidden && Math.hypot(fish.x - spot.x, fish.z - spot.z) < 8)) shown.add(one.species.id)
    }
    for (const species of glowFish) expect(shown.has(species.id), species.id).toBe(true)
    const glow = life.group.children.find((mesh) =>
      mesh.name.includes('glow lights'),
    ) as THREE.InstancedMesh
    expect(glow.count).toBeGreaterThanOrEqual(6)
    ctx.dispose()
  })
})

describe('清晨、黄昏的鱼（内容扩充 5）', () => {
  const dawnFish = FISH_SPECIES.filter((s) => s.condition === 'dawn')
  const duskFish = FISH_SPECIES.filter((s) => s.condition === 'dusk')

  it('reads dawn and dusk from the clock, lined up with the time ruler', () => {
    // 把时间钉在「破晓」「清晨」就是清晨，「黄昏」「暮色」就是黄昏，其余都不是。
    expect(fishingTimeOfDay(dayFractionForLabel('破晓'))).toEqual({ dawn: true, dusk: false })
    expect(fishingTimeOfDay(dayFractionForLabel('清晨'))).toEqual({ dawn: true, dusk: false })
    expect(fishingTimeOfDay(dayFractionForLabel('黄昏'))).toEqual({ dawn: false, dusk: true })
    expect(fishingTimeOfDay(dayFractionForLabel('暮色'))).toEqual({ dawn: false, dusk: true })
    for (const label of ['上午', '正午', '下午', '深夜'] as const)
      expect(fishingTimeOfDay(dayFractionForLabel(label)), label).toEqual({
        dawn: false,
        dusk: false,
      })
    expect(fishingTimeOfDay(5.01 / 24).dawn).toBe(true)
    expect(fishingTimeOfDay(9 / 24).dawn).toBe(false)
    expect(fishingTimeOfDay(17.01 / 24).dusk).toBe(true)
    expect(fishingTimeOfDay(19.5 / 24).dusk).toBe(false)
    expect(fishingTimeOfDay(Number.NaN)).toEqual({ dawn: false, dusk: false })
  })

  it('adds five fish: two at dawn and three at dusk, each with its own look', () => {
    expect(dawnFish.map((s) => s.id).sort()).toEqual(['parrotfish', 'tarpon'])
    expect(duskFish.map((s) => s.id).sort()).toEqual(['eagle-ray', 'mackerel', 'red-snapper'])
    for (const species of [...dawnFish, ...duskFish]) {
      if (species.id !== 'red-snapper') expect(species.grounds, species.id).toBeUndefined()
      expect(species.tip, species.id).toBeTruthy()
      expect(species.observation, species.id).toBeTruthy()
      expect(species.sizeCm[0]).toBeLessThan(species.sizeCm[1])
    }
  })

  it('hooks them only at their time of day', () => {
    const caught = (
      zone: 'reef' | 'drop' | 'open',
      conditions: Parameters<typeof pickSpecies>[3],
    ) => {
      const ids = new Set<string>()
      for (let i = 0; i < 4000; i++)
        ids.add(pickSpecies(zone, false, (i + 0.5) / 4000, conditions).id)
      return ids
    }
    const noon = { night: false, rain: false, dawn: false, dusk: false }
    const dawn = { ...noon, dawn: true }
    const dusk = { ...noon, dusk: true }
    expect(caught('reef', noon).has('parrotfish')).toBe(false)
    expect(caught('reef', dawn).has('parrotfish')).toBe(true)
    expect(caught('reef', dusk).has('parrotfish')).toBe(false)
    expect(caught('open', dawn).has('tarpon')).toBe(true)
    expect(caught('drop', noon).has('red-snapper')).toBe(false)
    expect(caught('drop', dusk).has('red-snapper')).toBe(true)
    expect(caught('drop', dusk).has('mackerel')).toBe(true)
    expect(caught('drop', dusk).has('eagle-ray')).toBe(true)
    expect(caught('drop', dawn).has('mackerel')).toBe(false)
    // 不写清晨 / 黄昏（旧的调用）就当不是。
    for (const species of [...dawnFish, ...duskFish])
      expect(speciesActive(species, { night: true, rain: true })).toBe(false)
  })

  it('tells the child in the book: only at dawn / only at dusk', () => {
    const entries = FISH_CATALOG.pages.flatMap((page) => page.entries)
    for (const species of dawnFish) {
      const entry = entries.find((e) => e.id === species.id)!
      expect(entry.conditionLabel).toBe('只在清晨')
      expect(entry.whereToFind).toContain('（只在清晨）')
    }
    for (const species of duskFish) {
      const entry = entries.find((e) => e.id === species.id)!
      expect(entry.conditionLabel).toBe('只在黄昏')
      expect(entry.whereToFind).toContain('（只在黄昏）')
    }
  })

  it('swims them in the sea only at their time of day', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const life = createReefLife(ctx, new THREE.Group(), ARCHIPELAGO_LAYOUT)
    const drawnIds = () =>
      new Set(life.fish.filter((one) => !one.hidden).map((one) => one.species.id))
    // 有自己的鱼群（不是钓场独有、不跟钓点）。
    for (const species of [...dawnFish, ...duskFish])
      expect(drawnIds().has(species.id), species.id).toBe(true)
    const counted = (conditions: Parameters<typeof speciesActive>[1]) => {
      life.update(1, null, conditions)
      return life.group.children
        .filter((mesh) => !mesh.name.includes('glow lights'))
        .reduce((sum, mesh) => sum + (mesh as THREE.InstancedMesh).count, 0)
    }
    const noon = counted({ night: false, rain: false })
    const dawn = counted({ night: false, rain: false, dawn: true })
    const dusk = counted({ night: false, rain: false, dusk: true })
    const resident = (ids: FishSpecies[]) =>
      life.fish.filter((one) => !one.hidden && ids.includes(one.species)).length
    expect(dawn - noon).toBe(resident(dawnFish))
    expect(dusk - noon).toBe(resident(duskFish))
    ctx.dispose()
  })
})

describe('接进世界（内容扩充 5）', () => {
  it('reads dawn and dusk from the world clock, and stays inside the render budget with every new fish out', () => {
    const world = CORAL_ARCHIPELAGO_THEME.createWorld(CORAL_ARCHIPELAGO_THEME.world)
    const fishing = getBoatFishing(world.root) as unknown as FishingSession
    // 两个钓场都开着，夜里、下雨：发光湾的 6 种、沉船礁的鱼群都在。
    fishing.setTreasureProgress(
      30,
      [...TREASURES, ...CHART_PIECES].map((item) => item.id),
    )
    let clock = 0
    const at = (label: '清晨' | '暮色' | '正午', daylight: number) => {
      world.root.userData.worldAmbient = {
        dayFraction: dayFractionForLabel(label),
        daylight,
        fog: 0,
        rain: 1,
      }
      world.update((clock += 1))
      return { ...fishing.conditions }
    }
    expect(at('正午', 1)).toMatchObject({ dawn: false, dusk: false, night: false })
    expect(at('清晨', 0.5)).toMatchObject({ dawn: true, dusk: false })
    // 暮色：黄昏，而且已经算夜里（两种鱼都出来，是最热闹、也最费的一刻）。
    expect(at('暮色', 0.1)).toMatchObject({ dawn: false, dusk: true, night: true, rain: true })
    const cost = summarizeSceneCost(world.root)
    expect(cost.drawCalls).toBeLessThanOrEqual(120)
    expect(cost.triangles).toBeLessThanOrEqual(400_000)
    expect(cost.materials).toBeLessThanOrEqual(28)
    world.dispose()
  })
})
