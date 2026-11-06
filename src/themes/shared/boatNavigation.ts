import type * as THREE from 'three'

/**
 * 可驾驶小艇的航行模型（主题无关）。
 *
 * 从珊瑚秘湾（`coralCove/coveNavigation.ts`）原样提升而来：手动驾驶、松手减速、
 * 闲置 8 秒回到巡游、子步长防穿岸，行为一处没改——珊瑚秘湾的测试原封不动地守着。
 * 主题只注入水域判定、巡游航线和搜索范围；珊瑚群岛另外打开三项可选能力：
 * - `berths`：码头泊位，靠近后按 Enter 停靠（`mode === 'docked'`）；
 * - `softBoundary`：外圈柔性边界，越界时减速并把船头往回带，不是一堵硬墙；
 * - `followCamera`：镜头跟船（由 `Game` 接线，见 `bindBoatDriving`）。
 */

export interface BoatPose {
  x: number
  z: number
  heading: number
  speed: number
}

export interface BoatInput {
  forward?: boolean
  reverse?: boolean
  left?: boolean
  right?: boolean
  stop?: boolean
  mouseHeld?: boolean
  target?: { x: number; z: number }
  /** Enter：在泊位附近时停靠。 */
  dock?: boolean
  /** Shift：加速（只有主题设了 `boostScale` 才生效）。 */
  boost?: boolean
}

export interface BoatBerth {
  id: string
  name: string
  x: number
  z: number
  heading: number
}

export type BoatMode = 'manual' | 'cruise' | 'docked'

export interface BoatNavigation {
  /** Editor/preview never enable this; the standard Game input binding takes control. */
  active: boolean
  readonly mode: BoatMode
  readonly pose: BoatPose
  /** 任务指标前缀：`${metricPrefix}:driven` / `:stopped` / `:docked`。 */
  readonly metricPrefix: string
  readonly followCamera: boolean
  readonly berths: readonly BoatBerth[]
  /** 慢速驶近、可以按 Enter 停靠的泊位。 */
  readonly nearbyBerth: BoatBerth | null
  readonly dockedBerth: BoatBerth | null
  setInput(input: BoatInput): void
  update(dt: number): void
  clearInput(): void
  reset(): void
}

export interface SoftBoundary {
  x: number
  z: number
  /** 从这里开始减速、往回带。 */
  radius: number
  /** 到这里速度压到最低、回转最强（水域判定本身应在此之外才判为不可航行）。 */
  hardRadius: number
}

export interface BoatNavigationOptions {
  isNavigable: (x: number, z: number) => boolean
  initial: BoatPose
  /** 闭合巡游航线（等距采样点）。 */
  route: readonly { x: number; z: number }[]
  /** 回巡游航线时的寻路范围。 */
  withinSearch: (x: number, z: number) => boolean
  metricPrefix: string
  followCamera?: boolean
  berths?: readonly BoatBerth[]
  softBoundary?: SoftBoundary
  /** 玩家驾驶速度和加速；未指定时沿用其他主题的默认手感。 */
  manualSpeed?: number
  manualAcceleration?: number
  /** 按住 Shift 时手动航速乘多少；不设就没有加速（其他主题不变）。 */
  boostScale?: number
}

/** 离泊位多近、多慢才提示可以停靠。 */
export const DOCK_RADIUS = 5
export const DOCK_MAX_SPEED = 1.6

const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

export function createBoatNavigation(options: BoatNavigationOptions): BoatNavigation {
  const initial = { ...options.initial }
  const pose = { ...initial }
  const navigable = options.isNavigable
  const route = options.route
  const berths = options.berths ?? []
  const soft = options.softBoundary
  let input: BoatInput = {}
  /** 玩家手动航行的最高速：按住 Shift 且主题允许加速时乘 `boostScale`。 */
  const manualTop = () =>
    (options.manualSpeed ?? 3.4) * (input.boost && options.boostScale ? options.boostScale : 1)
  let idle = 8
  let mode: BoatMode = 'cruise'
  let join: { x: number; z: number }[] | null = null
  let routeIndex = 0
  let retry = 0
  let nearbyBerth: BoatBerth | null = null
  let dockedBerth: BoatBerth | null = null
  const findNearbyBerth = () => {
    if (mode === 'docked' || Math.abs(pose.speed) > DOCK_MAX_SPEED) return null
    let best: BoatBerth | null = null,
      bestDistance = DOCK_RADIUS
    for (const berth of berths) {
      const distance = Math.hypot(berth.x - pose.x, berth.z - pose.z)
      if (distance < bestDistance) {
        best = berth
        bestDistance = distance
      }
    }
    return best
  }
  const api: BoatNavigation = {
    active: false,
    get mode() {
      return mode
    },
    pose,
    metricPrefix: options.metricPrefix,
    followCamera: options.followCamera ?? false,
    berths,
    get nearbyBerth() {
      return nearbyBerth
    },
    get dockedBerth() {
      return dockedBerth
    },
    setInput(next) {
      input = { ...next, target: next.target ? { ...next.target } : undefined }
    },
    clearInput() {
      input = {}
    },
    reset() {
      Object.assign(pose, initial)
      input = {}
      idle = 8
      mode = 'cruise'
      join = null
      retry = 0
      nearbyBerth = null
      dockedBerth = null
    },
    update(dt) {
      if (!api.active || !Number.isFinite(dt) || dt <= 0) return
      // Never catch up a backgrounded tab in one jump. Substeps prevent tunnelling.
      let remaining = Math.min(dt, 0.1)
      while (remaining > 0) {
        const step = Math.min(remaining, 1 / 120)
        remaining -= step
        const keyboard = input.forward || input.reverse || input.left || input.right || input.stop
        const manual = keyboard || (input.mouseHeld && input.target)
        if (dockedBerth) {
          if (!manual) {
            // 停靠中：滑进泊位、船头摆正，速度归零；不回巡游，等玩家再开船。
            const pull = Math.min(1, step * 2.5)
            pose.x += (dockedBerth.x - pose.x) * pull
            pose.z += (dockedBerth.z - pose.z) * pull
            pose.heading += wrapAngle(dockedBerth.heading - pose.heading) * pull
            pose.speed = 0
            continue
          }
          dockedBerth = null
        }
        if (manual) {
          idle = 0
          mode = 'manual'
          join = null
        } else idle += step
        if (idle >= 8) mode = 'cruise'
        let targetSpeed = 0
        let turn = 0
        let target = input.target
        if (mode === 'cruise') {
          retry -= step
          if (join === null && retry <= 0) {
            const result = findRouteJoin(pose, route, navigable, options.withinSearch)
            join = result?.path ?? null
            routeIndex = result?.target ?? 0
            retry = 2
          }
          if (join) {
            if (join.length && Math.hypot(join[0]!.x - pose.x, join[0]!.z - pose.z) < 0.35)
              join.shift()
            if (
              !join.length &&
              Math.hypot(route[routeIndex]!.x - pose.x, route[routeIndex]!.z - pose.z) < 0.7
            )
              routeIndex = (routeIndex + 1) % route.length
            target = join[0] ?? route[routeIndex]
          }
        }
        if (keyboard) {
          targetSpeed = input.forward ? manualTop() : input.reverse ? -1.25 : 0
          // 航向角从 +z 往 +x 增大，俯视下是船头往**左**转（船朝 +z 时，它的右手边是 -x）。
          // 所以 A（左）让航向角变大，D（右）让它变小。
          turn = Number(Boolean(input.left)) - Number(Boolean(input.right))
        } else if (
          (input.mouseHeld || mode === 'cruise') &&
          target &&
          Number.isFinite(target.x + target.z)
        ) {
          const dx = target.x - pose.x,
            dz = target.z - pose.z
          const error = Math.atan2(
            Math.sin(Math.atan2(dx, dz) - pose.heading),
            Math.cos(Math.atan2(dx, dz) - pose.heading),
          )
          turn = Math.max(-1, Math.min(1, error * 2))
          targetSpeed =
            (mode === 'cruise'
              ? Math.min(2.1, Math.hypot(dx, dz) * 2)
              : Math.min(manualTop(), Math.max(0, Math.hypot(dx, dz) - 1) * 1.3)) *
            (mode === 'cruise'
              ? Math.max(0, Math.cos(error)) ** 3
              : Math.max(0.15, Math.cos(error)))
        }
        if (soft && mode === 'manual' && targetSpeed !== 0) {
          // 柔性边界：越过 radius 且仍在往外开时，越往外越慢，船头被往回带。
          const dx = pose.x - soft.x,
            dz = pose.z - soft.z
          const distance = Math.hypot(dx, dz)
          const outward =
            ((Math.sin(pose.heading) * dx + Math.cos(pose.heading) * dz) / Math.max(distance, 1)) *
            Math.sign(targetSpeed)
          if (distance > soft.radius && outward > 0) {
            const t = Math.min(1, (distance - soft.radius) / (soft.hardRadius - soft.radius))
            targetSpeed *= 1 - 0.75 * t
            const homeward = wrapAngle(Math.atan2(-dx, -dz) - pose.heading)
            turn = Math.max(-1, Math.min(1, turn + Math.sign(homeward) * t * 1.2))
          }
        }
        if (input.stop) {
          targetSpeed = 0
          turn = 0
        }
        const acceleration = input.stop
          ? 7
          : targetSpeed === 0
            ? mode === 'manual' && options.manualSpeed
              ? 3.8
              : 2.3
            : mode === 'manual'
              ? (options.manualAcceleration ?? 1.5)
              : 1.5
        pose.speed += Math.max(
          -acceleration * step,
          Math.min(acceleration * step, targetSpeed - pose.speed),
        )
        pose.heading += turn * step * 1.15 * (pose.speed < -0.05 ? -1 : 1)
        const x = pose.x + Math.sin(pose.heading) * pose.speed * step
        const z = pose.z + Math.cos(pose.heading) * pose.speed * step
        if (navigable(x, z)) {
          pose.x = x
          pose.z = z
        } else {
          pose.speed = 0
          if (mode === 'cruise') join = null
        }
      }
      nearbyBerth = findNearbyBerth()
      if (input.dock && nearbyBerth) {
        dockedBerth = nearbyBerth
        nearbyBerth = null
        mode = 'docked'
        input = { ...input, dock: false }
      }
    },
  }
  return api
}

/** Bounded water-only search reconnects manual sailing to the cruise without teleporting. */
export function findRouteJoin(
  start: { x: number; z: number },
  route: readonly { x: number; z: number }[],
  navigable: (x: number, z: number) => boolean,
  withinSearch: (x: number, z: number) => boolean,
) {
  const nodes = [{ x: start.x, z: start.z, parent: -1 }]
  const seen = new Set(['0:0'])
  const clear = (a: typeof start, b: typeof start) => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3)
    for (let i = 1; i <= steps; i++)
      if (!navigable(a.x + ((b.x - a.x) * i) / steps, a.z + ((b.z - a.z) * i) / steps)) return false
    return true
  }
  for (let head = 0; head < nodes.length && head < 6000; head++) {
    const node = nodes[head]!
    let target = -1,
      best = 2
    route.forEach((p, i) => {
      const distance = Math.hypot(p.x - node.x, p.z - node.z)
      if (distance < best && clear(node, p)) {
        target = i
        best = distance
      }
    })
    if (target >= 0) {
      const path = [route[target]! as typeof start]
      let current = head
      while (current > 0) {
        path.unshift(nodes[current]!)
        current = nodes[current]!.parent
      }
      return { path, target }
    }
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const next = { x: node.x + dx! * 1.5, z: node.z + dz! * 1.5, parent: head }
      const key = `${Math.round((next.x - start.x) / 1.5)}:${Math.round((next.z - start.z) / 1.5)}`
      if (seen.has(key)) continue
      seen.add(key)
      if (withinSearch(next.x, next.z) && clear(node, next)) nodes.push(next)
    }
  }
  return null
}

/**
 * 闭合巡游环线：过给定航点的向心 Catmull-Rom 曲线，按弧长等距重采样。
 * `poseAt` 给编辑器/预览里不受玩家控制时的小艇用（同一份航线，确定性时间）。
 */
export function createLoopRoute(waypoints: readonly (readonly [number, number])[], spacing = 1) {
  const dense: { x: number; z: number }[] = []
  const n = waypoints.length
  for (let i = 0; i < n; i++) {
    const p0 = waypoints[(i - 1 + n) % n]!,
      p1 = waypoints[i]!,
      p2 = waypoints[(i + 1) % n]!,
      p3 = waypoints[(i + 2) % n]!
    for (let s = 0; s < 64; s++) {
      const t = s / 64,
        t2 = t * t,
        t3 = t2 * t
      const at = (k: 0 | 1) =>
        0.5 *
        (2 * p1[k] +
          (-p0[k] + p2[k]) * t +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
          (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)
      dense.push({ x: at(0), z: at(1) })
    }
  }
  const cumulative = [0]
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1]!,
      b = dense[i % dense.length]!
    cumulative.push(cumulative[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z))
  }
  const length = cumulative[dense.length]!
  const sample = (distance: number) => {
    const d = ((distance % length) + length) % length
    let lo = 0,
      hi = dense.length
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (cumulative[mid]! <= d) lo = mid
      else hi = mid
    }
    const a = dense[lo]!,
      b = dense[(lo + 1) % dense.length]!
    const t = (d - cumulative[lo]!) / Math.max(1e-6, cumulative[lo + 1]! - cumulative[lo]!)
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
  }
  const count = Math.max(8, Math.round(length / spacing))
  const points = Array.from({ length: count }, (_, i) => sample((i / count) * length))
  return {
    points,
    length,
    /** 以恒定航速 `speed` 沿环线行驶 `time` 秒后的位姿。 */
    poseAt(time: number, speed: number): BoatPose {
      const distance = time * speed
      const a = sample(distance),
        b = sample(distance + 0.5)
      return { x: a.x, z: a.z, heading: Math.atan2(b.x - a.x, b.z - a.z), speed }
    },
  }
}

const KEY = 'boatNavigation'
export function attachBoatNavigation(root: THREE.Object3D, navigation: BoatNavigation): void {
  root.userData[KEY] = navigation
}
export function getBoatNavigation(root: THREE.Object3D): BoatNavigation | undefined {
  return root.userData[KEY] as BoatNavigation | undefined
}
