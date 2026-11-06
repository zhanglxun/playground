import { addRainbowWheelSkin } from './facilityModels/rainbowWheelSkin'
import * as THREE from 'three'

import type { FacilityDefinition, FacilityInstance } from '../../domain/facilities/Facility'
import { getRotatedFootprint } from '../../domain/facilities/Facility'
import { MapGrid, type GridCoordinate } from '../../domain/world/MapGrid'
import {
  createM3LargeRideModel,
  type LargeRideModel,
  type M3LargeRideModelKey,
} from './m3/LargeRideModels'
import {
  addMesh,
  createFacilityModelParts,
  createMaterial,
  disposeFacilityModelParts,
} from './facilityModels/facilityModelCtx'
import { addEntranceMarker, createEntranceMaterial } from './facilityModels/facilityEntranceMarker'
import { FACILITY_MODEL_REGISTRY } from './facilityModels/facilityModelRegistry'
import {
  computeGlowPulse,
  computeNightFactor,
  tickFacilityModel,
} from './facilityModels/facilityModelRuntime'
import type { FacilityModelParts, FacilityWaterfront } from './facilityModels/facilityModelTypes'
import { pruneSubTexelShadowCasters } from '../shadowBudget'
import { FacilityWakes } from './facilityWakes'
import { resolveFacilityWaterfront } from './facilityWaterfront'
import type { FacilitySkinOverride } from '../../themes/types'

/**
 * One facility standing in the park: the built model (`parts`, from a
 * registry builder or the inline fallback chain) plus the two things the
 * renderer owns on top of it — the entrance marker's shared material and,
 * for the two M3 large rides, a self-driving `LargeRideModel`.
 *
 * The theme skin layer and the entrance marker deliberately append into the
 * same `parts` record rather than keeping their own resource lists: they are
 * just more meshes, and sharing one dispose path and one highlight path is
 * simpler than three parallel tables.
 * See docs/planning/milestones/L2-设施模型注册表化-实施计划.md §2.5.
 */
/**
 * How far past the grid a sightseeing ride may fly, in world units.
 *
 * The grid is where things can be *built*, not where the world stops being
 * drawn: every theme renders scenery well beyond it — New Zealand's ocean
 * "runs to the fog", Sydney has its skyline, Egypt its dunes. Clamping tours
 * at the grid edge therefore punished exactly the placements that would have
 * looked best: a balloon on the coast got its range cut in half rather than
 * being allowed out over the water it was built to overlook.
 *
 * So the clamp allows overshooting the grid by this much instead of shrinking
 * inside it. It still bounds the tour — a ride cannot wander off into
 * undrawn space — it just stops treating the buildable area as a fence.
 */
const WORLD_TOUR_SCENERY_ALLOWANCE = 30

/** 设施模型的高度等绝对值是按这个格宽调的（翡翠孤峰、环礁、悉尼等主题都是 2）。 */
const NOMINAL_MODEL_CELL_SIZE = 2

interface RenderedFacility {
  skinId: string | null
  /**
   * 水上设施按建造时的位置/朝向解析码头，挪动后要重建；其余设施为 null，挪动只改摆放。
   */
  waterfrontKey: string | null
  /** 水上设施在世界空间里拖出的尾浪；没有 `wakeSources` 的设施为 null。 */
  wakes: FacilityWakes | null
  parts: FacilityModelParts
  entranceMaterial: THREE.MeshStandardMaterial
  largeRideModel: LargeRideModel | null
  /** 飞行设施当前叠加的离地抬升（世界单位，平滑）。 */
  airLift: number
  /** 上一帧的世界水平位置，用来估速度做前瞻；null 表示还没有。 */
  airPrevious: { x: number; z: number } | null
}

/**
 * 飞行设施的离地间隙：机身中心至少比"周围最高地面"高这么多（世界单位）。
 *
 * 直升机/飞机的巡航高度是**相对自己的停机坪**定的，环线又能扫到 2 倍半径之外。地形平的主题
 * 没有问题；翡翠孤峰的山高 48，环线一扫过山腰机身就在岩壁里了（2026-09-30 用户截图）。
 */
const AIRBORNE_TERRAIN_CLEARANCE = 5
/** 取机身周围这个半径内的最高地面，而不是脚下一点：旋翼和机身有水平范围，沟谷起伏也不该让机身上下抖。 */
const AIRBORNE_SAMPLE_RADIUS = 6
/** 抬升的响应：地面升高时要快（不然先钻进去再抬），降下来时慢（不然随沟谷上下抖）。 */
const AIRBORNE_LIFT_RISE_SECONDS = 0.3
const AIRBORNE_LIFT_FALL_SECONDS = 1.6
/** 前瞻：除了当前位置，也看"按当前水平速度再飞这么久之后"的地面。飞机比直升机快得多，光看脚下来不及爬坡。 */
const AIRBORNE_LOOKAHEAD_SECONDS = 0.7

/** 飞行动画里"高度相对起点、路线又可能扫过山"的几类：直升机、飞机、滑翔伞、热气球。 */
const AIRBORNE_KINDS: ReadonlySet<string> = new Set([
  'heli-tour',
  'runway-flight',
  'glide-soar',
  'balloon-drift',
])

const airbornePosition = new THREE.Vector3()
const airborneScale = new THREE.Vector3()

export class PlacedFacilityRenderer {
  private readonly rendered = new Map<string, RenderedFacility>()
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private selectedFacilityId: string | null = null
  /** Wall-clock accumulator for effects that run whether or not a ride does. */
  private clockSeconds = 0

  constructor(
    private readonly scene: THREE.Scene,
    private readonly grid: MapGrid,
    private readonly definitions: Readonly<Record<string, FacilityDefinition>>,
    private readonly groundSurfaceY: number,
    private readonly skinDefinitions: Readonly<Record<string, FacilitySkinOverride>> = {},
    /** 水面高度（世界 Y）。只有水上设施用得到；缺省时当作与地面齐平。 */
    private readonly waterLevel: number = groundSurfaceY,
    private readonly previewOnly = false,
    /** 水面固定标记物（世界 x, z），水上设施的远足航线绕开它们。见 `WorldDefinition.waterMarkers`。 */
    private readonly waterMarkers: readonly (readonly [number, number])[] = [],
    /** 世界地形高度采样器。只配了的主题（翡翠孤峰）的飞行设施才做离地间隙，见 `WorldDefinition.terrainHeightAt`。 */
    private readonly terrainHeightAt?: (x: number, z: number) => number,
  ) {}

  sync(
    instances: readonly FacilityInstance[],
    skinSelections: Readonly<Record<string, string>> = {},
  ): void {
    const activeIds = new Set(instances.map((instance) => instance.id))

    for (const [facilityId, rendered] of this.rendered) {
      if (!activeIds.has(facilityId)) this.removeRendered(facilityId, rendered)
    }

    instances.forEach((instance) => {
      const definition = this.definitions[instance.definitionId]
      if (!definition) return

      const skinId = skinSelections[instance.id] ?? null
      const waterfrontKey = definition.waterfront
        ? `${instance.gridPosition.x}:${instance.gridPosition.y}:${instance.rotation}`
        : null
      const existing = this.rendered.get(instance.id)
      if (existing && (existing.skinId !== skinId || existing.waterfrontKey !== waterfrontKey))
        this.removeRendered(instance.id, existing)
      const rendered =
        this.rendered.get(instance.id) ??
        this.createRendered(instance.id, definition, skinId, instance)
      this.positionRendered(rendered.parts.group, instance, definition)
      this.applyRuntimeState(rendered, instance)
    })

    this.applySelectionHighlight()
  }

  /**
   * Pushes the state that changes *between* builds — whether the ride is
   * running, whether its entrance is still connected — onto facilities that
   * are already in the scene.
   *
   * This exists separately from `sync()` because `sync()` only runs on
   * build/demolish/move, while a ride's status cycles idle → boarding →
   * safety-check → running → unloading → cleaning many times between those
   * events (FacilitySystem mutates the instance in place). Without a
   * per-frame refresh the `running` flag stays latched at whatever it was
   * during the last build, so animated rides sit frozen on their pads while
   * the HUD reports 运行中 and revenue keeps accruing — the hot air balloon
   * bug from M11 play testing, which in fact affected every animated ride.
   *
   * Deliberately does not re-position or rebuild anything: position only
   * changes on a move, which goes through `sync()` anyway.
   */
  refreshRuntimeState(instances: readonly FacilityInstance[]): void {
    for (const instance of instances) {
      const rendered = this.rendered.get(instance.id)
      if (rendered) this.applyRuntimeState(rendered, instance)
    }
  }

  private applyRuntimeState(rendered: RenderedFacility, instance: FacilityInstance): void {
    const connected = instance.status !== 'closed' && Boolean(instance.entranceNodeId)
    rendered.entranceMaterial.color.setHex(connected ? 0x43cc72 : 0xf05a52)
    rendered.entranceMaterial.emissive.setHex(connected ? 0x165a31 : 0x6e1717)
    const running = instance.status === 'running'
    if (rendered.parts.animatedRoot) rendered.parts.animatedRoot.userData.running = running
    if (rendered.largeRideModel) rendered.largeRideModel.group.userData.running = running
  }

  pickFacility(event: MouseEvent, camera: THREE.Camera, canvas: HTMLCanvasElement): string | null {
    const bounds = canvas.getBoundingClientRect()
    this.pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.pointer, camera)

    const intersections = this.raycaster.intersectObjects(
      [...this.rendered.values()].map(({ parts }) => parts.group),
      true,
    )
    const first = intersections[0]?.object
    if (!first) return null

    let current: THREE.Object3D | null = first
    while (current) {
      if (typeof current.userData.facilityId === 'string') return current.userData.facilityId
      current = current.parent
    }
    return null
  }

  setSelected(facilityId: string | null): void {
    this.selectedFacilityId = facilityId
    this.applySelectionHighlight()
  }

  setVisible(facilityId: string, visible: boolean): void {
    const rendered = this.rendered.get(facilityId)
    if (rendered) rendered.parts.group.visible = visible
  }

  /**
   * World-space position of this facility's moving part, for the camera
   * follow feature. Returns null once the facility is demolished, or for
   * facility types with no animated part. See
   * docs/design/specs/相机跟随视角规范.md.
   */
  getFollowWorldPosition(facilityId: string): THREE.Vector3 | null {
    const rendered = this.rendered.get(facilityId)
    if (!rendered) return null
    const target = rendered.parts.followTarget ?? rendered.largeRideModel?.followTarget ?? null
    if (!target) return null
    return target.getWorldPosition(new THREE.Vector3())
  }

  /**
   * @param daylight 0 = night, 1 = full daylight, from the weather system.
   *   Defaults to full daylight so callers that don't have (or care about)
   *   the day/night signal keep their previous behaviour.
   * @param dayFraction 0~1 through the day, 0 and 1 both midnight. Drives
   *   clock faces. This is `WeatherState.dayFraction` — the *effective* one,
   *   which the player may have pinned — not the true elapsed time, so a
   *   park pinned to 深夜 has a clock tower reading midnight.
   */
  update(deltaSeconds: number, daylight = 1, dayFraction = 0.5): void {
    this.clockSeconds += deltaSeconds
    // Both are park-wide: computed once here and shared across every
    // facility, which is also why `tickFacilityModel` takes them as
    // arguments instead of deriving them per model.
    const nightFactor = computeNightFactor(daylight)
    const pulse = computeGlowPulse(this.clockSeconds)

    for (const rendered of this.rendered.values()) {
      const running =
        rendered.parts.animatedRoot?.userData.running === true ||
        rendered.largeRideModel?.group.userData.running === true
      const animating = tickFacilityModel(
        rendered.parts,
        deltaSeconds,
        running,
        nightFactor,
        pulse,
        dayFraction,
      )
      if (this.terrainHeightAt) this.keepAboveTerrain(rendered, animating, deltaSeconds)
      rendered.largeRideModel?.update(deltaSeconds, running)
      if (rendered.wakes) {
        rendered.parts.group.updateMatrixWorld(true)
        rendered.wakes.update(this.clockSeconds, deltaSeconds)
      }
    }
  }

  /**
   * 让飞行设施（直升机、飞机、滑翔伞、热气球）在飞行中不钻进地形。
   *
   * 只在**地面比停机坪高**的地方起作用（`rise`）：平地上、起降段、停机时抬升为 0，所以不会
   * 影响停机坪一带的起飞与降落。抬升叠加在这一帧刚写好的动画位置上（停机帧不写位置，
   * 所以停机时把抬升清零，免得下次起飞带着残值）。
   */
  private keepAboveTerrain(rendered: RenderedFacility, animating: boolean, deltaSeconds: number) {
    const { animatedRoot, animation, group } = rendered.parts
    const terrainHeightAt = this.terrainHeightAt
    if (!terrainHeightAt || !animatedRoot || !animation) return
    if (!AIRBORNE_KINDS.has(animation.kind)) return
    if (!animating) {
      rendered.airLift = 0
      rendered.airPrevious = null
      return
    }
    // 动画根不一定是设施组的直接子节点（双翼飞机中间还隔着一层带自己变换的节点），
    // 不能拿局部坐标直接 `group.localToWorld`。`getWorldPosition` 会沿父链重算。
    animatedRoot.getWorldPosition(airbornePosition)
    const { x, y, z } = airbornePosition
    // 水平速度（世界单位/秒），由相邻两帧位置估出；第一帧没有就当 0。
    const previous = rendered.airPrevious
    const vx = previous && deltaSeconds > 0 ? (x - previous.x) / deltaSeconds : 0
    const vz = previous && deltaSeconds > 0 ? (z - previous.z) / deltaSeconds : 0
    rendered.airPrevious = { x, z }
    // 当前位置与前瞻位置，各取周围一圈的最高地面。
    let ground = -Infinity
    for (const [cx, cz] of [
      [x, z],
      [x + vx * AIRBORNE_LOOKAHEAD_SECONDS, z + vz * AIRBORNE_LOOKAHEAD_SECONDS],
    ] as const) {
      ground = Math.max(ground, terrainHeightAt(cx, cz))
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2
        ground = Math.max(
          ground,
          terrainHeightAt(
            cx + Math.cos(angle) * AIRBORNE_SAMPLE_RADIUS,
            cz + Math.sin(angle) * AIRBORNE_SAMPLE_RADIUS,
          ),
        )
      }
    }
    const padGround = terrainHeightAt(group.position.x, group.position.z)
    const rise = Math.max(0, ground - padGround)
    const gate = THREE.MathUtils.smoothstep(rise, 0.5, 3)
    const target = gate * Math.max(0, rise + AIRBORNE_TERRAIN_CLEARANCE - (y - padGround))
    const seconds =
      target > rendered.airLift ? AIRBORNE_LIFT_RISE_SECONDS : AIRBORNE_LIFT_FALL_SECONDS
    rendered.airLift += (target - rendered.airLift) * (1 - Math.exp(-deltaSeconds / seconds))
    // 抬升是世界单位；动画根的父节点若有缩放，要换算回局部单位。
    const parentScale = animatedRoot.parent ? animatedRoot.parent.getWorldScale(airborneScale).y : 1
    animatedRoot.position.y += rendered.airLift / (parentScale || 1)
  }

  dispose(): void {
    for (const [facilityId, rendered] of this.rendered) {
      this.removeRendered(facilityId, rendered)
    }
  }

  /**
   * How far this instance may actually roam, as opposed to how far its
   * definition would like to (`flightRange`, see M13 §11).
   *
   * A sightseeing ride built in the middle of the park should tour the park;
   * the same ride built at the very edge must not wander off into undrawn
   * space. So the declared range is clamped by the facility's own distance to
   * the grid's edge, plus the scenery apron every theme draws beyond it
   * (`WORLD_TOUR_SCENERY_ALLOWANCE`) — near the boundary the loop quietly
   * shrinks rather than leaving the world.
   */
  private resolveFlightRange(definition: FacilityDefinition, gridPosition: GridCoordinate): number {
    const desired = definition.flightRange ?? 0
    if (desired <= 0) return 0
    const centre = this.grid.gridToWorld(gridPosition)
    const toEdge = Math.min(
      centre.x - this.grid.originWorldX,
      this.grid.originWorldX + this.grid.width * this.grid.cellSize - centre.x,
      centre.z - this.grid.originWorldZ,
      this.grid.originWorldZ + this.grid.height * this.grid.cellSize - centre.z,
    )
    return Math.max(0, Math.min(desired, toEdge + WORLD_TOUR_SCENERY_ALLOWANCE))
  }

  private resolveWaterfront(
    definition: FacilityDefinition,
    instance: Pick<FacilityInstance, 'gridPosition' | 'rotation'>,
  ): FacilityWaterfront | null {
    return resolveFacilityWaterfront(
      this.grid,
      instance,
      definition,
      this.waterLevel - this.groundSurfaceY,
      this.waterMarkers,
    )
  }

  /** 模型整体缩放：实际格宽 / 标称格宽。航线、水岸类设施按世界坐标取尺寸，不缩放。 */
  private modelScaleFor(definition: FacilityDefinition): number {
    if (definition.flightRange || definition.waterfront) return 1
    return this.grid.cellSize / NOMINAL_MODEL_CELL_SIZE
  }

  private createRendered(
    facilityId: string,
    definition: FacilityDefinition,
    skinId: string | null,
    instance: Pick<FacilityInstance, 'gridPosition' | 'rotation'>,
  ): RenderedFacility {
    const gridPosition = instance.gridPosition
    const entranceMaterial = createEntranceMaterial()
    // 模型的高度、柱径、招牌等都是按 cellSize 2 的主题调的绝对值，只有宽深随占地走。
    // 珊瑚群岛 cellSize 为 1：直接喂占地宽深，宽度砍半、高度不变，设施就被拉成瘦高条。
    // 所以按"标称格宽 2"造模型，再整体等比缩放到实际格宽，形状与翡翠孤峰等一致。
    // 有航线/水岸要求的设施（滑翔伞、水上摩托等）的尺寸本来就按世界坐标取，不能缩放。
    const modelScale = this.modelScaleFor(definition)
    const modelCell = this.grid.cellSize / modelScale
    const worldWidth = definition.footprint.width * modelCell
    const worldDepth = definition.footprint.height * modelCell
    const flightRange = this.resolveFlightRange(definition, gridPosition)
    const waterfront = this.resolveWaterfront(definition, instance)

    // Every facility model now comes from the registry — the inline builders
    // and the `if/else` chain that used to live here are gone (L2 phase two).
    // The two M3 large rides are the sole exception: they predate the
    // registry, already have an equivalent shape in `m3/LargeRideModels.ts`,
    // and drive their own per-frame update, so they are resolved separately
    // rather than wrapped into a `FacilityModelBuilder`.
    const builder = FACILITY_MODEL_REGISTRY[definition.modelKey]
    const parts = builder
      ? builder({ definition, worldWidth, worldDepth, facilityId, flightRange, waterfront })
      : createFacilityModelParts(`Facility ${facilityId}`)

    const rendered: RenderedFacility = {
      skinId,
      waterfrontKey: definition.waterfront
        ? `${gridPosition.x}:${gridPosition.y}:${instance.rotation}`
        : null,
      parts,
      entranceMaterial,
      largeRideModel: null,
      airLift: 0,
      airPrevious: null,
      wakes:
        !this.previewOnly && parts.wakeSources?.length
          ? new FacilityWakes(this.scene, this.grid, this.waterLevel, parts.wakeSources)
          : null,
    }
    parts.group.name = `Facility ${facilityId}`
    parts.group.userData.facilityId = facilityId
    // The range this instance actually got, after the map-edge clamp. Recorded
    // so it is visible in a scene inspector and assertable in tests without
    // reaching into whatever shape each builder turned it into.
    parts.group.userData.flightRange = flightRange

    if (!builder) {
      const model = createM3LargeRideModel(
        definition.modelKey as M3LargeRideModelKey,
        worldWidth,
        worldDepth,
      )
      rendered.largeRideModel = model
      parts.group.add(model.group)
    }

    this.createThemeSkinDetails(parts, definition, skinId, modelCell)
    addEntranceMarker(parts, entranceMaterial, definition, modelCell)
    if (modelScale !== 1) parts.group.scale.setScalar(modelScale)

    parts.group.traverse((object) => {
      object.userData.facilityId = facilityId
    })
    // 设施模型是全场投影物的大头（埃及 1,203 个投影物里绝大多数来自这里），而
    // `addMesh()` / `m3` 的 `mesh()` 对每个部件都无差别写死 `castShadow`。把投不出
    // 一个阴影纹素的部件摘掉，见 `shadowBudget.ts`。
    pruneSubTexelShadowCasters(parts.group)
    this.scene.add(parts.group)
    this.rendered.set(facilityId, rendered)
    return rendered
  }

  private createThemeSkinDetails(
    parts: FacilityModelParts,
    definition: FacilityDefinition,
    skinId: string | null,
    modelCell: number,
  ): void {
    if (!skinId) return
    parts.group.userData.facilitySkinId = skinId
    const width = definition.footprint.width * modelCell
    const depth = definition.footprint.height * modelCell
    const visual = this.skinDefinitions[skinId]?.visual

    // Theme data owns the visible treatment. This avoids growing an
    // ever-longer hard-coded list of skin ids in the renderer.
    if (visual?.detail === 'rainbow-wheel') {
      addRainbowWheelSkin(parts, width)
      return
    }
    if (visual) {
      const primary = createMaterial(parts, visual.primaryColor)
      const secondary = createMaterial(parts, visual.secondaryColor)
      const accent = createMaterial(parts, visual.accentColor)
      accent.emissive.setHex(visual.accentColor)
      accent.emissiveIntensity = 0.35
      if (visual.detail === 'carousel-crown') {
        addMesh(
          parts,
          new THREE.TorusGeometry(Math.min(width, depth) * 0.43, 0.1, 8, 24),
          primary,
          0,
          Math.min(width, depth) * 0.7,
          0,
          parts.group,
          new THREE.Euler(Math.PI / 2, 0, 0),
        )
        for (const x of [-width * 0.34, width * 0.34]) {
          addMesh(parts, new THREE.ConeGeometry(0.2, 0.46, 8), secondary, x, 1.92, -depth * 0.36)
          addMesh(parts, new THREE.SphereGeometry(0.13, 8, 6), accent, x, 2.18, -depth * 0.36)
        }
      } else if (visual.detail === 'kiosk-awning') {
        addMesh(
          parts,
          new THREE.BoxGeometry(width * 0.94, 0.16, depth * 0.42),
          primary,
          0,
          1.58,
          -depth * 0.2,
        )
        for (const x of [-width * 0.3, width * 0.3]) {
          addMesh(
            parts,
            new THREE.CylinderGeometry(0.055, 0.055, 0.56, 8),
            secondary,
            x,
            1.3,
            -depth * 0.2,
          )
          addMesh(parts, new THREE.SphereGeometry(0.1, 8, 6), accent, x, 1.78, -depth * 0.42)
        }
      } else {
        addMesh(
          parts,
          new THREE.CylinderGeometry(width * 0.42, width * 0.42, 0.08, 20),
          primary,
          0,
          0.05,
          0,
        )
        addMesh(
          parts,
          new THREE.TorusGeometry(width * 0.34, 0.05, 8, 20),
          secondary,
          0,
          0.1,
          0,
          parts.group,
          new THREE.Euler(Math.PI / 2, 0, 0),
        )
        addMesh(parts, new THREE.SphereGeometry(0.12, 8, 6), accent, 0, 0.38, 0)
      }
      return
    }

    if (skinId === 'art-carousel') {
      const gold = createMaterial(parts, 0xd3a849)
      const burgundy = createMaterial(parts, 0x8f3045)
      addMesh(
        parts,
        new THREE.TorusGeometry(Math.min(width, depth) * 0.43, 0.1, 8, 24),
        gold,
        0,
        Math.min(width, depth) * 0.7,
        0,
        parts.group,
        new THREE.Euler(Math.PI / 2, 0, 0),
      )
      for (const x of [-width * 0.34, width * 0.34]) {
        addMesh(parts, new THREE.BoxGeometry(0.12, 1.4, 0.12), gold, x, 1.05, -depth * 0.36)
        addMesh(parts, new THREE.BoxGeometry(0.62, 0.42, 0.08), burgundy, x, 1.55, -depth * 0.36)
      }
      return
    }

    if (skinId === 'riverside-wheel') {
      const iron = createMaterial(parts, 0x315e59)
      const flower = createMaterial(parts, 0xa63f57)
      const gold = createMaterial(parts, 0xcaa557)
      for (const x of [-width * 0.32, width * 0.32]) {
        addMesh(
          parts,
          new THREE.BoxGeometry(width * 0.22, 0.48, depth * 0.18),
          iron,
          x,
          0.3,
          depth * 0.36,
        )
        addMesh(parts, new THREE.SphereGeometry(0.22, 8, 6), flower, x, 0.68, depth * 0.36)
      }
      addMesh(
        parts,
        new THREE.TorusGeometry(width * 0.34, 0.1, 8, 20, Math.PI),
        gold,
        0,
        width * 0.35,
        depth * 0.4,
      )
      return
    }

    if (skinId === 'ocean-ferris-wheel') {
      const navy = createMaterial(parts, 0x1f3a5f)
      const white = createMaterial(parts, 0xf2f4f6)
      for (const x of [-width * 0.32, width * 0.32]) {
        addMesh(
          parts,
          new THREE.BoxGeometry(width * 0.2, 0.5, depth * 0.18),
          navy,
          x,
          0.32,
          depth * 0.36,
        )
        addMesh(parts, new THREE.SphereGeometry(0.18, 8, 6), white, x, 0.55, depth * 0.36 + 0.1)
      }
      addMesh(
        parts,
        new THREE.TorusGeometry(width * 0.34, 0.09, 8, 20, Math.PI),
        white,
        0,
        width * 0.35,
        depth * 0.4,
      )
      return
    }

    if (skinId === 'jungle-carousel') {
      const terracotta = createMaterial(parts, 0xa8613c)
      const leafGreen = createMaterial(parts, 0x5f8a4f)
      addMesh(
        parts,
        new THREE.TorusGeometry(Math.min(width, depth) * 0.43, 0.1, 8, 24),
        terracotta,
        0,
        Math.min(width, depth) * 0.7,
        0,
        parts.group,
        new THREE.Euler(Math.PI / 2, 0, 0),
      )
      for (const x of [-width * 0.34, width * 0.34]) {
        addMesh(parts, new THREE.SphereGeometry(0.32, 8, 6), leafGreen, x, 1.65, -depth * 0.36)
      }
      return
    }

    if (skinId === 'water-town-ice-cream-kiosk') {
      const greyBrick = createMaterial(parts, 0x8d8880)
      const vermillion = createMaterial(parts, 0xb23a2f)
      addMesh(
        parts,
        new THREE.BoxGeometry(width * 0.9, 0.14, depth * 0.35),
        greyBrick,
        0,
        1.55,
        -depth * 0.2,
      )
      for (const x of [-width * 0.28, width * 0.28]) {
        addMesh(
          parts,
          new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8),
          vermillion,
          x,
          1.3,
          -depth * 0.2,
        )
      }
      return
    }

    if (skinId === 'lion-dance-carousel') {
      const red = createMaterial(parts, 0xb23a2f)
      const gold = createMaterial(parts, 0xd9a840)
      addMesh(
        parts,
        new THREE.TorusGeometry(Math.min(width, depth) * 0.43, 0.11, 8, 24),
        gold,
        0,
        Math.min(width, depth) * 0.7,
        0,
        parts.group,
        new THREE.Euler(Math.PI / 2, 0, 0),
      )
      for (const x of [-width * 0.32, width * 0.32]) {
        addMesh(parts, new THREE.SphereGeometry(0.3, 8, 6), red, x, 1.6, -depth * 0.36)
        addMesh(parts, new THREE.ConeGeometry(0.16, 0.3, 8), gold, x, 1.95, -depth * 0.36)
      }
      return
    }

    if (skinId === 'desert-observation-tower') {
      const gold = createMaterial(parts, 0xe8c96a)
      const lapis = createMaterial(parts, 0x2f5f8c)
      const towerHeight = Math.min(width, depth) * 2.2
      addMesh(parts, new THREE.ConeGeometry(0.5, 0.9, 4), gold, 0, towerHeight + 0.45, 0)
      for (const x of [-width * 0.3, width * 0.3]) {
        addMesh(parts, new THREE.BoxGeometry(0.1, 1.1, 0.7), lapis, x, towerHeight * 0.55, 0)
      }
      return
    }

    if (skinId === 'market-carousel') {
      const terracotta = createMaterial(parts, 0xc9432f)
      const camelTan = createMaterial(parts, 0xc9a06a)
      addMesh(
        parts,
        new THREE.TorusGeometry(Math.min(width, depth) * 0.43, 0.1, 8, 24),
        terracotta,
        0,
        Math.min(width, depth) * 0.7,
        0,
        parts.group,
        new THREE.Euler(Math.PI / 2, 0, 0),
      )
      for (const x of [-width * 0.32, width * 0.32]) {
        addMesh(parts, new THREE.SphereGeometry(0.22, 8, 6), camelTan, x, 1.7, -depth * 0.36)
        addMesh(parts, new THREE.SphereGeometry(0.14, 6, 5), camelTan, x, 2.0, -depth * 0.36)
      }
    }
  }

  /**
   * P3-direction carousel: real horse-shaped mounts (body, neck, head, ears,
   * mane, tail, galloping legs, saddle) instead of the plain box "seats" the
   * facility shipped with, plus a layered canopy, roof-rim string lights, a
   * perimeter fence with an entrance/exit gap, and a paved forecourt — the
   * same "segmented structure + secondary detail + entrance treatment" plan
   * used for the ferris wheel (see `LargeRideModels.createFerrisWheelModel`)
   * and the Sydney lighthouse. Each mount also gallops independently of the
   * others via `carousel-gallop`'s per-child bob, echoing how the ferris
   * wheel's cabins stay upright while their parent wheel turns.
   */

  /**
   * A flat disc alone reads as an easy-to-miss dot from the game's elevated
   * default camera. Adding a pole + flag gives the entrance a vertical
   * silhouette that's visible from any zoom level, while still sharing the
   * same red/green connection-state material as before. See
   * docs/design/reviews/2026-07-21-场景建筑与建造菜单体验评审.md P2 第 10 条.
   */

  private positionRendered(
    group: THREE.Group,
    instance: FacilityInstance,
    definition: FacilityDefinition,
  ): void {
    const footprint = getRotatedFootprint(definition.footprint, instance.rotation)
    const centerX =
      this.grid.originWorldX + (instance.gridPosition.x + footprint.width / 2) * this.grid.cellSize
    const centerZ =
      this.grid.originWorldZ + (instance.gridPosition.y + footprint.height / 2) * this.grid.cellSize

    group.position.set(centerX, this.groundSurfaceY, centerZ)
    group.rotation.y = THREE.MathUtils.degToRad(-instance.rotation)
  }

  private applySelectionHighlight(): void {
    for (const [facilityId, rendered] of this.rendered) {
      const selected = facilityId === this.selectedFacilityId
      rendered.parts.materials.forEach((material) => {
        material.emissive.setHex(selected ? 0x3e8c6b : 0x000000)
        material.emissiveIntensity = selected ? 0.42 : 0
      })
    }
  }

  private removeRendered(facilityId: string, rendered: RenderedFacility): void {
    this.scene.remove(rendered.parts.group)
    rendered.largeRideModel?.dispose()
    rendered.wakes?.dispose()
    // Also releases the nightGlow materials, which deliberately live outside
    // `parts.materials` — see `NightGlow`.
    disposeFacilityModelParts(rendered.parts)
    this.rendered.delete(facilityId)
  }
}
