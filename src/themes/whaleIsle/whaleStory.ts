import * as THREE from 'three'

import {
  type StoryHost,
  type StoryInput,
  type ThemeStory,
  type ThemeStoryView,
} from '../shared/themeStory'
import {
  BEATS,
  FLIGHT,
  FLIGHT_VIEW,
  ROUTES,
  WAKE_VIEW,
  isFlying,
  type WhaleController,
  type WhaleRoute,
} from './whaleDirector'
import { isleFootprints } from './whaleIsleLayout'
import { LOBES, grownCells, isleHeight, stageForStars } from './whaleIsleTerrain'
import { BLOWHOLE, EYE, bodyTop, bodyWidthAt, planToWorld, whalePoint } from './whaleShape'
import {
  FLIGHT_SCENE_END,
  ROUTE_INFO,
  WAKE_SCENE_END,
  WHALE_METRICS as M,
  balanceReward,
  bloomTips,
  flightCaption,
  isBalanced,
  nextJoyful,
  parkLean,
  routeInfo,
  routeTaste,
  wakeCaption,
  whaleMood,
} from './whaleVoyage'

/** 做完这一条，鲸就醒了（`whaleIsleMissions.ts` 里的 id）。 */
export const WAKE_MISSION = 'whale-isle-five-smiles'
/** 滩地升起来要几秒（与 `createWhaleIsleWorld` 的动画一致），之后才放开格子。 */
export const GROW_SECONDS = 9
/** 两片滩地之间至少隔多久。 */
const GROW_REST = 20
/** 一天里的几个时刻（0..1）。 */
const DAWN = 0.25,
  NOON = 0.5,
  MEMORY_TIME = 0.38,
  SUNSET = 0.71,
  LATE = 0.79
/** 岛尾的月牙石（背鳍）。 */
const STONE = { s: -49, n: -5 } as const

/** 剧情控制器：盯着经营现状，决定鲸什么时候做什么。 */
export function createWhaleStory(whale: WhaleController): ThemeStory {
  let host: StoryHost | null = null
  let visited: readonly { id: string; name: string }[] = []
  let metrics: Readonly<Record<string, number>> = {}
  let now = 0,
    dayLength = 600,
    stars = 0
  let route: WhaleRoute = 'none'
  /** 已经把航线的天气、客人口味用上的那一天。 */
  let appliedDay = -1
  let stage = 0,
    growing: { stage: number; until: number } | null = null
  let restUntil = 0
  let asking = false
  let sceneSkipped = false
  let joyful = false
  let memoryDay = -1,
    memory: { name: string; told: boolean } | null = null
  let tipsDay = -1
  let restored = false,
    /** 这次飞行有没有报过"落回海里"。 */
    landed = true
  let published = ''

  const metric = (key: string) => metrics[key] ?? 0
  const setMetric = (key: string, value: number) => {
    // 同一拍里后面的判断要立刻看到新值。
    metrics = { ...metrics, [key]: value }
    host?.setMetric(key, value)
  }
  const wokenAt = () => metric(M.wokenAt)
  const flyFrom = () => metric(M.flyFrom)
  const sinceFly = () => (flyFrom() > 0 ? now - flyFrom() : -1)

  const applyRoute = (next: WhaleRoute) => {
    route = next
    whale.setRoute(next)
    host?.setLongNight(next === 'star')
    host?.setVisitorTaste(routeTaste(next))
  }
  const holdWeather = (dayFraction: number, keep = false) => {
    const info = routeInfo(route)
    // 锁到第二天清晨问航向为止。
    if (info) host?.lockWeather(info.weather, ((1 - dayFraction + DAWN) % 1 || 1) * dayLength, keep)
  }

  const wake = (time: number) => {
    setMetric(M.wokenAt, Math.max(1, time))
    whale.wake(Math.max(1, time))
    sceneSkipped = false
    host?.normalSpeed()
    host?.shoot({ ...WAKE_VIEW, seconds: BEATS.headTop, hold: WAKE_SCENE_END - BEATS.headTop })
    host?.sound('whale-wake')
  }
  const fly = () => {
    if (isFlying(sinceFly()) || !wokenAt()) return
    setMetric(M.flyFrom, Math.max(1, now))
    setMetric(M.flights, metric(M.flights) + 1)
    whale.fly(Math.max(1, now))
    asking = false
    landed = false
    sceneSkipped = false
    host?.normalSpeed()
    host?.lockWeather('sunny', FLIGHT.end)
    host?.shoot({ ...FLIGHT_VIEW, seconds: 6, hold: FLIGHT_SCENE_END - 6 })
    host?.sound('whale-fly')
  }
  const choose = (id: WhaleRoute, dayFraction: number) => {
    const info = routeInfo(id)
    if (!info || stars < info.stars) return
    asking = false
    if (!metric(M.sailed(id))) {
      setMetric(M.sailed(id), 1)
      setMetric(M.routesSeen, ROUTE_INFO.filter((r) => metric(M.sailed(r.id))).length)
    }
    setMetric(M.route, ROUTES.indexOf(id))
    applyRoute(id)
    holdWeather(dayFraction)
    host?.message(info.setOff)
    host?.sound('whale-song')
    setMetric(M.voyages, metric(M.voyages) + 1)
  }

  const grow = (next: number) => {
    stage = next
    whale.grow(next)
    growing = { stage: next, until: now + GROW_SECONDS }
    const lobe = LOBES[next - 1]!
    const [x, z] = planToWorld(lobe.s, lobe.n)
    host?.shoot({ target: [x, 3, z], zoom: 2.1, seconds: 2.4, hold: GROW_SECONDS - 1 })
    host?.message('水退下去了……鲸把背又抬高了一点，新的滩地露出来了！')
    host?.sound('whale-grow')
  }

  let dayFraction = 0

  const view = (input: StoryInput, lean: number): ThemeStoryView => {
    const awake = wokenAt() > 0
    const sinceWake = now - wokenAt()
    const flight = sinceFly()
    const flying = isFlying(flight)
    const caption = sceneSkipped
      ? null
      : awake && sinceWake < WAKE_SCENE_END
        ? wakeCaption(sinceWake)
        : flight >= 0 && flight < FLIGHT_SCENE_END
          ? flightCaption(flight)
          : null
    const info = routeInfo(route)
    const count = input.facilities.length
    const balanced = isBalanced(count, lean)
    return {
      scene: caption === null ? null : { caption },
      choice: asking
        ? {
            title: route === 'none' ? '鲸在等你指方向' : '今天往哪儿游？',
            hint: route === 'none' ? '先选一条航线' : `不选就继续走${info?.name ?? ''}`,
            options: ROUTE_INFO.filter((r) => stars >= r.stars).map((r) => ({
              id: `route:${r.id}`,
              icon: r.icon,
              name: r.name,
              detail: r.detail,
              current: r.id === route,
            })),
          }
        : null,
      chips: !awake
        ? []
        : [
            flying
              ? { id: 'route', icon: '🌙', text: '夜航天上', title: '鲸正带着乐园在天上飞' }
              : {
                  id: 'route',
                  icon: info?.icon ?? '🧭',
                  text: info?.name ?? '等你指方向',
                  title: info?.detail ?? '还没有选航线',
                },
            joyful
              ? { id: 'mood', icon: '🐋', text: '它很高兴', title: '多喷几次水，小鲸也来找它玩' }
              : {
                  id: 'mood',
                  icon: '🐋',
                  text: '它很平静',
                  title: '客人开心、岛上干净，鲸就会高兴',
                },
            count < 4
              ? {
                  id: 'balance',
                  icon: '⚖️',
                  text: '还很轻',
                  title: '设施多一些以后，两头摆得匀，它游起来省力，每天傍晚会谢你',
                }
              : {
                  id: 'balance',
                  icon: '⚖️',
                  text: balanced ? '载得很稳' : lean > 0 ? '船头偏重' : '船尾偏重',
                  title: balanced
                    ? `傍晚会收到 ${balanceReward(count)} 金币的谢礼`
                    : '往另一头也建一些，它游起来更省力（不匀也不会受罚）',
                },
          ],
      actions:
        awake && metric(M.flights) > 0 && !flying ? [{ id: 'fly', label: '🌙 再飞一次' }] : [],
      music: !awake
        ? 'sleep'
        : flying
          ? 'fly'
          : route === 'fog' || route === 'star' || route === 'bloom'
            ? route
            : 'sail',
    }
  }

  const targets = (): { id: string; at: THREE.Vector3; radius: number }[] => {
    const acting = whale.acting()
    const [sx, sz] = planToWorld(STONE.s, STONE.n)
    const list = [
      {
        id: 'stone',
        at: new THREE.Vector3(sx, isleHeight(STONE.s, STONE.n) + 6, sz),
        radius: 10,
      },
    ]
    if (acting.awake < 0.9) return list
    list.push({
      id: 'blowhole',
      at: new THREE.Vector3(...whalePoint(BLOWHOLE.s, bodyTop(BLOWHOLE.s), 0, acting)),
      radius: 9,
    })
    const eye = new THREE.Vector3(...whalePoint(EYE.s, EYE.y, bodyWidthAt(EYE.s, EYE.y), acting))
    if (eye.y > acting.level - 1) list.push({ id: 'eye', at: eye, radius: 8 })
    return list
  }

  const story: ThemeStory = {
    start(next, context) {
      host = next
      visited = context.visitedThemes.filter(({ id }) => id !== 'whale-isle')
    },
    restore(input) {
      metrics = input.metrics
      stars = input.stars
      restored = true
      appliedDay = -1
      asking = false
      growing = null
      if (!wokenAt()) return
      whale.wake(wokenAt())
      sceneSkipped = true
      stage = stageForStars(stars)
      for (let k = 1; k <= stage; k++) host?.openCells(grownCells(k, isleFootprints()))
      if (stage) whale.grow(stage, true)
      applyRoute(ROUTES[metric(M.route)] ?? 'none')
      if (flyFrom()) whale.fly(flyFrom())
    },
    tick(input) {
      if (!host) return
      metrics = input.metrics
      now = input.time
      dayLength = input.dayLength
      stars = input.stars
      const day = Math.floor(now / dayLength)
      dayFraction = now / dayLength - day

      if (!wokenAt() && input.completedMissionIds.includes(WAKE_MISSION)) wake(now)
      // 开发面板能把钟往回拨：别让鲸因为"还没到苏醒那一刻"又睡过去。
      if (wokenAt() > now) {
        whale.sleep()
        setMetric(M.wokenAt, Math.max(1, now - WAKE_SCENE_END))
        whale.wake(wokenAt())
      }
      const lean = parkLean(input.facilities)
      const flying = isFlying(sinceFly())
      if (wokenAt() && now - wokenAt() > WAKE_SCENE_END) {
        const today = day + 1
        if (!landed && sinceFly() >= FLIGHT.touch) {
          landed = true
          host.message('哗——鲸带着大家落回海里了。天，正好亮了。')
          host.sound('whale-splash')
        }
        // —— 岛长大 ——
        if (growing && now >= growing.until) {
          host.openCells(grownCells(growing.stage, isleFootprints()))
          setMetric(M.stage, growing.stage)
          growing = null
          restUntil = now + GROW_REST
        }
        // 先请玩家选好第一条航线；一口气升了几星，也隔一会儿才长下一片。
        if (
          !growing &&
          !flying &&
          route !== 'none' &&
          now >= restUntil &&
          stage < stageForStars(stars)
        )
          grow(stage + 1)
        else if (!growing && metric(M.stage) !== stage) setMetric(M.stage, stage)

        // —— 航线：第一次随时问，之后每天清晨问一次 ——
        if (route !== 'none' && appliedDay !== today && !flying) {
          // 读档：只有天空本来就是这条航线的样子才续上，玩家用魔法换过的天气不去动它。
          if (restored || dayFraction >= DAWN) {
            holdWeather(dayFraction, restored)
            appliedDay = dayFraction >= DAWN ? today : appliedDay
            restored = false
          }
        }
        if (!flying && !growing) {
          if (route === 'none') asking = true
          else if (dayFraction >= DAWN && dayFraction < NOON && metric(M.askedDay) !== today) {
            asking = true
            setMetric(M.askedDay, today)
          }
        }
        if (asking && route !== 'none' && (dayFraction >= NOON || dayFraction < DAWN))
          asking = false

        // —— 花汛的小费、载得匀的谢礼 ——
        if (tipsDay !== today && dayFraction >= NOON && dayFraction < NOON + 0.05) {
          tipsDay = today
          if (route === 'bloom' && input.facilities.length) {
            const tips = bloomTips(input.facilities.length)
            host.grantCoins(tips)
            host.message(`花瓣落满甲板，客人们多给了 ${tips} 金币小费。`)
          }
        }
        if (
          dayFraction >= SUNSET &&
          metric(M.balanceDay) !== today &&
          isBalanced(input.facilities.length, lean)
        ) {
          const thanks = balanceReward(input.facilities.length)
          setMetric(M.balanceDay, today)
          host.grantCoins(thanks)
          host.message(`今天载得很稳，鲸游得省力，捎来 ${thanks} 金币的谢礼。`)
        }

        // —— 路过经营过的旧乐园 ——
        if (memoryDay !== today && dayFraction >= MEMORY_TIME && dayFraction < SUNSET && !flying) {
          memoryDay = today
          const past = visited.length ? visited[day % visited.length]! : null
          memory = past ? { name: past.name, told: false } : null
          whale.setMemory(past?.id ?? null)
        }
        const memoryX = whale.memoryX()
        if (memory && !memory.told && memoryX !== null && memoryX < 130) {
          memory.told = true
          host.message(`右舷那座小岛有点眼熟——是${memory.name}！那边的人在朝我们挥手。`)
          host.sound('whale-far')
        }

        // —— 五星之后的第一个傍晚 ——
        if (
          stars >= 5 &&
          route !== 'none' &&
          !metric(M.flights) &&
          !growing &&
          dayFraction >= SUNSET &&
          dayFraction < LATE
        )
          fly()
      }
      joyful = nextJoyful(joyful, whaleMood(input.happiness, input.cleanliness))
      whale.setMood({ joyful, lean: input.facilities.length < 4 ? 0 : lean })

      const next = view(input, lean)
      const key = JSON.stringify(next)
      if (key !== published) {
        published = key
        host.publish(next)
      }
    },
    pick(ray) {
      let best: string | null = null,
        nearest = Infinity
      const hit = new THREE.Vector3()
      for (const { id, at, radius } of targets()) {
        if (!ray.intersectSphere(new THREE.Sphere(at, radius), hit)) continue
        const distance = hit.distanceTo(ray.origin)
        if (distance < nearest) {
          nearest = distance
          best = id
        }
      }
      return best
    },
    touch(id) {
      if (id === 'stone') {
        whale.nudge()
        host?.sound('whale-stone')
        host?.message(
          wokenAt()
            ? '你拍了拍它的背鳍，它舒服地抖了抖。'
            : '这块石头……是温的。岛的另一头，水面咕噜噜冒了一串泡。',
        )
        setMetric(M.stone, metric(M.stone) + 1)
      } else if (id === 'blowhole') {
        whale.spout()
        host?.sound('whale-spout')
      } else if (id === 'eye') {
        whale.wink()
        host?.sound('whale-song')
      }
    },
    command(id) {
      if (id === 'fly') fly()
      else if (id === 'skip') {
        sceneSkipped = true
        host?.endShot()
      } else if (id === 'keep') {
        if (route !== 'none') asking = false
      } else if (id.startsWith('route:') && asking) choose(id.slice(6) as WhaleRoute, dayFraction)
    },
  }
  return story
}
