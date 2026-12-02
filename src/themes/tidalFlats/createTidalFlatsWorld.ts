import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { readWorldAmbient } from '../shared/softMist'
import { createTidalBoats } from './tidalBoats'
import { createTidalFlora } from './tidalFlora'
import { createTidalForaging } from './tidalForaging'
import { attachThemeInteractable } from '../shared/themeInteractable'
import { createTidalLife } from './tidalLife'
import { createTidalScenery } from './tidalScenery'
import { createTidalSurface } from './tidalSurface'
import { createTidalTramway } from './tidalTramway'
import { getTidalAudioSink } from './tidalAudioBus'
import { createTidalWater } from './tidalWater'
import { createTideState, updateTideState, type TideState } from './tidalTide'

/**
 * 潮汐滩涂的世界。
 *
 * 结构：一张地表网格（高地、海堤、盐沼、泥滩、潮沟、小岛同一个高度场）+ 一片随潮位
 * 升降的浊水海面。所有跟潮水有关的东西每帧从同一个 `TideState` 读数（设计稿 §3）。
 *
 * 后续阶段往这里加：盐沼植被、竹桩阵、栈道（T3），生物与搁浅的船（T4）。
 */
export interface TidalPart {
  update?(state: TideState, time: number): void
  dispose(): void
}

export function createTidalFlatsWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '潮汐滩涂'
  const tide = createTideState()
  const surface = createTidalSurface()
  const water = createTidalWater()
  root.add(surface.mesh, water.mesh)

  const islet = new THREE.Group()
  islet.name = '礁石小岛'
  placeLandmark(islet, definition, 'tidal-flats-islet')
  root.add(islet)
  islet.updateMatrixWorld(true)
  const scenery = createTidalScenery(islet.position.clone())
  root.add(scenery.group)
  islet.add(...scenery.isletParts)
  const life = createTidalLife()
  life.group.userData.sceneElementId = 'tidal-flats-life'
  const boats = createTidalBoats()
  boats.group.userData.sceneElementId = 'tidal-flats-boats'
  const flora = createTidalFlora()
  const foraging = createTidalForaging()
  const tramway = createTidalTramway()
  root.add(life.group, boats.group, flora.group, foraging.group, tramway.group)
  // 赶海：点击拾取由 Game 绑定（见 `themeInteractable.ts`）。
  attachThemeInteractable(root, foraging)

  const parts: TidalPart[] = [
    {
      update(state, time) {
        const night = 1 - THREE.MathUtils.smoothstep(readWorldAmbient(root).daylight, 0.25, 0.7)
        scenery.update(state, time, night)
      },
      dispose: () => scenery.dispose(),
    },
    life,
    boats,
    { update: (_state, time) => flora.update(time), dispose: () => flora.dispose() },
    foraging,
    tramway,
  ]

  let disposed = false
  // 声景按真实时间走（游戏加速时潮水快，但海鸥不该叫得更密）。
  let lastWall: number | null = null
  const runtime: WorldRuntime = {
    root,
    update(time) {
      if (disposed || !Number.isFinite(time)) return
      const ambient = readWorldAmbient(root)
      updateTideState(tide, ambient)
      surface.update(tide, time)
      water.update(tide, time)
      for (const part of parts) part.update?.(tide, time)
      const sound = getTidalAudioSink()
      if (sound) {
        const wall = performance.now()
        const dt = lastWall === null ? 0 : (wall - lastWall) / 1000
        lastWall = wall
        sound.update(
          {
            level: tide.level,
            falling: tide.falling,
            daylight: ambient.daylight,
            rain: ambient.rain,
          },
          dt,
        )
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      getTidalAudioSink()?.silence()
      surface.geometry.dispose()
      surface.material.dispose()
      surface.creekTexture.dispose()
      water.geometry.dispose()
      water.material.dispose()
      water.heightTexture.dispose()
      for (const part of parts) part.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
  // 建好就先按当前环境推一次，第一帧不会是"潮位 0、没有倒影"的默认值。
  runtime.update(0)
  return runtime
}
