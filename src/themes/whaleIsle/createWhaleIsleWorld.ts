import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { readWorldAmbient } from '../shared/softMist'
import { attachThemeStory } from '../shared/themeStory'
import { createWhaleBody } from './whaleBody'
import { createWhaleCalf } from './whaleCalf'
import {
  attachWhaleController,
  whaleActing,
  type WhaleActing,
  type WhaleController,
  type WhaleCues,
  type WhaleRoute,
} from './whaleDirector'
import { createWhaleGulls } from './whaleGulls'
import { createIsleGround } from './whaleIsleGround'
import { createIsleScenery } from './whaleIsleScenery'
import { createWhalePassing } from './whalePassing'
import { createWhaleSea } from './whaleSea'
import { createWhaleSky } from './whaleSky'
import { createWhaleSpray } from './whaleSpray'
import { GROW_SECONDS, createWhaleStory } from './whaleStory'

/**
 * 鲸屿的世界。
 *
 * 岛（地面、村子、玩家建的一切）永远不动；动的是鲸的头尾、海水和路过的礁岛——飞天时也是
 * 海往下沉，不是岛往上升。所有动作每帧从同一个 `whaleActing()` 取数。
 * 设计稿：`docs/design/specs/鲸屿-场景设计.md`。
 */
export function createWhaleIsleWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '鲸屿'
  const sea = createWhaleSea()
  const body = createWhaleBody()
  const ground = createIsleGround()
  const scenery = createIsleScenery(definition)
  const spray = createWhaleSpray()
  const gulls = createWhaleGulls()
  const passing = createWhalePassing()
  const sky = createWhaleSky()
  const calf = createWhaleCalf()
  root.add(
    sea.group,
    body.group,
    ground.mesh,
    scenery.group,
    spray.points,
    gulls.mesh,
    passing.group,
    sky.group,
    calf.mesh,
  )

  let wokenAt: number | null = null
  let now = 0
  let acting: WhaleActing = whaleActing(0)
  const cues: WhaleCues = {}
  let route: WhaleRoute = 'none'
  /** 慢慢变的量：星海的水光、花瓣、小鲸在不在。 */
  let glow = 0,
    petals = 0,
    calfHere = 0
  let growth = 0,
    stage = 0,
    growFrom = 0,
    growAt: number | null = null

  const showGrowth = (value: number) => {
    growth = value
    ground.setGrowth(value)
    sea.setGrowth(value)
    scenery.setGrowth(value)
    sky.setGrowth(value)
  }
  const controller: WhaleController = {
    wake: (time) => {
      wokenAt ??= time
    },
    sleep: () => {
      wokenAt = null
      cues.flyAt = null
    },
    acting: () => acting,
    spout: () => {
      cues.spoutAt = now
    },
    wink: () => {
      cues.winkAt = now
    },
    nudge: () => {
      cues.nudgeAt = now
    },
    fly: (time) => {
      cues.flyAt = time
    },
    grow: (next, instant) => {
      if (next === stage && !instant) return
      stage = next
      growFrom = growth
      growAt = instant ? null : now
      if (instant) showGrowth(next)
    },
    setRoute: (next) => {
      route = next
      passing.setRoute(next)
    },
    setMood: ({ joyful, lean }) => {
      cues.joyful = joyful
      cues.lean = lean
    },
    setMemory: passing.setMemory,
    memoryX: passing.memoryX,
  }
  attachWhaleController(root, controller)
  attachThemeStory(root, createWhaleStory(controller))

  let disposed = false
  const runtime: WorldRuntime = {
    root,
    update(time) {
      if (disposed || !Number.isFinite(time)) return
      const delta = THREE.MathUtils.clamp(time - now, 0, 0.25)
      now = time
      if (growAt !== null) {
        const k = THREE.MathUtils.clamp((now - growAt) / GROW_SECONDS, 0, 1)
        showGrowth(growFrom + (stage - growFrom) * THREE.MathUtils.smootherstep(k, 0, 1))
        if (k >= 1) growAt = null
      }
      const { daylight } = readWorldAmbient(root)
      const night = 1 - THREE.MathUtils.smoothstep(daylight, 0.12, 0.5)
      // 太阳贴近海面的那一段（清晨与傍晚）。
      const low = THREE.MathUtils.smoothstep(daylight, 0.02, 0.22)
      const dusk = low * (1 - THREE.MathUtils.smoothstep(daylight, 0.42, 0.72))
      acting = whaleActing(wokenAt === null ? 0 : now - wokenAt, now, cues)
      const toward = (from: number, to: number, seconds: number) =>
        from + THREE.MathUtils.clamp(to - from, -delta / seconds, delta / seconds)
      glow = toward(glow, route === 'star' ? 1 : 0, 6)
      petals = toward(petals, route === 'bloom' && acting.speed > 0.1 ? 1 : 0, 6)
      calfHere = toward(calfHere, acting.speed > 0.5 && (cues.joyful || acting.lift > 0) ? 1 : 0, 9)
      sea.update(acting, now, dusk, night, glow)
      body.update(acting, now, night)
      ground.update(now, night, acting.lift)
      scenery.update(acting, now, night)
      spray.update(acting, now, daylight, petals)
      gulls.update(acting, now)
      passing.update(acting, night)
      sky.update(acting, now, dusk, night)
      calf.update(acting, now, THREE.MathUtils.smoothstep(calfHere, 0, 1))
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const part of [sea, body, ground, scenery, spray, gulls, passing, sky, calf])
        part.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
  runtime.update(0)
  return runtime
}
