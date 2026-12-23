import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { readWorldAmbient } from '../shared/softMist'
import { createWhaleBody } from './whaleBody'
import { attachWhaleController, whaleActing, type WhaleActing } from './whaleDirector'
import { createWhaleGulls } from './whaleGulls'
import { createIsleGround } from './whaleIsleGround'
import { createIsleScenery } from './whaleIsleScenery'
import { createWhaleSea } from './whaleSea'
import { createWhaleSpray } from './whaleSpray'

/**
 * 鲸屿的世界。
 *
 * 岛（地面、村子、玩家建的一切）永远不动；动的是鲸的头尾、海水和路过的礁岛。
 * 所有动作每帧从同一个 `whaleActing()` 取数。设计稿：`docs/design/specs/鲸屿-场景设计.md`。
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
  root.add(sea.group, body.group, ground.mesh, scenery.group, spray.points, gulls.mesh)

  let wokenAt: number | null = null
  let now = 0
  let acting: WhaleActing = whaleActing(0)
  attachWhaleController(root, {
    wake: (time) => {
      wokenAt ??= time
    },
    sleep: () => {
      wokenAt = null
    },
    acting: () => acting,
  })

  let disposed = false
  const runtime: WorldRuntime = {
    root,
    update(time) {
      if (disposed || !Number.isFinite(time)) return
      now = time
      const { daylight } = readWorldAmbient(root)
      const night = 1 - THREE.MathUtils.smoothstep(daylight, 0.12, 0.5)
      // 太阳贴近海面的那一段（清晨与傍晚）。
      const low = THREE.MathUtils.smoothstep(daylight, 0.02, 0.22)
      const dusk = low * (1 - THREE.MathUtils.smoothstep(daylight, 0.42, 0.72))
      acting = whaleActing(wokenAt === null ? 0 : now - wokenAt, now)
      sea.update(acting, now, dusk, night)
      body.update(acting, now, night)
      ground.update(now, night)
      scenery.update(acting, now, night)
      spray.update(acting, now, daylight)
      gulls.update(acting, now)
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const part of [sea, body, ground, scenery, spray, gulls]) part.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
  runtime.update(0)
  return runtime
}
