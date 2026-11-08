import * as THREE from 'three'

import { CANNON, ENEMIES, LANES, TOWER_LIST } from './defenseData'
import { PADS } from './defensePads'
import { createDefenseRenderer } from './defenseRender'
import { DefenseSim, type CommandResult, type DefenseEvent } from './defenseSim'
import { GROUND_Y } from '../cliffFortressLand'

/** 给 HUD 看的精简视图：只含 UI 需要的字段，值不变时不重复发布。 */
export interface DefenseView {
  phase: 'prep' | 'wave' | 'over'
  wave: number
  countdown: number
  coins: number
  coreHp: number
  coreMax: number
  wavesCleared: number
  enemiesLeft: number
  towerName: string
  towerCost: number
  towerRange: number
  /** 建造栏的工事清单。 */
  towers: { id: string; name: string; icon: string; blurb: string; cost: number; range: number }[]
  /** 已在建造栏里选中、等着点炮位落地的工事 id。 */
  armed: string | null
  rebuildCost: number
  sellRefund: number
  laneNames: string[]
  enemyNames: string[]
  selected: null | {
    padId: string
    label: string
    status: 'empty' | 'ok' | 'ruin'
    hp: number
    maxHp: number
  }
  message: string | null
}

export type DefenseCommand =
  | { type: 'build' }
  | { type: 'rebuild' }
  | { type: 'sell' }
  | { type: 'startWave' }
  | { type: 'restart' }
  | { type: 'deselect' }
  | { type: 'arm'; tower: string | null }

export interface DefenseController {
  readonly root: THREE.Group
  readonly sim: DefenseSim
  /** 世界每个逻辑步调用一次（`dt` = 游戏秒数，暂停时为 0）。 */
  step(dt: number): void
  /** 每个渲染帧调用一次（`dt` = 本帧游戏秒数，暂停时为 0）。 */
  frame(dt: number): void
  /** 屏幕射线最近的炮位（按各炮位自己的台面高度求交），没有则 null。 */
  pickPad(ray: THREE.Ray): string | null
  select(padId: string | null): void
  command(command: DefenseCommand): void
  getView(): DefenseView
  subscribe(listener: (view: DefenseView) => void): () => void
  dispose(): void
}

const PICK_RADIUS = 3.4
const MESSAGE_SECONDS = 2.4
const KEY = 'cliffDefense'

export function getDefense(root: THREE.Object3D): DefenseController | undefined {
  return root.userData[KEY] as DefenseController | undefined
}

export function createDefenseController(): DefenseController {
  const sim = new DefenseSim(PADS)
  const renderer = createDefenseRenderer()
  const listeners = new Set<(view: DefenseView) => void>()
  let selected: string | null = null
  let armed: string | null = null
  let message: string | null = null
  let messageLeft = 0
  let extra = 0
  let lastKey = ''
  let publishAccum = 0

  const say = (text: string) => {
    message = text
    messageLeft = MESSAGE_SECONDS
  }

  const getView = (): DefenseView => {
    const s = sim.state
    const pad = selected ? sim.getPad(selected) : undefined
    const tower = selected ? s.towers.get(selected) : undefined
    return {
      phase: s.phase,
      wave: s.wave,
      countdown: Math.max(0, Math.ceil(s.countdown)),
      coins: s.coins,
      coreHp: s.coreHp,
      coreMax: s.coreMax,
      wavesCleared: s.wavesCleared,
      enemiesLeft: s.enemies.filter((e) => e.alive).length,
      towerName: CANNON.name,
      towerCost: CANNON.cost,
      towerRange: CANNON.range,
      towers: TOWER_LIST.map((t) => ({
        id: t.id,
        name: t.name,
        icon: t.icon,
        blurb: t.blurb,
        cost: t.cost,
        range: t.range,
      })),
      armed,
      rebuildCost: sim.rebuildCost(),
      sellRefund: sim.sellRefund(),
      laneNames: LANES.map((l) => l.name),
      enemyNames: Object.values(ENEMIES).map((e) => e.name),
      selected:
        pad && selected
          ? {
              padId: selected,
              label: pad.label,
              status: tower ? tower.state : 'empty',
              hp: Math.round(tower?.hp ?? 0),
              maxHp: tower?.maxHp ?? CANNON.hp,
            }
          : null,
      message,
    }
  }

  const publish = (force = false) => {
    const view = getView()
    const key = JSON.stringify(view)
    if (!force && key === lastKey) return
    lastKey = key
    listeners.forEach((l) => l(view))
  }

  const handleEvents = (events: readonly DefenseEvent[]) => {
    renderer.pushEvents(events)
    for (const e of events) {
      if (e.type === 'waveClear') say(`第 ${e.wave} 波守住了！奖励 ${e.reward} 金币`)
      else if (e.type === 'towerDown') say('有工事被打垮了，点它的废墟可以重建')
      else if (e.type === 'over') say('要塞失守了…')
    }
  }

  const result = (r: CommandResult, ok: string) => {
    say(r.ok ? ok : r.reason)
  }

  return {
    root: renderer.root,
    sim,
    step(dt) {
      sim.step(dt)
      extra = 0
      handleEvents(sim.drainEvents())
      messageLeft -= dt
      if (messageLeft <= 0) message = null
      publishAccum += dt
      if (publishAccum >= 0.1) {
        publishAccum = 0
        publish()
      }
    },
    frame(dt) {
      extra = Math.min(0.1, extra + dt)
      renderer.update(sim, extra, dt, selected, armed !== null)
    },
    pickPad(ray) {
      let best: string | null = null,
        bestDist = PICK_RADIUS
      const plane = new THREE.Plane()
      const hit = new THREE.Vector3()
      for (const pad of PADS) {
        plane.set(new THREE.Vector3(0, 1, 0), -(GROUND_Y + (pad.lift ?? 0) + 1))
        if (!ray.intersectPlane(plane, hit)) continue
        const d = Math.hypot(pad.x - hit.x, pad.z - hit.z)
        if (d < bestDist) {
          bestDist = d
          best = pad.id
        }
      }
      return best
    },
    select(padId) {
      // 建造栏里选中了工事：点空炮位直接落地，并保持选中方便连造。
      if (padId && armed && !sim.state.towers.has(padId)) {
        selected = padId
        result(sim.build(padId), `建好了${CANNON.name}`)
        publish(true)
        return
      }
      selected = padId
      publish(true)
    },
    command(command) {
      switch (command.type) {
        case 'build':
          if (selected) result(sim.build(selected), `建好了${CANNON.name}`)
          break
        case 'rebuild':
          if (selected) result(sim.rebuild(selected), '重建完成')
          break
        case 'sell':
          if (selected) result(sim.sell(selected), '已拆除，退回部分金币')
          break
        case 'startWave':
          result(sim.startWave(), '出击！')
          break
        case 'restart':
          sim.restart()
          selected = null
          armed = null
          say('重新开始，第 1 波')
          break
        case 'deselect':
          selected = null
          armed = null
          break
        case 'arm':
          armed = command.tower
          if (armed) selected = null
          break
      }
      publish(true)
    },
    getView,
    subscribe(listener) {
      listeners.add(listener)
      listener(getView())
      return () => listeners.delete(listener)
    },
    dispose() {
      listeners.clear()
      renderer.dispose()
    },
  }
}

/** 世界根节点挂上控制器，Game 用 `getDefense(root)` 找到它。 */
export function attachDefense(root: THREE.Object3D, controller: DefenseController): void {
  root.userData[KEY] = controller
}
