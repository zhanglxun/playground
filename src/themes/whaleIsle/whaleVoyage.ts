import type { BaseWeather } from '../../domain/weather/Weather'
import type { FacilityDefinition } from '../../domain/facilities/Facility'
import type { VisitorTaste } from '../shared/themeStory'
import { BEATS, FLIGHT, type WhaleRoute } from './whaleDirector'
import { worldToPlan } from './whaleShape'

/**
 * 鲸屿"会随经营推进而发生的事"里能写成纯函数的部分：航线、平衡、心情、字幕。
 * 什么时候发生由 `whaleStory.ts` 决定。
 */

/** 进度全部记成任务指标（非负数），随存档保存，不加存档字段。 */
export const WHALE_METRICS = {
  /** 摸过月牙石几次。 */
  stone: 'whale:stone',
  /** 苏醒的时刻（游戏内累计秒）；0 = 还没醒。 */
  wokenAt: 'whale:woken-at',
  /** 当前航线在 `ROUTES` 里的序号。 */
  route: 'whale:route',
  /** 上一次问航向是第几天（从 1 数）。 */
  askedDay: 'whale:asked-day',
  /** 选过几次航线、走过几条不同的航线。 */
  voyages: 'whale:voyages',
  routesSeen: 'whale:routes-seen',
  sailed: (route: WhaleRoute) => `whale:sailed:${route}`,
  /** 岛长出了几片滩地。 */
  stage: 'whale:stage',
  /** 飞过几次、最近一次从哪一刻起飞。 */
  flights: 'whale:flights',
  flyFrom: 'whale:fly-from',
  /** 上一次发"载得匀"小费是第几天。 */
  balanceDay: 'whale:balance-day',
} as const

export type VoyageRoute = Exclude<WhaleRoute, 'none'>
export interface RouteInfo {
  id: VoyageRoute
  icon: string
  name: string
  detail: string
  /** 启航时的提示。 */
  setOff: string
  weather: BaseWeather
  /** 需要几星才开放。 */
  stars: number
}

export const ROUTE_INFO: readonly RouteInfo[] = [
  {
    id: 'warm',
    icon: '🏝️',
    name: '暖流',
    detail: '晴天，经过沙洲和海龟。客人爱玩水、爱吃冰。',
    setOff: '鲸顺着暖流游去，前面有长着椰树的沙洲。',
    weather: 'sunny',
    stars: 0,
  },
  {
    id: 'fog',
    icon: '🌫️',
    name: '雾海',
    detail: '整天有雾，穿过一根根石柱。客人爱喝茶、看风景、坐着歇。',
    setOff: '雾慢慢围上来，石柱从旁边一根根过去。',
    weather: 'fog',
    stars: 0,
  },
  {
    id: 'star',
    icon: '✨',
    name: '星海',
    detail: '天黑得早，海面自己会发光。客人爱往高处去。',
    setOff: '今天天会黑得早一些，海里的光也会亮起来。',
    weather: 'sunny',
    stars: 0,
  },
  {
    id: 'bloom',
    icon: '🌸',
    name: '花汛',
    detail: '一路樱花岛，花瓣飘满甲板。客人心情好，中午多给小费。',
    setOff: '风里有花瓣——花汛来了。',
    weather: 'sunny',
    stars: 4,
  },
]
export const routeInfo = (route: WhaleRoute): RouteInfo | undefined =>
  ROUTE_INFO.find(({ id }) => id === route)

const LIKES: Record<VoyageRoute, (d: FacilityDefinition) => boolean> = {
  warm: (d) => Boolean(d.waterfront) || ['water-ride', 'ice-cream-shop'].includes(d.type),
  fog: (d) =>
    [
      'harbour-cafe',
      'bench',
      'clock-tower',
      'cottage-cluster',
      'oasis-rest-stop',
      'observation-tower',
    ].includes(d.type),
  star: (d) =>
    ['ferris-wheel', 'observation-tower', 'hot-air-balloon', 'drop-tower'].includes(d.type),
  bloom: (d) => d.scenery > 5 || d.category === 'shop',
}
/** 每条航线上客人更爱去哪儿。量级和"孩子偏爱木马"相当：看得出，但压不过饿和累。 */
export function routeTaste(route: WhaleRoute): VisitorTaste | null {
  if (route === 'none') return null
  return (definition) => (LIKES[route](definition) ? 18 : 0)
}

/** 花汛中午的小费。 */
export const bloomTips = (facilities: number): number => Math.min(240, 60 + facilities * 12)

/** 东西摆在船头还是船尾：按占地格数加权，-1（船尾）..+1（船头）。 */
export function parkLean(facilities: readonly { x: number; z: number; cells: number }[]): number {
  let weight = 0,
    moment = 0
  for (const { x, z, cells } of facilities) {
    weight += cells
    moment += cells * worldToPlan(x, z)[0]
  }
  if (!weight) return 0
  // 可建地在 s ≈ -60..60：重心偏出 30 就算完全压在一头。
  return Math.max(-1, Math.min(1, moment / weight / 30))
}
export const BALANCE_MIN = 4
export const isBalanced = (count: number, lean: number): boolean =>
  count >= BALANCE_MIN && Math.abs(lean) < 0.3
export const balanceReward = (count: number): number => Math.min(160, 40 + count * 8)

/** 鲸的心情 0..100：客人开不开心为主，岛上干不干净为辅。 */
export const whaleMood = (happiness: number | null, cleanliness: number): number =>
  0.7 * (happiness ?? 60) + 0.3 * cleanliness
/** 高兴与平静之间留一段缓冲，不会来回跳。 */
export const nextJoyful = (was: boolean, mood: number): boolean => mood >= (was ? 74 : 80)

type Line = readonly [from: number, text: string]
const lineAt = (lines: readonly Line[], t: number): string => {
  let text = ''
  for (const [from, line] of lines) if (t >= from) text = line
  return text
}
export const WAKE_SCENE_END = BEATS.cruise + 2
export const wakeCaption = (t: number): string =>
  lineAt(
    [
      [0, '……岛，动了一下。'],
      [BEATS.eyeOpen + 1.2, '海面在发抖。岛的那一头，有什么睁开了眼睛。'],
      [BEATS.headTop, '原来大家一直住在一头鲸的背上。'],
      [BEATS.tailRise + 1.4, '它睡了很久很久，是被客人们的笑声叫醒的。'],
      [BEATS.sail, '它说：坐稳，我们出发。'],
    ],
    t,
  )
/** 飞天开场占用镜头多久；之后镜头和界面都还给玩家，飞行继续到天亮。 */
export const FLIGHT_SCENE_END = FLIGHT.aloft + 5
export const flightCaption = (t: number): string =>
  lineAt(
    [
      [0, '鲸深深吸了一口气。'],
      [4, '尾巴高高举起来——'],
      [FLIGHT.leap, ''],
      [FLIGHT.leap + 4, '海，落下去了。'],
      [FLIGHT.leap + 12, '它带着整座乐园，飞了起来。'],
      [FLIGHT.aloft - 2, '今晚的客人，会记得一辈子。'],
    ],
    t,
  )
