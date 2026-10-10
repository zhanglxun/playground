import { applyCarnivalPreviewMotion } from '../carnival/carnivalPreviewAnimation'
import * as THREE from 'three'

import {
  helicopterTourPose,
  rideAnimationCycleSeconds,
  hotAirBalloonDriftPose,
  runwayFlightPose,
  paraglidingSoarPose,
  waterRideBoatPose,
} from '../motionProfiles'
import { jetSkiRidePose, seaplaneCircuitPose, towParasailPose } from '../waterCraftMotion'
import { railLoopCarPose, ropewayCabinPose } from '../transitMotion'
import type { FacilityModelParts, RideAnimation } from './facilityModelTypes'

/**
 * The single per-frame path for every built facility model.
 *
 * Both `PlacedFacilityRenderer` (the game) and `tools/modelGallery` (the
 * admin review workbench) drive facilities through this module. That is the
 * whole point of extracting it: the workbench only earns its keep if a
 * judgement made there transfers to the game, which cannot be true if the
 * two sides each run their own copy of the animation switch and the glow
 * curves. See docs/planning/milestones/L2-设施模型注册表化-实施计划.md §2.4 and
 * docs/planning/milestones/建模与场景审核工作台-实施计划.md §1.2.
 */

/**
 * How close to the seam of its cycle counts as "parked".
 *
 * A ride flying itself home lands exactly on a multiple of its cycle, but only
 * to within floating-point error; without a tolerance it would keep creeping
 * forward by picometres forever instead of stopping.
 */
const PARKED_EPSILON_SECONDS = 1e-6

/**
 * Same curve as `StreetlightGlowController`: hold a convincing warm glow
 * through twilight, then fade it out as the sky reaches full daylight, so
 * weather-driven daylight swings don't make lights blink on and off.
 *
 * @param daylight 0 = deep night, 1 = full daylight, from the weather system.
 */
export function computeNightFactor(daylight: number): number {
  return 1 - THREE.MathUtils.smoothstep(THREE.MathUtils.clamp(daylight, 0, 1), 0.18, 0.82)
}

/**
 * One shared breath for every glow in the park; a per-facility phase would
 * only be noticeable if two balloons were side by side.
 */
export function computeGlowPulse(clockSeconds: number): number {
  return 0.86 + 0.14 * Math.sin(clockSeconds * 1.7)
}

const UP = new THREE.Vector3(0, 1, 0)
const TOW_FROM = new THREE.Vector3()
const TOW_TO = new THREE.Vector3()
const TOW_SPAN = new THREE.Vector3()

/**
 * 动画根下按名字找的部件，找一次就记住。
 *
 * 不把部件引用塞进 `userData`：`Object3D.toJSON()` 会把 `userData` 整个 JSON 化，
 * 里面放对象引用就是循环结构。名字查找每个部件每个根只做一次。
 */
const namedChildCache = new WeakMap<THREE.Object3D, Map<string, THREE.Object3D | null>>()
function namedChild(root: THREE.Object3D, name: string): THREE.Object3D | null {
  let cache = namedChildCache.get(root)
  if (!cache) {
    cache = new Map()
    namedChildCache.set(root, cache)
  }
  if (!cache.has(name)) cache.set(name, root.getObjectByName(name) ?? null)
  return cache.get(name)!
}

export function applyRideAnimation(
  root: THREE.Group,
  animation: RideAnimation,
  elapsedSeconds: number,
): void {
  switch (animation.kind) {
    case 'carnival':
      applyCarnivalPreviewMotion(animation.motions, elapsedSeconds)
      return
    case 'spin':
      root.rotation.y = elapsedSeconds * animation.speed
      return
    case 'vertical-bob':
      root.position.y =
        animation.baseY + animation.travel * animation.heightFraction(elapsedSeconds)
      return
    case 'orbit-path': {
      const pose = waterRideBoatPose(
        elapsedSeconds,
        animation.semiAxisX,
        animation.semiAxisZ,
        animation.baseY,
      )
      root.position.set(pose.x, pose.y, pose.z)
      root.rotation.y = pose.headingRadians
      return
    }
    case 'glide-soar': {
      const pose = paraglidingSoarPose(elapsedSeconds, animation)
      root.position.set(pose.x, pose.y, pose.z)
      // 'YZX' so the bank is applied *after* the yaw, i.e. as a roll about
      // the wing's own forward axis. Plain `rotation.y = …` would leave the
      // wing flat through every turn.
      root.rotation.set(0, pose.headingRadians, pose.bankRadians, 'YZX')
      return
    }
    case 'balloon-drift': {
      const pose = hotAirBalloonDriftPose(elapsedSeconds, animation)
      root.position.set(pose.x, pose.y, pose.z)
      root.rotation.y = elapsedSeconds * animation.yawSpeed
      return
    }
    case 'runway-flight': {
      const pose = runwayFlightPose(elapsedSeconds, animation)
      root.position.set(pose.x, pose.y, pose.z)
      // 'YZX' again: the bank has to be a roll about the aircraft's own
      // forward axis, which only holds if it is applied after the yaw.
      root.rotation.set(0, pose.headingRadians, pose.bankRadians, 'YZX')
      return
    }
    case 'seaplane-circuit': {
      const pose = seaplaneCircuitPose(elapsedSeconds, animation)
      root.position.set(pose.x, pose.y, pose.z)
      // 'YXZ'：先偏航、再俯仰、最后滚转，即飞机自身的机头/机翼轴——俯仰和滚转都要
      // 绕机体轴而不是世界轴。
      root.rotation.set(-pose.pitchRadians, pose.headingRadians, pose.bankRadians, 'YXZ')
      return
    }
    case 'tow-parasail': {
      const pose = towParasailPose(elapsedSeconds, animation)
      const boat = namedChild(root, 'Tow Boat')
      const sail = namedChild(root, 'Tow Sail')
      const line = namedChild(root, 'Tow Line')
      if (boat) {
        boat.position.set(pose.boat.x, pose.boat.y, pose.boat.z)
        boat.rotation.set(0, pose.boat.headingRadians, pose.boat.bankRadians, 'YXZ')
      }
      if (sail) {
        sail.position.set(pose.sail.x, pose.sail.y, pose.sail.z)
        sail.rotation.set(0, pose.sail.headingRadians, pose.sail.bankRadians, 'YXZ')
        // 只有伞衣随放伞程度张开；吊带上的游客始终是原尺寸。
        const canopy = namedChild(sail, 'Tow Sail Canopy')
        if (canopy) {
          const base = typeof canopy.userData.baseScale === 'number' ? canopy.userData.baseScale : 1
          const open = 0.18 + 0.82 * pose.deploy
          canopy.scale.set(base * open, base * (0.35 + 0.65 * pose.deploy), base * open)
        }
      }
      if (line && boat && sail) {
        // 拖绳从艇尾拉到伞下吊带：两端都跟着各自的朝向走。
        TOW_FROM.set(0, 0.62, -1.25).applyEuler(boat.rotation).add(boat.position)
        const harnessY = typeof sail.userData.harnessY === 'number' ? sail.userData.harnessY : 0.3
        TOW_TO.set(0, harnessY, 0).add(sail.position)
        TOW_SPAN.subVectors(TOW_TO, TOW_FROM)
        const length = TOW_SPAN.length()
        line.visible = pose.deploy > 0.03 && length > 0.2
        line.position.copy(TOW_FROM).addScaledVector(TOW_SPAN, 0.5)
        line.quaternion.setFromUnitVectors(UP, TOW_SPAN.normalize())
        line.scale.set(1, Math.max(0.001, length), 1)
      }
      return
    }
    case 'jet-ski-ride':
      root.children.forEach((child) => {
        const ski = child.userData.skiIndex
        if (typeof ski !== 'number') return
        const pose = jetSkiRidePose(elapsedSeconds, animation, ski)
        child.position.set(pose.x, pose.y, pose.z)
        child.rotation.set(0, pose.headingRadians, pose.bankRadians, 'YXZ')
      })
      return
    case 'heli-tour': {
      const pose = helicopterTourPose(elapsedSeconds, animation)
      root.position.set(pose.x, pose.y, pose.z)
      // Same 'YZX' order as the glider, and for the same reason: the bank has
      // to be a roll about the machine's own forward axis, which only holds
      // if it is applied after the yaw.
      root.rotation.set(0, pose.headingRadians, pose.bankRadians, 'YZX')
      return
    }
    case 'rail-loop':
      root.children.forEach((child) => {
        const car = child.userData.carIndex
        if (typeof car !== 'number') return
        const pose = railLoopCarPose(animation, elapsedSeconds, car)
        child.position.set(pose.x, pose.y, pose.z)
        child.rotation.y = pose.heading
        child.visible = pose.visible
      })
      return
    case 'aerial-ropeway':
      root.children.forEach((child) => {
        const line = child.userData.ropewayLine
        const index = child.userData.ropewayIndex
        if ((line !== 'gondola' && line !== 'tram') || typeof index !== 'number') return
        const pose = ropewayCabinPose(animation, elapsedSeconds, line, index)
        child.position.set(pose.x, pose.y, pose.z)
        child.rotation.y = pose.heading
      })
      return
    case 'carousel-gallop':
      root.rotation.y = elapsedSeconds * animation.spinSpeed
      root.children.forEach((child) => {
        const phase = child.userData.bobPhase
        const baseY = child.userData.bobBaseY
        if (typeof phase !== 'number' || typeof baseY !== 'number') return
        child.position.y =
          baseY + Math.sin(elapsedSeconds * animation.bobSpeed + phase) * animation.bobAmplitude
      })
      return
  }
}

/**
 * Advances one facility model by a frame.
 *
 * `nightFactor` and `pulse` are passed in rather than derived here because
 * they are park-wide: the caller computes each once per frame and shares the
 * result across every facility.
 */
/**
 * Points a set of clock hands at a time of day.
 *
 * `dayFraction` is the *effective* one — if the player has pinned the day
 * cycle to a phase, the tower reads that phase, so a park that looks like
 * midnight has a clock saying midnight. The true elapsed time stays on the
 * HUD (`WeatherState.clockDayFraction`).
 */
function applyClockDials(parts: FacilityModelParts, dayFraction: number): void {
  if (parts.clockDials.length === 0) return
  const hours = (((dayFraction % 1) + 1) % 1) * 24
  // Negative because a clock runs clockwise while a positive Z rotation in
  // three.js is counter-clockwise.
  const hourAngle = -((hours % 12) / 12) * Math.PI * 2
  const minuteAngle = -(hours % 1) * Math.PI * 2
  for (const dial of parts.clockDials) {
    dial.hour.rotation.z = hourAngle
    dial.minute.rotation.z = minuteAngle
  }
}

export function tickFacilityModel(
  parts: FacilityModelParts,
  deltaSeconds: number,
  running: boolean,
  nightFactor: number,
  pulse: number,
  dayFraction = 0.5,
): boolean {
  applyClockDials(parts, dayFraction)
  for (const accent of parts.emissiveAccents ?? []) {
    accent.material.emissive.setHex(accent.color)
    accent.material.emissiveIntensity = accent.day + (accent.night - accent.day) * nightFactor
  }

  // A ride that has stopped taking passengers finishes the lap it is on.
  //
  // Without this the flight clock stops the instant `running` goes false — and
  // `running` means the *economic* status, which is true for only 26–34 seconds
  // out of a much longer loop (`idle → boarding → safety-check → running →
  // unloading → cleaning`). While the flights were about that long the freeze
  // landed near the pad often enough to pass unnoticed; once M13's world tours
  // made them two to four times longer, the helicopter simply stopped in
  // mid-air with its panel reading 「等待游客中」, then jerked forward again on
  // the next batch of visitors. Flying rides now fly home first and park on
  // their pad, which is also where a closed ride ought to be sitting.
  const cycleSeconds = parts.animation ? rideAnimationCycleSeconds(parts.animation) : null
  const phase = cycleSeconds === null ? 0 : parts.animationTime % cycleSeconds
  const flyingHome = cycleSeconds !== null && phase > PARKED_EPSILON_SECONDS
  // 按时刻表运行的交通（小火车、索道）不等客满，一直走。
  const live = running || parts.scheduledService === true
  const animating = live || flyingHome

  if (live) {
    // Requires `running` alone, not also an animation to drive: otherwise a
    // facility with spinning parts but no ride animation (a windmill, a radar
    // dish) would never turn.
    parts.animationTime += deltaSeconds
  } else if (flyingHome) {
    const remaining = cycleSeconds! - phase
    if (deltaSeconds >= remaining) {
      // Land exactly on the seam rather than a hair past it, so the next tick
      // reads as parked instead of as one frame into a fresh take-off.
      parts.animationTime =
        Math.round((parts.animationTime + remaining) / cycleSeconds!) * cycleSeconds!
    } else {
      parts.animationTime += deltaSeconds
    }
  }

  if (parts.animatedRoot && parts.animation && animating) {
    applyRideAnimation(parts.animatedRoot, parts.animation, parts.animationTime)
  }

  // Absolute-time assignment, never `+=`: this matches the `spin` kind above,
  // keeps float drift from accumulating over a long session, and makes the
  // model gallery's playback-speed slider agree with the game instead of the
  // two paths integrating to different angles.
  for (const part of parts.spinningParts) {
    part.object.rotation[part.axis] = parts.animationTime * part.speed
  }

  // Lit while it is still in the air, not merely while it is selling tickets:
  // a helicopter flying itself home with its beacon already dark looks broken.
  for (const light of parts.runningLights) {
    light.material.emissiveIntensity = animating ? light.litIntensity : light.dimIntensity
  }

  if (parts.nightGlow) {
    const glow = parts.nightGlow
    const gate = (animating ? 1 : glow.idleFactor) * nightFactor * pulse
    glow.spriteMaterial.opacity = glow.spriteOpacity * gate
    glow.sprite.visible = glow.spriteMaterial.opacity > 0.001
    if (glow.lanternMaterial) {
      glow.lanternMaterial.emissiveIntensity = glow.lanternIntensity * gate
    }
  }
  // 这一帧有没有推进/应用飞行动画——调用方据此决定要不要叠加离地间隙（停机时不叠）。
  return animating
}
