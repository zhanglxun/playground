import { describe, expect, it, vi } from 'vitest'

import { MapGrid } from '../../domain/world/MapGrid'
import type { FacilityDefinition } from '../../domain/facilities/Facility'
import type { StoryHost, StoryInput, ThemeStoryView } from '../shared/themeStory'
import { FLIGHT, ROUTES, whaleActing, type WhaleController } from './whaleDirector'
import { isleFootprints } from './whaleIsleLayout'
import { WHALE_ISLE_FACILITY_CATALOG } from './whaleIsleFacilities'
import { WHALE_ISLE_THEME } from './whaleIsleTheme'
import { GROUND_Y, MAX_STAGE, cellCentre, grownCells, isleHeightAt } from './whaleIsleTerrain'
import { planToWorld } from './whaleShape'
import { GROW_SECONDS, WAKE_MISSION, createWhaleStory } from './whaleStory'
import {
  WAKE_SCENE_END,
  WHALE_METRICS,
  isBalanced,
  nextJoyful,
  parkLean,
  routeTaste,
} from './whaleVoyage'

const DAY = 600

function harness() {
  const metrics: Record<string, number> = {}
  let view: ThemeStoryView | null = null
  let acting = whaleActing(0)
  const whale = {
    wake: vi.fn(),
    sleep: vi.fn(),
    acting: () => acting,
    spout: vi.fn(),
    wink: vi.fn(),
    nudge: vi.fn(),
    fly: vi.fn(),
    grow: vi.fn(),
    setRoute: vi.fn(),
    setMood: vi.fn(),
    setMemory: vi.fn(),
    memoryX: () => null as number | null,
  } satisfies WhaleController
  const host = {
    setMetric: vi.fn((metric: string, value: number) => {
      metrics[metric] = value
    }),
    message: vi.fn(),
    grantCoins: vi.fn(),
    lockWeather: vi.fn(),
    setLongNight: vi.fn(),
    openCells: vi.fn(),
    setVisitorTaste: vi.fn(),
    shoot: vi.fn(),
    endShot: vi.fn(),
    normalSpeed: vi.fn(),
    publish: vi.fn((next: ThemeStoryView | null) => {
      view = next
    }),
    sound: vi.fn(),
  } satisfies StoryHost
  const story = createWhaleStory(whale)
  story.start(host, {
    visitedThemes: [
      { id: 'whale-isle', name: '鲸屿' },
      { id: 'paris', name: '巴黎' },
    ],
  })
  const state: Omit<StoryInput, 'metrics' | 'time'> = {
    dayLength: DAY,
    completedMissionIds: [],
    stars: 0,
    happiness: 75,
    cleanliness: 80,
    facilities: [],
  }
  return {
    metrics,
    whale,
    host,
    story,
    state,
    view: () => view!,
    setActing: (next: typeof acting) => (acting = next),
    /** 从 `from` 走到 `to`，每半秒一拍。 */
    run(from: number, to: number) {
      for (let time = from; time <= to; time += 0.5) story.tick({ ...state, metrics, time })
    },
  }
}

/** 已经醒了、选好航线的一局。 */
function sailing(route: (typeof ROUTES)[number] = 'warm', stars = 1) {
  const h = harness()
  h.metrics[WHALE_METRICS.wokenAt] = 10
  h.metrics[WHALE_METRICS.route] = ROUTES.indexOf(route)
  h.state.completedMissionIds = [WAKE_MISSION]
  h.state.stars = stars
  h.story.restore({ metrics: h.metrics, stars, completedMissionIds: [WAKE_MISSION] })
  return h
}

describe('鲸屿剧情', () => {
  it('任务没做完不醒；做完那一刻叫醒、拉镜头、收起界面放字幕，之后请玩家选航线', () => {
    const h = harness()
    h.run(230, 260)
    expect(h.whale.wake).not.toHaveBeenCalled()
    expect(h.view().music).toBe('sleep')
    expect(h.view().chips).toHaveLength(0)

    h.state.completedMissionIds = [WAKE_MISSION]
    h.run(260.5, 265)
    expect(h.whale.wake).toHaveBeenCalledWith(260.5)
    expect(h.host.normalSpeed).toHaveBeenCalled()
    expect(h.host.shoot).toHaveBeenCalledTimes(1)
    expect(h.view().scene?.caption).toBeTruthy()

    h.run(265.5, 262 + WAKE_SCENE_END)
    expect(h.view().scene).toBeNull()
    expect(h.view().choice?.options.map(({ id }) => id)).toEqual([
      'route:warm',
      'route:fog',
      'route:star',
    ])
    // 第一次必须选；说"保持航向"没有意义。
    h.story.command('keep')
    h.run(300, 301)
    expect(h.view().choice).not.toBeNull()

    h.story.command('route:fog')
    h.run(301.5, 303)
    expect(h.view().choice).toBeNull()
    expect(h.view().music).toBe('fog')
    expect(h.metrics[WHALE_METRICS.voyages]).toBe(1)
    expect(h.metrics[WHALE_METRICS.routesSeen]).toBe(1)
    expect(h.host.lockWeather).toHaveBeenCalledWith('fog', expect.any(Number), false)
  })

  it('每天清晨问一次航向；不理它到中午自己收起，沿用原来的航线', () => {
    const h = sailing('star')
    h.run(DAY + 100, DAY + 149)
    expect(h.view().choice).toBeNull()
    h.run(DAY + 150, DAY + 200)
    expect(h.view().choice?.options.find(({ current }) => current)?.id).toBe('route:star')
    h.run(DAY + 200, DAY + 310)
    expect(h.view().choice).toBeNull()
    h.run(DAY + 310, DAY + 590)
    expect(h.view().choice).toBeNull()
    h.run(2 * DAY + 150, 2 * DAY + 151)
    expect(h.view().choice).not.toBeNull()
    h.story.command('keep')
    h.run(2 * DAY + 152, 2 * DAY + 160)
    expect(h.view().choice).toBeNull()
  })

  it('花汛四星才开放，没到就算发来命令也不走', () => {
    const h = sailing('warm', 3)
    h.run(DAY + 150, DAY + 151)
    h.story.command('route:bloom')
    expect(h.metrics[WHALE_METRICS.route]).toBe(ROUTES.indexOf('warm'))
    h.state.stars = 4
    h.run(DAY + 151, DAY + 152)
    h.story.command('route:bloom')
    expect(h.metrics[WHALE_METRICS.route]).toBe(ROUTES.indexOf('bloom'))
  })

  it('升星后岛一片一片长：先升起来，再放开格子', () => {
    const h = sailing('warm', 1)
    h.run(DAY + 100, DAY + 110)
    expect(h.whale.grow).not.toHaveBeenCalled()
    h.state.stars = 3
    h.run(DAY + 110.5, DAY + 112)
    expect(h.whale.grow).toHaveBeenLastCalledWith(1)
    expect(h.host.openCells).not.toHaveBeenCalled()
    h.run(DAY + 112.5, DAY + 145 + 2 * GROW_SECONDS)
    expect(h.whale.grow).toHaveBeenLastCalledWith(2)
    expect(h.host.openCells).toHaveBeenCalledTimes(2)
    expect(h.metrics[WHALE_METRICS.stage]).toBe(2)
  })

  it('读档：先放开长出来的地，滩地直接在位，不重演苏醒', () => {
    const h = sailing('warm', 4)
    expect(h.host.openCells).toHaveBeenCalledTimes(3)
    expect(h.whale.grow).toHaveBeenCalledWith(3, true)
    h.run(100, 105)
    expect(h.host.shoot).not.toHaveBeenCalled()
    expect(h.view().scene).toBeNull()
    // 天空不是这条航线的样子（玩家用魔法换过）就不去动它。
    expect(h.host.lockWeather).toHaveBeenCalledWith('sunny', expect.any(Number), true)
  })

  it('五星后的第一个傍晚起飞一次；之后靠按钮重看', () => {
    const h = sailing('warm', 5)
    h.run(DAY + 160, DAY + 420)
    expect(h.whale.fly).not.toHaveBeenCalled()
    h.run(DAY + 420, DAY + 440)
    expect(h.whale.fly).toHaveBeenCalledTimes(1)
    expect(h.view().music).toBe('fly')
    expect(h.view().scene).not.toBeNull()
    h.run(DAY + 440, DAY + 440 + FLIGHT.end)
    expect(h.view().actions.map(({ id }) => id)).toEqual(['fly'])
    h.run(2 * DAY + 160, 2 * DAY + 470)
    expect(h.whale.fly).toHaveBeenCalledTimes(1)
    h.story.command('fly')
    expect(h.metrics[WHALE_METRICS.flights]).toBe(2)
  })

  it('载得匀：四座以上且重心居中，傍晚谢一次；不匀不罚', () => {
    const at = (s: number) => {
      const [x, z] = planToWorld(s, 6)
      return { x, z, cells: 9 }
    }
    const h = sailing()
    h.state.facilities = [at(-40), at(-20), at(20), at(40)]
    h.run(DAY + 420, DAY + 480)
    expect(h.host.grantCoins).toHaveBeenCalledTimes(1)
    h.state.facilities = [at(50), at(40), at(45), at(40)]
    h.run(2 * DAY + 420, 2 * DAY + 480)
    expect(h.host.grantCoins).toHaveBeenCalledTimes(1)
    expect(h.whale.setMood).toHaveBeenLastCalledWith({ joyful: false, lean: 1 })
    expect(parkLean([])).toBe(0)
    expect(isBalanced(3, 0)).toBe(false)
  })

  it('经营过别的主题才会路过旧乐园，不会路过自己', () => {
    const h = sailing()
    h.run(DAY + 230, DAY + 240)
    expect(h.whale.setMemory).toHaveBeenCalledWith('paris')
  })

  it('摸月牙石计数；鲸睡着时点不到眼睛和喷水孔', () => {
    const h = harness()
    h.run(230, 231)
    h.story.touch('stone')
    expect(h.metrics[WHALE_METRICS.stone]).toBe(1)
    expect(h.whale.nudge).toHaveBeenCalled()
    expect(whaleActing(0, 12, { nudgeAt: 10 }).spoutAge).toBeCloseTo(0.8)
    expect(whaleActing(0, 12, { nudgeAt: 10 }).awake).toBe(0)
  })

  it('开发面板把钟往回拨，鲸不会又睡过去', () => {
    const h = sailing()
    h.metrics[WHALE_METRICS.wokenAt] = 500
    h.run(300, 301)
    expect(h.metrics[WHALE_METRICS.wokenAt]).toBeLessThan(300)
  })
})

describe('鲸屿的航线、心情与新地', () => {
  it('每条航线都有客人偏爱的设施，沉睡时没有', () => {
    const definitions = Object.values(WHALE_ISLE_FACILITY_CATALOG.definitions)
    for (const route of ROUTES) {
      const taste = routeTaste(route)
      if (route === 'none') {
        expect(taste).toBeNull()
        continue
      }
      const liked = definitions.filter((d: FacilityDefinition) => taste!(d, 'family') > 0)
      expect(liked.length, route).toBeGreaterThan(1)
      expect(liked.length, route).toBeLessThan(definitions.length)
    }
  })

  it('心情有缓冲，不会来回跳', () => {
    expect(nextJoyful(false, 78)).toBe(false)
    expect(nextJoyful(false, 81)).toBe(true)
    expect(nextJoyful(true, 78)).toBe(true)
    expect(nextJoyful(true, 70)).toBe(false)
  })

  it('长出来的格子开局不可建、放开后可建，且地面正好在建造高度上', () => {
    const grid = new MapGrid(WHALE_ISLE_THEME.world.mapGrid)
    for (let stage = 1; stage <= MAX_STAGE; stage++) {
      const cells = grownCells(stage, isleFootprints())
      expect(cells.length).toBeGreaterThan(80)
      for (const { x, y } of cells) {
        expect(grid.isBuildable({ x, y })).toBe(false)
        expect(isleHeightAt(...cellCentre(x, y), stage)).toBeCloseTo(GROUND_Y, 2)
        // 后面几片长出来时，这一格不能再被抬高或淹掉。
        expect(isleHeightAt(...cellCentre(x, y), MAX_STAGE)).toBeCloseTo(GROUND_Y, 2)
      }
      expect(grid.openCells(cells)).toBe(cells.length)
      expect(grid.openCells(cells)).toBe(0)
      expect(cells.every((cell) => grid.isBuildable(cell))).toBe(true)
    }
  })
})
