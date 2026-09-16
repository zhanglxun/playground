import type * as THREE from 'three'
import { islandHeight } from './coveGeometry'
import { COVE_CRUISE_ROUTE, findCruiseJoin } from './coveCruise'

export interface CoveBoatPose {
  x: number
  z: number
  heading: number
  speed: number
}
export interface CoveBoatInput {
  forward?: boolean
  reverse?: boolean
  left?: boolean
  right?: boolean
  stop?: boolean
  mouseHeld?: boolean
  target?: { x: number; z: number }
}
export interface CoveNavigation {
  /** Editor/preview never enable this; the standard Game input binding takes control. */
  active: boolean
  readonly mode: 'manual' | 'cruise'
  readonly pose: CoveBoatPose
  setInput(input: CoveBoatInput): void
  update(dt: number): void
  clearInput(): void
  reset(): void
}
export function isCoveNavigable(x: number, z: number): boolean {
  if (!Number.isFinite(x + z) || Math.hypot(x, z) > 66) return false
  // Hull clearance samples prevent the bow clipping a beach when its centre is wet.
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    if (islandHeight(x + Math.cos(a) * 1.05, z + Math.sin(a) * 1.05) > -0.12) return false
  }
  return true
}

export function createCoveNavigation(
  options: {
    isNavigable?: (x: number, z: number) => boolean
    initial?: Partial<CoveBoatPose>
  } = {},
): CoveNavigation {
  const initial = { x: 9.5, z: 14, heading: Math.PI / 2, speed: 0, ...options.initial }
  const pose = { ...initial }
  const navigable = options.isNavigable ?? isCoveNavigable
  let input: CoveBoatInput = {}
  let idle = 8
  let mode: 'manual' | 'cruise' = 'cruise'
  let join: { x: number; z: number }[] | null = null
  let routeIndex = 0
  let retry = 0
  const api: CoveNavigation = {
    active: false,
    get mode() {
      return mode
    },
    pose,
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
            const result = findCruiseJoin(pose, navigable)
            join = result?.path ?? null
            routeIndex = result?.target ?? 0
            retry = 2
          }
          if (join) {
            if (join.length && Math.hypot(join[0]!.x - pose.x, join[0]!.z - pose.z) < 0.35)
              join.shift()
            if (
              !join.length &&
              Math.hypot(
                COVE_CRUISE_ROUTE[routeIndex]!.x - pose.x,
                COVE_CRUISE_ROUTE[routeIndex]!.z - pose.z,
              ) < 0.7
            )
              routeIndex = (routeIndex + 1) % COVE_CRUISE_ROUTE.length
            target = join[0] ?? COVE_CRUISE_ROUTE[routeIndex]
          }
        }
        if (keyboard) {
          targetSpeed = input.forward ? 3.4 : input.reverse ? -1.25 : 0
          turn = Number(Boolean(input.right)) - Number(Boolean(input.left))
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
              : Math.min(3.4, Math.max(0, Math.hypot(dx, dz) - 1) * 1.3)) *
            (mode === 'cruise'
              ? Math.max(0, Math.cos(error)) ** 3
              : Math.max(0.15, Math.cos(error)))
        }
        if (input.stop) {
          targetSpeed = 0
          turn = 0
        }
        const acceleration = input.stop ? 7 : targetSpeed === 0 ? 2.3 : 1.5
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
    },
  }
  return api
}

export function attachCoveNavigation(root: THREE.Object3D, navigation: CoveNavigation): void {
  root.userData.coveNavigation = navigation
}
export function getCoveNavigation(root: THREE.Object3D): CoveNavigation | undefined {
  return root.userData.coveNavigation as CoveNavigation | undefined
}
