import type { CarnivalPreviewMotion } from '../carnival/carnivalPreviewAnimation'
import * as THREE from 'three'

import type { FacilityDefinition } from '../../../domain/facilities/Facility'
import type { LaneExcursion } from '../waterCraftMotion'

/**
 * Per-facility decorative motion. Each kind maps to a distinct physical
 * behaviour (spin in place, travel up/down a mast, drift along a path) so
 * rides read as doing what they are instead of sharing one generic spin.
 * See docs/design/specs/设施动效规范.md.
 *
 * Moved here from `PlacedFacilityRenderer` (where it was a non-exported
 * local type) so facility model builders and the model gallery can both
 * name it — see docs/planning/milestones/L2-设施模型注册表化-实施计划.md §2.3.
 */
export type RideAnimation =
  | { kind: 'carnival'; motions: readonly CarnivalPreviewMotion[] }
  | { kind: 'spin'; speed: number }
  | {
      kind: 'vertical-bob'
      baseY: number
      travel: number
      heightFraction: (elapsedSeconds: number) => number
    }
  | { kind: 'orbit-path'; semiAxisX: number; semiAxisZ: number; baseY: number }
  | {
      /**
       * Free-flying hot air balloon: climb, wander on the wind (deliberately
       * allowed to overhang the footprint), settle back over the pad,
       * descend. `yawSpeed` is a very slow spin about the balloon's own
       * axis — real balloons rotate lazily as they drift.
       * See `hotAirBalloonDriftPose`.
       */
      kind: 'balloon-drift'
      restY: number
      cruiseY: number
      driftRadius: number
      yawSpeed: number
    }
  | {
      /**
       * A soaring paraglider: a figure-eight at altitude, rising and falling
       * through the lap and banking into each turn. Distinct from
       * `orbit-path` (one flat ellipse at constant height), which reads as a
       * carousel arm on a long boom rather than a wing riding the air.
       * See `paraglidingSoarPose`.
       */
      kind: 'glide-soar'
      radiusX: number
      radiusZ: number
      cruiseY: number
      riseY: number
    }
  | {
      /**
       * Whole-ride spin plus an independent per-mount gallop bob, read from
       * `bobPhase`/`baseY` stashed on each direct child of the animated root
       * — only the horse-and-pole assemblies carry those, so the platform,
       * canopy and fence stay put while the mounts rise and fall out of
       * step with each other. See docs/design/specs/设施动效规范.md.
       */
      kind: 'carousel-gallop'
      spinSpeed: number
      bobAmplitude: number
      bobSpeed: number
    }
  | {
      /**
       * A sightseeing helicopter: a **vertical** lift off its pad, one lap of
       * a pad-tangent circuit, and a vertical settle back onto the same pad.
       *
       * Deliberately not `glide-soar` with a gentler bank (M13 §2 decision
       * four, overturned during review): the vertical takeoff and landing are
       * what make it read as a helicopter at all, and a machine that never
       * returns to its own pad leaves that pad meaningless. Reusing the
       * figure-eight would also have put two rides with the same silhouette
       * of motion in the same build menu.
       * See `helicopterTourPose`.
       */
      kind: 'heli-tour'
      restY: number
      cruiseY: number
      /** Excursion on X is 2 × this — see `padTangentCircuit`. */
      radiusX: number
      radiusZ: number
      riseY: number
    }
  | {
      /**
       * A biplane working a short strip: accelerate down the runway, climb
       * away, sweep a half circuit over the park, turn final, land on the
       * reciprocal and pivot at the threshold ready to go again.
       *
       * Distinct from every other flight kind because it **starts and ends on
       * the ground, moving**. The balloon and the helicopter leave their pads
       * vertically and the glider never lands at all; this one only reads as
       * an aircraft if the take-off roll and the roll-out are visible.
       * See `runwayFlightPose`.
       */
      kind: 'runway-flight'
      runwayLength: number
      restY: number
      cruiseY: number
      radiusX: number
      radiusZ: number
    }
  | {
      /**
       * 水上飞机：码头外水面滑跑起飞，接上以岛心为圆心的大圆绕岛一整圈，转回航道
       * **逆向**触水，滑回码头外的停靠点原地掉头。整个动作在航道坐标系里：原点是停靠点，
       * +Z 朝外海；`orbitX/Z` 是绕行圆心在航道坐标里的位置。见 `seaplaneCircuitPose`。
       */
      kind: 'seaplane-circuit'
      laneLength: number
      restY: number
      cruiseY: number
      orbitX: number
      orbitZ: number
      orbitRadius: number
    }
  | {
      /**
       * 摩托艇拖曳伞：艇出港慢慢放伞、在航道里跑一整个跑道形大圈、回程慢慢收伞停回码头。
       * 动画根本身不动，运行时按名字找 `Tow Boat` / `Tow Sail`（其下 `Tow Sail Canopy`
       * 随放伞程度张开）/ `Tow Line` 分别摆放。见 `towParasailPose`。
       */
      kind: 'tow-parasail'
      turnRadius: number
      farZ: number
      nearZ: number
      restY: number
      sailHeight: number
      towLength: number
      excursion?: LaneExcursion | null
    }
  | {
      /**
       * 水上摩托：一趟 = 设施一轮运行。三台艇从浮码头外的泊位错开出港，各跑一条每趟
       * 重新随机的路线，再按顺序靠回泊位——趟与趟之间停在码头边。每台是动画根的直接子节点，
       * 按 `userData.skiIndex` 对应泊位。见 `jetSkiRidePose`。
       */
      kind: 'jet-ski-ride'
      cycleSeconds: number
      courseNearZ: number
      courseFarZ: number
      halfWidth: number
      restY: number
      seed: number
      excursion?: LaneExcursion | null
    }

  | {
      /**
       * 金峰小火车：单向环线。`points` 是露在外面那段（设施局部坐标，西 → 东），两头在山里
       * 由长 `hiddenLength` 的暗线接上；列车在 `station` 那个折点停 `dwellSeconds`，再往东
       * 开一整圈回到月台。每节车厢是动画根的直接子节点，按 `userData.carIndex` 摆放。
       * 见 `railLoopCarPose`。
       */
      kind: 'rail-loop'
      points: readonly (readonly [number, number, number])[]
      westPortal: number
      eastPortal: number
      station: number
      hiddenLength: number
      carCount: number
      carSpacing: number
      dwellSeconds: number
      cycleSeconds: number
    }
  | {
      /**
       * 双峰索道：第一段 `valley → shoulder` 循环吊厢（`gondolaCount` 个，绕一圈一个周期），
       * 第二段 `shoulder → summit` 两节往返大厢（各半个周期，两头停靠 `tramDwellSeconds`）。
       * 车厢是动画根的直接子节点，按 `userData.ropewayLine`（`gondola` / `tram`）与
       * `userData.ropewayIndex` 摆放。坐标是设施局部坐标。见 `ropewayCabinPose`。
       */
      kind: 'aerial-ropeway'
      valley: readonly [number, number, number]
      shoulder: readonly [number, number, number]
      summit: readonly [number, number, number]
      gondolaSag: number
      tramSag: number
      side: number
      gondolaCount: number
      tramDwellSeconds: number
      cycleSeconds: number
    }

/**
 * A material that should brighten only while its facility is running — the
 * drop tower's gondola beacon, the tower's crown light — instead of glowing
 * at full intensity whether or not a visitor is riding.
 */
export interface RunningLight {
  material: THREE.MeshStandardMaterial
  litIntensity: number
  dimIntensity: number
}

/**
 * A sub-assembly that spins about its own axis while the facility runs — a
 * helicopter's main and tail rotors, a biplane's nose propeller.
 *
 * Deliberately *not* a `RideAnimation` kind. "Does this model have spinning
 * parts" and "what path does the whole model travel" are two independent
 * axes of variation: a rotor spins whether its helicopter is parked, hovering
 * or flying a circuit. Folding the former into the animation union would mean
 * a new kind for every combination — the mistake `carousel-gallop` already
 * made by hard-wiring per-child bobbing into one ride. This is a flat list on
 * the parts record, like `runningLights`, so any builder can opt in without
 * touching the animation contract.
 */
export interface SpinningPart {
  object: THREE.Object3D
  /** 自转轴：主旋翼是 'y'，尾旋翼是 'x'，机头螺旋桨是 'z'。 */
  axis: 'x' | 'y' | 'z'
  /** 弧度/秒。 */
  speed: number
}

/**
 * A facility's after-dark lighting, driven per frame from the weather
 * system's `daylight`: an additive halo sprite riding along with the moving
 * part, plus an optional surface that glows like a paper lantern from
 * within.
 *
 * Both are tracked here rather than in `FacilityModelParts.materials` for
 * the same reason `RunningLight` is: selection highlighting overwrites every
 * material in that list with the selection emissive and then blacks it out
 * on deselect, which would kill the lantern permanently. `SpriteMaterial`
 * additionally isn't a `MeshStandardMaterial`, so it could not live there
 * anyway — hence the dedicated disposal path in `disposeFacilityModelParts`.
 */
export interface NightGlow {
  sprite: THREE.Sprite
  spriteMaterial: THREE.SpriteMaterial
  spriteOpacity: number
  /** Envelope/shade material lit from inside after dark, if any. */
  lanternMaterial: THREE.MeshStandardMaterial | null
  lanternIntensity: number
  /** Multiplier applied while the facility is not running. */
  idleFactor: number
}

/**
 * Everything one built facility model owns: its scene graph, its GPU
 * resources, and the handful of slots the per-frame runtime reads.
 *
 * Deliberately a plain mutable record with no methods — builders stay pure
 * construction (easy to write, easy to unit test, no closure state), and the
 * single shared `tickFacilityModel()` owns all per-frame behaviour so the
 * game and the model gallery cannot drift apart. See
 * docs/planning/milestones/L2-设施模型注册表化-实施计划.md §2.1.
 */
/**
 * One clock face's two hands, each parented to a pivot whose local XY plane
 * is the dial plane. The runtime只需 set `rotation.z` —— 所有摆放朝向的
 * 三角计算都在建模时做完了，四个面共用同一套角度。
 */
export interface ClockDial {
  hour: THREE.Object3D
  minute: THREE.Object3D
}

export interface FacilityModelParts {
  readonly group: THREE.Group
  readonly geometries: THREE.BufferGeometry[]
  /**
   * The set selection highlighting walks. Deliberately excludes the
   * materials owned by `runningLights` and `nightGlow`: highlighting zeroes
   * every material's emissive colour on deselect with no way back, which
   * would permanently blacken a beacon's or lantern's own hue the first time
   * its facility was deselected.
   */
  readonly materials: THREE.MeshStandardMaterial[]
  /** Additional owned GPU resources for compiled/instanced models. */
  textures?: THREE.Texture[]
  instancedMeshes?: THREE.InstancedMesh[]
  emissiveAccents?: {
    material: THREE.MeshStandardMaterial
    color: number
    day: number
    night: number
  }[]
  readonly runningLights: RunningLight[]
  /**
   * Sub-assemblies spun about their own axis by the runtime (see
   * `SpinningPart`). Orthogonal to `animation` on purpose: a model may have
   * spinning parts and no animation (a windmill), an animation and no
   * spinning parts (a carousel), or both (a helicopter flying a circuit with
   * live rotors). Empty for everything that has neither.
   */
  readonly spinningParts: SpinningPart[]
  /**
   * 在水面上跑、要拖出尾浪的部件（船、水上摩托、贴水滑行的水上飞机）。
   *
   * 尾浪是**世界空间**的：已经画出去的白沫不能跟着船转，所以不能挂在模型里；游戏里由
   * `PlacedFacilityRenderer` 给每个部件配一套与巡游小艇同款的尾浪/船头浪/飞沫
   * （`createCoveWaterEffects`），逐帧按部件的世界位姿推进，部件离开水面就停止出浪。
   * `scale` 是按小艇（长约 3.7）折算的船身比例。画廊没有水，不画尾浪。
   */
  wakeSources?: { object: THREE.Object3D; scale: number }[]
  animatedRoot: THREE.Group | null
  animation: RideAnimation | null
  animationTime: number
  nightGlow: NightGlow | null
  /**
   * Clock faces driven by the in-game time of day. Empty for everything but
   * the clock tower.
   *
   * Deliberately a data slot rather than a `RideAnimation` kind: the hands
   * are not gated on `running` (a public facility never reports it — see
   * `FacilitySystem`), and they follow world time rather than an elapsed
   * animation clock, so they do not fit the animation contract at all.
   */
  readonly clockDials: ClockDial[]
  /**
   * World-space follow target for the camera follow feature (a gondola, a
   * coaster train, a balloon basket), or null for facilities with no single
   * moving part worth following. Defaults to `animatedRoot`.
   * See docs/design/specs/相机跟随视角规范.md.
   */
  followTarget: THREE.Object3D | null
  /**
   * 按时刻表运行、不等客满：动画一直走（小火车、索道这类观光交通）。缺省 false——
   * 其它游乐设施只在"运行中"那一段动，停客时开完这一圈就停。
   */
  scheduledService?: boolean
}

export interface FacilityModelBuildInput {
  definition: FacilityDefinition
  /**
   * `definition.footprint.width × grid.cellSize`. Builders size themselves
   * from their reserved world-space footprint rather than a fixed prop size
   * — see docs/design/specs/场景与设施尺度规范.md. This is the *only* thing
   * a builder needs from the renderer.
   */
  worldWidth: number
  /** `definition.footprint.height × grid.cellSize`. */
  worldDepth: number
  /**
   * Used by facilities whose look is deterministically derived from their
   * identity — the hot air balloon hashes it to pick a palette so a
   * reloaded save keeps the same colours (see `pickBalloonPalette`).
   */
  facilityId: string
  /**
   * How far this instance's decorative flight may roam from its own
   * footprint, in world units. Already resolved for the context by the
   * caller, so a builder can use it directly:
   *
   * - the game clamps `definition.flightRange` so a ride placed near the
   *   edge of the map tours a shorter loop instead of flying into the void;
   * - the model gallery clamps it to well inside one cell's spacing, or the
   *   aircraft would fly through the neighbouring models on display.
   *
   * Zero for everything that stays over its own plot. See M13 §11 — and note
   * the consequence: because the two contexts pass different numbers, the
   * gallery no longer validates the real tour radius. It validates the
   * model; the flight is judged in-game.
   */
  flightRange: number
  /**
   * 水上设施的码头与航道，已经换算到设施**局部**坐标（设施旋转已抵消）：
   * 码头从原点沿偏航 `heading` 伸出，`pierStart`/`dock` 是到原点的水平距离，
   * `waterY` 是水面相对设施原点（= `groundSurfaceY`）的高度，通常为负。
   *
   * 游戏里由渲染器按设施在图上的位置解析（`resolveWaterfrontRoute`），模型画廊没有
   * 地形、传 `null`，builder 退回一个贴着占地的示意布局——和 `flightRange = 0` 同理：
   * 画廊审的是模型，码头多长、朝哪边在游戏里验。
   */
  waterfront?: FacilityWaterfront | null
}

export interface FacilityWaterfront {
  heading: number
  pierStart: number
  dock: number
  waterY: number
  /**
   * 绕行观光的圆心（设施局部坐标）：地图中心，也就是岛心。水上飞机离水后绕它飞一整圈。
   * 缺省时各 builder 用贴着模型的示意航线。
   */
  tourCenter?: { x: number; z: number } | null
  /**
   * 沿岸远足弧线（设施局部坐标）：圆心同 `tourCenter`，`startAngle` 是码头端所在方位
   * （`atan2(z, x)`），`sweepPlus` / `sweepMinus` 是沿角度增大 / 减小方向各能开出去多少弧度。
   * 两边都开不出去时为 null。见 `WaterfrontRequirement.excursion`。
   */
  excursion?: { radius: number; startAngle: number; sweepPlus: number; sweepMinus: number } | null
  /** 附近水面上的固定标记物（浮标，设施局部坐标），远足航线要绕开。 */
  markers?: readonly { x: number; z: number }[]
}

export type FacilityModelBuilder = (input: FacilityModelBuildInput) => FacilityModelParts
