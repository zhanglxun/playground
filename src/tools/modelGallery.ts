import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { FACILITY_DEFINITIONS } from '../data/facilities'
import { M3_FACILITY_DEFINITIONS } from '../data/m3Facilities'
import type { DecorationDefinition } from '../domain/decorations/Decoration'
import type { FacilityCategory, FacilityDefinition } from '../domain/facilities/Facility'
import {
  DAY_CYCLE_LIGHTS,
  DAY_PHASES,
  MOONLIGHT_FRACTION,
  computePhaseWeights,
  computeSunDirection,
} from '../domain/weather/dayCycle'
import { ATOLL_BAY_RESORT_DECORATION_MODELS } from '../rendering/decorations/decorationModels/atollBayResortModels'
import { ATOLL_CORAL_DECORATION_MODELS } from '../rendering/decorations/decorationModels/atollCoralModels'
import { EGYPT_EXPLORATION_DECORATION_MODELS } from '../rendering/decorations/decorationModels/egyptExplorationModels'
import { EGYPT_MARKET_OASIS_DECORATION_MODELS } from '../rendering/decorations/decorationModels/egyptMarketOasisModels'
import { GUANGZHOU_LION_DANCE_DECORATION_MODELS } from '../rendering/decorations/decorationModels/guangzhouLionDanceModels'
import { GUANGZHOU_WATER_TOWN_DECORATION_MODELS } from '../rendering/decorations/decorationModels/guangzhouWaterTownModels'
import { NEW_ZEALAND_FOREST_DECORATION_MODELS } from '../rendering/decorations/decorationModels/newZealandForestModels'
import { NEW_ZEALAND_PASTURE_DECORATION_MODELS } from '../rendering/decorations/decorationModels/newZealandPastureModels'
import { SYDNEY_BUSH_DECORATION_MODELS } from '../rendering/decorations/decorationModels/sydneyBushModels'
import { SYDNEY_HARBOUR_DECORATION_MODELS } from '../rendering/decorations/decorationModels/sydneyHarbourModels'
import type {
  DecorationModelBuilder,
  DecorationModelInstance,
} from '../rendering/decorations/decorationModels/decorationModelRegistry'
import {
  addEntranceMarker,
  createEntranceMaterial,
} from '../rendering/facilities/facilityModels/facilityEntranceMarker'
import { disposeFacilityModelParts } from '../rendering/facilities/facilityModels/facilityModelCtx'
import { FACILITY_MODEL_REGISTRY } from '../rendering/facilities/facilityModels/facilityModelRegistry'
import { wrapLargeRideModel } from '../rendering/facilities/facilityModels/largeRideAdapter'
import {
  computeGlowPulse,
  computeNightFactor,
  tickFacilityModel,
} from '../rendering/facilities/facilityModels/facilityModelRuntime'
import type { FacilityModelParts } from '../rendering/facilities/facilityModels/facilityModelTypes'
import {
  createM3LargeRideModel,
  type LargeRideModel,
  type M3LargeRideModelKey,
} from '../rendering/facilities/m3/LargeRideModels'
import { ATOLL_LAGOON_DECORATIONS } from '../themes/atollLagoon/atollLagoonDecorations'
import { EGYPT_DECORATIONS } from '../themes/egypt/egyptDecorations'
import { GUANGZHOU_DECORATIONS } from '../themes/guangzhou/guangzhouDecorations'
import { NEW_ZEALAND_DECORATIONS } from '../themes/newZealand/newZealandDecorations'
import { SYDNEY_DECORATIONS } from '../themes/sydney/sydneyDecorations'
import '../styles/modelGallery.css'
import { buildVisitorFigure } from '../rendering/visitors/visitorFigure'
import { VISITOR_REFERENCE_HEIGHT } from './visitorScaleReference'

/**
 * Model gallery — see docs/planning/milestones/建模与场景审核工作台-实施计划.md.
 *
 * Every decoration model in the registry, laid out in one shared grid so
 * scale and colour are directly comparable, each with a real-height visitor
 * figure standing next to it. Click a model to open its detail panel; drag
 * to orbit, scroll to zoom (standard `OrbitControls`, attached to the WebGL
 * canvas — not the old CSS2D label layer this module used to carry, which
 * silently swallowed every pointer event since it was `pointer-events:none`).
 *
 * `mountModelGallery(container)` is the only export and has no top-level
 * side effects on its own — it builds everything (canvas, control panel,
 * detail panel) inside `container` and returns a handle to tear it down.
 * Mounted by `ui/ModelGalleryScreen.tsx`, the admin-only in-app screen,
 * which dynamically imports this module so regular players never fetch it.
 *
 * Deliberately *not* built on the registry's flat `DECORATION_MODEL_REGISTRY`
 * merge: the 8 per-theme model-builder records are imported individually
 * here so each model keeps its source-file group for the filter panel. The
 * *game-facing* attributes shown in the detail panel (name, cost, footprint,
 * …) come from a second, separate join: the 4 per-theme `*_DECORATIONS`
 * definition records, keyed by their own `modelKey` field — see
 * `DEFINITIONS_BY_MODEL_KEY` below.
 */

export interface ModelGalleryHandle {
  /** Stops the render loop, disposes every GPU resource, and empties `container`. */
  dispose(): void
}

interface ModelGroup {
  readonly id: string
  readonly label: string
  /** Which registry the group's models come from — decorations build a
   * `DecorationModelInstance`, facilities a `FacilityModelParts`. The two
   * have different per-frame contracts, so cells carry the distinction. */
  readonly kind: 'decoration' | 'facility'
}

interface DecorationGroup extends ModelGroup {
  readonly kind: 'decoration'
  readonly builders: Record<string, DecorationModelBuilder>
}

const DECORATION_GROUPS: readonly DecorationGroup[] = (
  [
    { id: 'sydney-harbour', label: '悉尼 · 海港', builders: SYDNEY_HARBOUR_DECORATION_MODELS },
    { id: 'sydney-bush', label: '悉尼 · 灌木丛', builders: SYDNEY_BUSH_DECORATION_MODELS },
    {
      id: 'guangzhou-water-town',
      label: '广州 · 水乡',
      builders: GUANGZHOU_WATER_TOWN_DECORATION_MODELS,
    },
    {
      id: 'guangzhou-lion-dance',
      label: '广州 · 醒狮',
      builders: GUANGZHOU_LION_DANCE_DECORATION_MODELS,
    },
    {
      id: 'egypt-exploration',
      label: '埃及 · 探索',
      builders: EGYPT_EXPLORATION_DECORATION_MODELS,
    },
    {
      id: 'egypt-market-oasis',
      label: '埃及 · 集市绿洲',
      builders: EGYPT_MARKET_OASIS_DECORATION_MODELS,
    },
    { id: 'nz-pasture', label: '新西兰 · 牧场', builders: NEW_ZEALAND_PASTURE_DECORATION_MODELS },
    { id: 'nz-forest', label: '新西兰 · 森林', builders: NEW_ZEALAND_FOREST_DECORATION_MODELS },
    { id: 'atoll-coral', label: '环礁 · 珊瑚探秘', builders: ATOLL_CORAL_DECORATION_MODELS },
    { id: 'atoll-bay', label: '环礁 · 海湾度假', builders: ATOLL_BAY_RESORT_DECORATION_MODELS },
  ] as const
).map((group) => ({ ...group, kind: 'decoration' as const }))

/** modelKey → its `FacilityDefinition`, across the base catalogue and the
 * M3 large rides. The facility counterpart of `DEFINITIONS_BY_MODEL_KEY`. */
const FACILITY_DEFINITIONS_BY_MODEL_KEY = new Map<string, FacilityDefinition>(
  [...Object.values(FACILITY_DEFINITIONS), ...Object.values(M3_FACILITY_DEFINITIONS)].map(
    (definition) => [definition.modelKey, definition],
  ),
)

/** The build-menu categories facilities are filed under. ids/labels/icons
 * copied verbatim from each theme's `*Facilities.ts` so the wording matches
 * what players see. `road` is deliberately absent: roads render through
 * `rendering/roads`, an entirely separate path with no model registry — see
 * docs/planning/milestones/L2-设施模型注册表化-实施计划.md §1.2, it gets its own plan. */
const FACILITY_CATEGORY_GROUPS: ReadonlyArray<{
  readonly id: FacilityCategory
  readonly label: string
}> = [
  { id: 'ride', label: '🎡 游乐设施' },
  { id: 'shop', label: '🍦 商店' },
  { id: 'public-facility', label: '🚻 公共设施' },
]

const FACILITY_GROUPS: readonly ModelGroup[] = FACILITY_CATEGORY_GROUPS.map((category) => ({
  id: `facility-${category.id}`,
  label: category.label,
  kind: 'facility' as const,
}))

/**
 * One cell to build, resolved before any three.js object exists so the two
 * registries' different shapes are reconciled in exactly one place.
 */
type CellSpec =
  | {
      readonly kind: 'decoration'
      readonly modelKey: string
      readonly group: ModelGroup
      readonly build: () => DecorationModelInstance
    }
  | {
      readonly kind: 'facility'
      readonly modelKey: string
      readonly group: ModelGroup
      readonly definition: FacilityDefinition
      /**
       * `largeRideModel` is non-null only for the two M3 rides, which drive
       * their own animation instead of describing it as `RideAnimation` data
       * — the cell has to tick and dispose it itself. See
       * `facilityModels/largeRideAdapter.ts`.
       */
      readonly build: () => {
        parts: FacilityModelParts
        largeRideModel: LargeRideModel | null
      }
    }

function collectCellSpecs(): CellSpec[] {
  const specs: CellSpec[] = []
  for (const group of DECORATION_GROUPS) {
    for (const modelKey of Object.keys(group.builders).sort()) {
      specs.push({ kind: 'decoration', modelKey, group, build: group.builders[modelKey]! })
    }
  }
  for (const [index, category] of FACILITY_CATEGORY_GROUPS.entries()) {
    const group = FACILITY_GROUPS[index]!
    const keys = Object.keys(FACILITY_MODEL_REGISTRY)
      .filter(
        (modelKey) => FACILITY_DEFINITIONS_BY_MODEL_KEY.get(modelKey)?.category === category.id,
      )
      .sort()
    for (const modelKey of keys) {
      const definition = FACILITY_DEFINITIONS_BY_MODEL_KEY.get(modelKey)!
      const builder = FACILITY_MODEL_REGISTRY[modelKey]!
      specs.push({
        kind: 'facility',
        modelKey,
        group,
        definition,
        build: () => ({
          parts: builder({
            definition,
            worldWidth: definition.footprint.width * GRID_CELL_SIZE,
            worldDepth: definition.footprint.height * GRID_CELL_SIZE,
            // Always 0 here, never the definition's real range: cells sit
            // FACILITY_SPACING (~26.6) apart, so a ride touring at its in-game
            // range would fly straight through the models on either side. Zero
            // means "no world tour", and every builder falls back to its
            // footprint-scale loop — which is exactly the motion the gallery
            // was signed off on. The gallery reviews the machine; the size of
            // its loop is judged in game (M13 §11.2).
            flightRange: 0,
            // Stable so palette-by-id models (the hot air balloon) keep the
            // same colours across reloads of the gallery, the way a saved
            // park does.
            facilityId: `gallery-${modelKey}`,
          }),
          largeRideModel: null,
        }),
      })
    }

    // The two M3 large rides sit outside the registry (they predate it and
    // drive themselves), and are resolved here the same way
    // `PlacedFacilityRenderer.createRendered` resolves them. Without this the
    // gallery would be missing the park's two biggest rides — exactly the
    // models whose scale most needs comparing side by side.
    const m3Keys = [...FACILITY_DEFINITIONS_BY_MODEL_KEY.values()]
      .filter(
        (definition) =>
          definition.category === category.id &&
          (definition.type === 'ferris-wheel' || definition.type === 'roller-coaster'),
      )
      .sort((a, b) => a.modelKey.localeCompare(b.modelKey))
    for (const definition of m3Keys) {
      specs.push({
        kind: 'facility',
        modelKey: definition.modelKey,
        group,
        definition,
        build: () => {
          const model = createM3LargeRideModel(
            definition.modelKey as M3LargeRideModelKey,
            definition.footprint.width * GRID_CELL_SIZE,
            definition.footprint.height * GRID_CELL_SIZE,
          )
          return { parts: wrapLargeRideModel(model, definition.name), largeRideModel: model }
        },
      })
    }
  }
  return specs
}

/** modelKey → its game-facing `DecorationDefinition`, joined across every
 * theme's decoration list (Paris excluded — it isn't in the model registry
 * either, see the module doc comment above). */
const DEFINITIONS_BY_MODEL_KEY = new Map<string, DecorationDefinition>(
  [
    ...Object.values(SYDNEY_DECORATIONS),
    ...Object.values(GUANGZHOU_DECORATIONS),
    ...Object.values(EGYPT_DECORATIONS),
    ...Object.values(NEW_ZEALAND_DECORATIONS),
    ...Object.values(ATOLL_LAGOON_DECORATIONS),
  ].map((definition) => [definition.modelKey, definition]),
)

interface GalleryEntry {
  readonly kind: 'decoration' | 'facility'
  readonly modelKey: string
  readonly group: ModelGroup
  readonly definition: DecorationDefinition | null
  /** Set for facility cells only; the facility counterpart of `definition`. */
  readonly facilityDefinition: FacilityDefinition | null
  /** Build footprint in grid cells, from whichever definition this cell has. */
  readonly footprint: { width: number; height: number } | null
  readonly cellRoot: THREE.Group
  readonly instance: DecorationModelInstance | null
  /** Set for facility cells only; driven per frame by `tickFacilityModel`. */
  readonly parts: FacilityModelParts | null
  /**
   * Set only for the two M3 large rides, which animate through their own
   * closure rather than `RideAnimation` data — the render loop must call
   * `update` on this in addition to `tickFacilityModel`, mirroring what
   * `PlacedFacilityRenderer.update()` does in game.
   */
  readonly largeRideModel: LargeRideModel | null
  readonly error: string | null
  readonly bbox: THREE.Box3
  readonly meshCount: number
  readonly materialCount: number
  readonly boxHelper: THREE.Box3Helper
  /** Ground overlay showing the model's declared build footprint as an
   * actual W×H grid of cells, `null` when there's no `definition` (and so
   * no footprint) to draw. See `buildFootprintOverlay`. */
  readonly footprintOverlay: THREE.Group | null
  visible: boolean
}

/** Legend strings shared between the detail panel and the control panel so
 * the wording for each marker is written once. */
const FOLLOW_LEGEND_ENTRANCE = '（场景中的旗杆）'
const FOLLOW_LEGEND_TARGET = '（场景中的粉色线框八面体）'

/** Decoration pad diameter and grid pitch. Tuned by hand for the 45
 * decorations (see 建模与场景审核工作台-实施计划 §8.1) — left alone here;
 * facilities get their own, larger block below rather than inflating these. */
const PAD_SIZE = 5.5
const SPACING = 8
/** Clear band between the decoration block and the facility block. */
const BLOCK_GAP = SPACING
const SKY_DAY = new THREE.Color(0xbfe3f5)
const SKY_NIGHT = new THREE.Color(0x0a1830)
const SUN_BASIS = 3.2
const BBOX_COLOR = 0xffcc33
const BBOX_SELECTED_COLOR = 0x2fb8ff
const CLICK_DRAG_THRESHOLD_PX = 6
/** World units per build-grid cell — matches every theme's `MapGrid`
 * (`cellSize: 2` in each `createXWorld.ts`/`createDefaultMapGrid.ts`), so a
 * footprint overlay drawn at this scale lines up with what the model
 * actually occupies once placed in the park. */
const GRID_CELL_SIZE = 2
const FOOTPRINT_FILL_COLOR = 0x35c46f
const FOOTPRINT_LINE_COLOR = 0x1f9c56
const FOLLOW_TARGET_COLOR = 0xff6fd8
/** Which visitor variation stands beside every model. Fixed so the ruler is
 * the same figure in every cell and across reloads. */
const REFERENCE_FIGURE_VARIANT = 4

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  return node
}

/** Mirrors `DecorationModelCtx`: every geometry/material a mount owns outright
 * (as opposed to what a `DecorationModelInstance.dispose()` already owns) is
 * tracked here so `dispose()` can free it deterministically. */
interface OwnedResources {
  readonly geometries: THREE.BufferGeometry[]
  readonly materials: THREE.Material[]
}

function buildReferenceFigure(owned: OwnedResources): THREE.Group {
  // Built by the *same* function the game builds its crowd with, not a
  // mirrored copy. The mirror was how this ruler silently fell out of date:
  // visitors gained arms, hair and accessories on 2026-09-01 and the gallery
  // kept showing the previous design, so every side-by-side scale comparison
  // was against a figure that no longer existed in game.
  //
  // `plain` drops the hat and sunglasses so the silhouette ends
  // unambiguously at the top of the head — that point, 1.34 world units, is
  // what every "约为游客身高 N 倍" reading divides by.
  const figure = buildVisitorFigure({
    variant: REFERENCE_FIGURE_VARIANT,
    plain: true,
    name: 'Scale Reference Visitor',
  })
  owned.geometries.push(...figure.geometries)
  owned.materials.push(...figure.materials)
  return figure.root
}

/**
 * Marks a facility's `followTarget` — the part the in-game camera locks onto
 * when a player follows a ride. Parented to the target itself, so it travels
 * with the gondola/basket and a reviewer can see at a glance whether the
 * camera would be following the right thing.
 */
function buildFollowTargetMarker(owned: OwnedResources): THREE.Mesh {
  const geometry = new THREE.OctahedronGeometry(0.32)
  const material = new THREE.MeshBasicMaterial({
    color: FOLLOW_TARGET_COLOR,
    wireframe: true,
    transparent: true,
    opacity: 0.85,
  })
  owned.geometries.push(geometry)
  owned.materials.push(material)
  const marker = new THREE.Mesh(geometry, material)
  marker.name = 'Follow Target Marker'
  return marker
}

function buildErrorPlaceholder(owned: OwnedResources): THREE.Group {
  const group = new THREE.Group()
  const geometry = new THREE.BoxGeometry(1.2, 1.2, 1.2)
  const material = new THREE.MeshStandardMaterial({ color: 0xcc3333, emissive: 0x330000 })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = 0.6
  group.add(mesh)
  owned.geometries.push(geometry)
  owned.materials.push(material)
  return group
}

/** Line-segment geometry tracing every cell boundary of a `widthCells ×
 * heightCells` grid, centred on the origin — the internal divisions (not
 * just the outer edge) are what makes "1×1 vs 2×2" legible at a glance. */
function buildFootprintGridLines(widthCells: number, heightCells: number): THREE.BufferGeometry {
  const halfX = (widthCells * GRID_CELL_SIZE) / 2
  const halfZ = (heightCells * GRID_CELL_SIZE) / 2
  const positions: number[] = []
  for (let i = 0; i <= widthCells; i += 1) {
    const x = -halfX + i * GRID_CELL_SIZE
    positions.push(x, 0, -halfZ, x, 0, halfZ)
  }
  for (let j = 0; j <= heightCells; j += 1) {
    const z = -halfZ + j * GRID_CELL_SIZE
    positions.push(-halfX, 0, z, halfX, 0, z)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return geometry
}

/** Builds (and caches by `widthCells x heightCells`, since footprints repeat
 * a lot across 45 models — mostly 1×1/2×1/2×2) the fill + grid-line pair for
 * a footprint overlay. Geometries are pushed onto `owned` once per distinct
 * size, not once per entry. */
function makeFootprintGeometryCache(owned: OwnedResources) {
  const cache = new Map<string, { fill: THREE.BufferGeometry; lines: THREE.BufferGeometry }>()
  return function getFootprintGeometry(widthCells: number, heightCells: number) {
    const key = `${widthCells}x${heightCells}`
    const cached = cache.get(key)
    if (cached) return cached
    const fill = new THREE.PlaneGeometry(widthCells * GRID_CELL_SIZE, heightCells * GRID_CELL_SIZE)
    fill.rotateX(-Math.PI / 2)
    const lines = buildFootprintGridLines(widthCells, heightCells)
    const entry = { fill, lines }
    cache.set(key, entry)
    owned.geometries.push(fill, lines)
    return entry
  }
}

function countMeshesAndMaterials(root: THREE.Object3D): {
  meshCount: number
  materialCount: number
} {
  let meshCount = 0
  const materials = new Set<THREE.Material>()
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    meshCount += 1
    const material = object.material
    if (Array.isArray(material)) material.forEach((m) => materials.add(m))
    else materials.add(material)
  })
  return { meshCount, materialCount: materials.size }
}

function blendPhase(
  channel: 'sun' | 'hemisphereSky' | 'hemisphereGround',
  phase: ReturnType<typeof computePhaseWeights>,
): THREE.Color {
  const out = new THREE.Color(0, 0, 0)
  for (const key of DAY_PHASES) {
    const weight = phase[key]
    if (weight <= 0) continue
    const source = new THREE.Color(DAY_CYCLE_LIGHTS[key][channel])
    out.r += source.r * weight
    out.g += source.g * weight
    out.b += source.b * weight
  }
  return out
}

function interactionLabel(interaction: DecorationDefinition['interaction']): string {
  if (interaction === 'photo') return '📷 拍照留念'
  if (interaction === 'wish') return '✨ 许下心愿'
  return '无互动点'
}

/** Chinese-labeled fact rows for the detail panel, split the way the request
 * asked: `primary` are the model's actual game/spec attributes (what a
 * reviewer tunes against), `basic` is the English/technical identifiers
 * (modelKey, definition id, mesh/material counts) grouped lower down. */
function describeEntry(entry: GalleryEntry): {
  primary: Array<[string, string]>
  basic: Array<[string, string]>
} {
  const size = entry.bbox.getSize(new THREE.Vector3())
  const primary: Array<[string, string]> = []
  const { definition } = entry

  // Height first and on its own line — the recurring review problem this
  // whole tool exists for is "is this model the right size", and height is
  // the axis that's hardest to eyeball from the isometric gallery camera.
  if (!entry.error) {
    primary.push([
      '模型高度',
      `${size.y.toFixed(1)} 世界单位（约为游客身高 ${(size.y / VISITOR_REFERENCE_HEIGHT).toFixed(1)} 倍）`,
    ])
  }

  const facility = entry.facilityDefinition
  if (facility) {
    primary.push(['描述', facility.description])
    primary.push(['建造费用', `🪙 ${facility.buildCost}`])
    primary.push(['退款比例', `${Math.round(facility.refundRate * 100)}%`])
    primary.push(['占地', `${facility.footprint.width}×${facility.footprint.height} 格`])
    primary.push([
      '入口偏移',
      `(${facility.entranceOffset.x}, ${facility.entranceOffset.y}) ${FOLLOW_LEGEND_ENTRANCE}`,
    ])
    if (facility.capacity > 0) primary.push(['容量', `${facility.capacity} 人`])
    if (facility.ticketPrice > 0) primary.push(['票价', `🪙 ${facility.ticketPrice}`])
    if (facility.cycleDurationSeconds > 0)
      primary.push(['运行周期', `${facility.cycleDurationSeconds} 秒`])
    primary.push([
      '评分（兴奋 / 景观 / 亲子）',
      `${facility.excitement} / ${facility.scenery} / ${facility.familyFriendly}`,
    ])
    primary.push(['解锁等级', String(facility.unlockLevel)])
    primary.push([
      '动画效果',
      entry.parts?.animation ? `有（${entry.parts.animation.kind}）` : '无',
    ])
    primary.push([
      '运行灯',
      entry.parts?.runningLights.length ? `${entry.parts.runningLights.length} 组` : '无',
    ])
    primary.push(['夜间发光', entry.parts?.nightGlow ? '有' : '无'])
    primary.push([
      '相机跟随点',
      entry.parts?.followTarget ? `有 ${FOLLOW_LEGEND_TARGET}` : '无（相机不跟随此设施）',
    ])
  } else if (definition) {
    primary.push(['描述', definition.description])
    primary.push(['建造费用', `🪙 ${definition.buildCost}`])
    primary.push(['退款比例', `${Math.round(definition.refundRate * 100)}%`])
    primary.push(['占地', `${definition.footprint.width}×${definition.footprint.height} 格`])
    if (definition.charm !== undefined) primary.push(['魅力值', String(definition.charm)])
    if (definition.charmRadius !== undefined)
      primary.push(['魅力影响半径', String(definition.charmRadius)])
    primary.push(['动画效果', definition.animated ? '有' : '无'])
    primary.push(['夜间发光', definition.nightGlow ? '有' : '无'])
    primary.push(['互动方式', interactionLabel(definition.interaction)])
    if (definition.zonePackId) primary.push(['所属分区包', definition.zonePackId])
  } else if (!entry.error) {
    primary.push(['⚠ 提示', '未在任何主题的装饰定义中找到对应的游戏属性'])
  }

  if (!entry.error) {
    primary.push([
      '尺寸（宽×高×深）',
      `${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)}`,
    ])
  }

  const basic: Array<[string, string]> = [
    ['modelKey', entry.modelKey],
    ['类型', entry.kind === 'facility' ? 'facility' : 'decoration'],
    ['定义 ID', definition?.id ?? facility?.id ?? '—'],
    ['mesh 数', String(entry.meshCount)],
    ['material 数', String(entry.materialCount)],
  ]

  return { primary, basic }
}

export function mountModelGallery(container: HTMLElement): ModelGalleryHandle {
  const mount = el('div', 'model-gallery-mount')
  container.appendChild(mount)

  // -------------------------------------------------------------------------
  // Build every entry once, up front. Filtering only shows/hides and
  // reflows — with ~45 models the eager-build cost is trivial, and never
  // discarding a built instance means there is nothing to leak.
  // -------------------------------------------------------------------------

  const scene = new THREE.Scene()
  const groundGroup = new THREE.Group()
  groundGroup.name = 'Gallery Ground Pads'
  scene.add(groundGroup)

  const specs = collectCellSpecs()

  /**
   * Facilities occupy an order of magnitude more ground than decorations —
   * 9 of the 14 are wider than the decoration pad, and the roller coaster
   * (16×12 world units) is wider than the decoration pitch, so laying both
   * kinds out on one grid makes big rides overlap their neighbours and
   * spill off their pads.
   *
   * So facilities get their own block with their own pad and pitch, sized
   * from the largest footprint *actually in the registry* — which means it
   * grows on its own as the remaining 8 migrate, with no constant to
   * remember to bump. Every facility pad stays the same size as every other
   * facility pad, so scale is still directly comparable within the block;
   * across blocks the visitor figure standing in every cell remains the
   * shared ruler.
   */
  const facilityDiagonals = specs
    .filter((spec) => spec.kind === 'facility')
    .map((spec) =>
      Math.hypot(
        spec.definition.footprint.width * GRID_CELL_SIZE,
        spec.definition.footprint.height * GRID_CELL_SIZE,
      ),
    )
  const FACILITY_PAD_SIZE = Math.max(PAD_SIZE, ...facilityDiagonals.map((d) => d * 1.18))
  const FACILITY_SPACING = FACILITY_PAD_SIZE + 3

  const facilityPadGeometry = new THREE.CircleGeometry(FACILITY_PAD_SIZE / 2, 28)
  facilityPadGeometry.rotateX(-Math.PI / 2)

  const padGeometry = new THREE.CircleGeometry(PAD_SIZE / 2, 24)
  padGeometry.rotateX(-Math.PI / 2)
  const padMaterial = new THREE.MeshStandardMaterial({ color: 0xcdd6c4, roughness: 0.95 })
  const footprintFillMaterial = new THREE.MeshBasicMaterial({
    color: FOOTPRINT_FILL_COLOR,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  })
  const footprintLineMaterial = new THREE.LineBasicMaterial({
    color: FOOTPRINT_LINE_COLOR,
    transparent: true,
    opacity: 0.6,
  })
  const owned: OwnedResources = {
    geometries: [padGeometry, facilityPadGeometry],
    materials: [padMaterial, footprintFillMaterial, footprintLineMaterial],
  }
  const getFootprintGeometry = makeFootprintGeometryCache(owned)

  const entries: GalleryEntry[] = []
  const entryByCellRoot = new Map<THREE.Object3D, GalleryEntry>()

  for (const spec of specs) {
    const { modelKey, group } = spec
    const padSize = spec.kind === 'facility' ? FACILITY_PAD_SIZE : PAD_SIZE
    const cellRoot = new THREE.Group()
    cellRoot.name = `Gallery Cell ${modelKey}`

    let instance: DecorationModelInstance | null = null
    let parts: FacilityModelParts | null = null
    let largeRideModel: LargeRideModel | null = null
    let error: string | null = null
    let modelRoot: THREE.Object3D
    try {
      if (spec.kind === 'decoration') {
        instance = spec.build()
        modelRoot = instance.group
      } else {
        const built = spec.build()
        parts = built.parts
        largeRideModel = built.largeRideModel
        // The same flagged pole the game plants on the entrance tile, so a
        // reviewer can see a flag that clips into or hides the model it
        // belongs to. Its material is tracked on `parts`, so it is released
        // along with everything else.
        addEntranceMarker(parts, createEntranceMaterial(), spec.definition, GRID_CELL_SIZE)
        if (parts.followTarget) parts.followTarget.add(buildFollowTargetMarker(owned))
        modelRoot = parts.group
      }
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught)
      modelRoot = buildErrorPlaceholder(owned)
    }
    cellRoot.add(modelRoot)

    const figure = buildReferenceFigure(owned)
    figure.position.set(-padSize / 2 + 0.7, 0, 0)
    cellRoot.add(figure)

    const pad = new THREE.Mesh(
      spec.kind === 'facility' ? facilityPadGeometry : padGeometry,
      padMaterial,
    )
    pad.receiveShadow = true
    cellRoot.add(pad)

    const definition =
      spec.kind === 'decoration' ? (DEFINITIONS_BY_MODEL_KEY.get(modelKey) ?? null) : null
    const facilityDefinition = spec.kind === 'facility' ? spec.definition : null
    const footprint = definition?.footprint ?? facilityDefinition?.footprint ?? null

    let footprintOverlay: THREE.Group | null = null
    if (footprint) {
      const { fill, lines } = getFootprintGeometry(footprint.width, footprint.height)
      const fillMesh = new THREE.Mesh(fill, footprintFillMaterial)
      fillMesh.position.y = 0.015
      const gridLines = new THREE.LineSegments(lines, footprintLineMaterial)
      gridLines.position.y = 0.02
      footprintOverlay = new THREE.Group()
      footprintOverlay.name = `Footprint ${footprint.width}x${footprint.height}`
      footprintOverlay.add(fillMesh, gridLines)
      cellRoot.add(footprintOverlay)
    }

    // Bbox/mesh counts are computed with the cell still at the origin,
    // before grid placement — `Box3.setFromObject` is world-space, and at
    // this point world space *is* local space.
    const bbox = error
      ? new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(1.2, 1.2, 1.2))
      : new THREE.Box3().setFromObject(modelRoot)
    const counts = error ? { meshCount: 1, materialCount: 1 } : countMeshesAndMaterials(modelRoot)

    const boxHelper = new THREE.Box3Helper(bbox, new THREE.Color(BBOX_COLOR))
    boxHelper.visible = false
    cellRoot.add(boxHelper)
    owned.geometries.push(boxHelper.geometry)

    groundGroup.add(cellRoot)

    const entry: GalleryEntry = {
      kind: spec.kind,
      modelKey,
      group,
      definition,
      facilityDefinition,
      footprint,
      cellRoot,
      instance,
      parts,
      largeRideModel,
      error,
      bbox,
      meshCount: counts.meshCount,
      materialCount: counts.materialCount,
      boxHelper,
      footprintOverlay,
      visible: true,
    }
    entries.push(entry)
    entryByCellRoot.set(cellRoot, entry)
  }

  const decorationCount = entries.filter((entry) => entry.kind === 'decoration').length
  const facilityCount = entries.length - decorationCount
  const GRID_COLUMNS = Math.max(1, Math.ceil(Math.sqrt(decorationCount)))
  const GRID_ROWS = Math.max(1, Math.ceil(decorationCount / GRID_COLUMNS))
  const FACILITY_COLUMNS = Math.max(1, Math.ceil(Math.sqrt(facilityCount)))
  const FACILITY_ROWS = Math.max(1, Math.ceil(facilityCount / FACILITY_COLUMNS))

  /**
   * Two stacked blocks: decorations on their tight grid, then facilities
   * below on a wider one. Column counts are fixed up front (from the full
   * set, not the filtered one) so a cell doesn't jump to a different column
   * every time a filter changes; only the compaction within a block moves.
   *
   * The facility block's Z origin follows the *visible* decoration rows, so
   * unticking every decoration group pulls the facilities up rather than
   * leaving a large empty gap above them.
   */
  function reflowVisibleEntries(): void {
    let decorationIndex = 0
    let facilityIndex = 0
    for (const entry of entries) {
      entry.cellRoot.visible = entry.visible
      if (!entry.visible) continue
      if (entry.kind === 'decoration') decorationIndex += 1
      else facilityIndex += 1
    }
    const visibleDecorationRows = Math.ceil(decorationIndex / GRID_COLUMNS)
    const facilityZ0 = visibleDecorationRows > 0 ? visibleDecorationRows * SPACING + BLOCK_GAP : 0

    decorationIndex = 0
    facilityIndex = 0
    for (const entry of entries) {
      if (!entry.visible) continue
      if (entry.kind === 'decoration') {
        const col = decorationIndex % GRID_COLUMNS
        const row = Math.floor(decorationIndex / GRID_COLUMNS)
        entry.cellRoot.position.set(col * SPACING, 0, row * SPACING)
        decorationIndex += 1
      } else {
        const col = facilityIndex % FACILITY_COLUMNS
        const row = Math.floor(facilityIndex / FACILITY_COLUMNS)
        entry.cellRoot.position.set(col * FACILITY_SPACING, 0, facilityZ0 + row * FACILITY_SPACING)
        facilityIndex += 1
      }
    }
  }
  reflowVisibleEntries()

  // -------------------------------------------------------------------------
  // Lighting — reuses dayCycle.ts's own colour/direction solve so judgements
  // here transfer to the game, mirroring theme-scene-preview.ts. The gallery
  // isn't theme-specific, so sky colour is a plain day/night lerp rather than
  // any one theme's weatherPalette.
  // -------------------------------------------------------------------------

  const hemisphere = new THREE.HemisphereLight(undefined, undefined, 1)
  const sun = new THREE.DirectionalLight(undefined, 1)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.left = -60
  sun.shadow.camera.right = 60
  sun.shadow.camera.top = 60
  sun.shadow.camera.bottom = -60
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 200
  sun.shadow.normalBias = 0.03
  scene.add(hemisphere, sun)

  function applyDaylight(hour: number): number {
    const dayFraction = (((hour / 24) % 1) + 1) % 1
    const daylight = Math.min(1, Math.max(0, Math.sin(((hour - 5) / 14) * Math.PI)))
    const phase = computePhaseWeights(daylight, dayFraction)

    hemisphere.color.copy(blendPhase('hemisphereSky', phase))
    hemisphere.groundColor.copy(blendPhase('hemisphereGround', phase))
    hemisphere.intensity = 1 + daylight * 1.3

    sun.color.copy(blendPhase('sun', phase))
    sun.intensity = Math.max(SUN_BASIS * MOONLIGHT_FRACTION * phase.night, SUN_BASIS * daylight)
    const direction = computeSunDirection(daylight, dayFraction)
    sun.position.set(direction.x * 60, direction.y * 60, direction.z * 60)

    const sky = SKY_NIGHT.clone().lerp(SKY_DAY, daylight)
    scene.background = sky
    renderer.toneMappingExposure = 0.72 + daylight * 0.28

    return daylight
  }

  // -------------------------------------------------------------------------
  // Renderer / camera / controls
  // -------------------------------------------------------------------------

  function mountSize(): { width: number; height: number } {
    const width = mount.clientWidth || window.innerWidth
    const height = mount.clientHeight || window.innerHeight
    return { width, height }
  }

  const initialSize = mountSize()

  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(initialSize.width, initialSize.height)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  mount.appendChild(renderer.domElement)

  const gridSpanX = Math.max(GRID_COLUMNS * SPACING, FACILITY_COLUMNS * FACILITY_SPACING)
  const gridSpanZ = GRID_ROWS * SPACING + BLOCK_GAP + FACILITY_ROWS * FACILITY_SPACING
  const viewHeight = Math.max(gridSpanX, gridSpanZ) * 0.85
  const halfHeight = viewHeight / 2
  const camera = new THREE.OrthographicCamera(
    -halfHeight * (initialSize.width / initialSize.height),
    halfHeight * (initialSize.width / initialSize.height),
    halfHeight,
    -halfHeight,
    0.1,
    600,
  )
  const centre = new THREE.Vector3(gridSpanX / 2 - SPACING / 2, 0, gridSpanZ / 2 - SPACING / 2)
  camera.position.set(centre.x + gridSpanX * 0.55, gridSpanX * 0.62, centre.z + gridSpanZ * 0.65)

  // Attached to the WebGL canvas, not a full-screen overlay div — a earlier
  // version attached this to a `pointer-events:none` CSS2D layer, which
  // meant the browser never delivered it a single pointer event and the
  // camera was effectively frozen. Orbit/zoom/pan only ever work when
  // `domElement` is something that actually receives the events.
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.copy(centre)
  controls.enableDamping = true
  // Mouse-button mapping mirrors `ParkCameraController` (the in-game camera)
  // exactly, so the gesture an admin just used to fly around the park still
  // works here: left-drag pans (OrbitControls' own built-in behaviour then
  // makes ctrl/meta/shift + left-drag rotate instead — see `_onMouseDown` in
  // OrbitControls.js — so nothing extra is needed to get that swap), middle
  // rotates, right pans as a fallback. Left used to default to ROTATE here,
  // which was the exact inverse of the game and is what prompted this fix.
  controls.mouseButtons.LEFT = THREE.MOUSE.PAN
  controls.mouseButtons.MIDDLE = THREE.MOUSE.ROTATE
  controls.mouseButtons.RIGHT = THREE.MOUSE.PAN
  controls.touches.ONE = THREE.TOUCH.PAN
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
  // Pan also works via right-drag, which is unreliable on a trackpad (needs
  // a two-finger tap held through the whole drag). Arrow keys are a more
  // discoverable way to slide the view sideways to check edge cells —
  // `listenToKeyEvents` wires that up for free; `controls.dispose()` below
  // already tears its window listener down.
  controls.listenToKeyEvents(window)
  controls.update()

  // Pan is bounded to the grid's footprint (+ one cell of margin) so the
  // scene can't be dragged away entirely, but still lets an admin slide the
  // view enough to inspect a cell sitting right at the grid's edge.
  const panMinX = -SPACING
  const panMaxX = gridSpanX + SPACING
  const panMinZ = -SPACING
  const panMaxZ = gridSpanZ + SPACING
  const panMinY = -1
  /**
   * Vertical pan used to stop at a flat 8 world units, on the assumption that
   * "there's nothing above the models worth panning to". Flying facilities
   * broke that: the paraglider cruises at ~13.8 and the hot air balloon at
   * ~24, so the camera could not be centred on either — a reviewer could see
   * them drift past overhead but never look at one closely, which defeats the
   * point of the workbench.
   *
   * Derived from what is actually in the scene instead: the tallest cell's
   * bounding box, plus headroom. Animated models are measured at build time
   * while parked on their pads, so add the flight altitude their animation
   * declares on top of that.
   */
  const panMaxY = Math.max(
    8,
    ...entries.map((entry) => {
      const restingTop = entry.bbox.max.y
      const animation = entry.parts?.animation
      const flightTop =
        animation?.kind === 'glide-soar'
          ? animation.cruiseY + animation.riseY
          : animation?.kind === 'balloon-drift'
            ? animation.cruiseY
            : 0
      return Math.max(restingTop, flightTop) + 2
    }),
  )
  function clampPan(): void {
    const clampedX = THREE.MathUtils.clamp(controls.target.x, panMinX, panMaxX)
    const clampedY = THREE.MathUtils.clamp(controls.target.y, panMinY, panMaxY)
    const clampedZ = THREE.MathUtils.clamp(controls.target.z, panMinZ, panMaxZ)
    const dx = clampedX - controls.target.x
    const dy = clampedY - controls.target.y
    const dz = clampedZ - controls.target.z
    if (dx === 0 && dy === 0 && dz === 0) return
    controls.target.x = clampedX
    controls.target.y = clampedY
    controls.target.z = clampedZ
    camera.position.x += dx
    camera.position.y += dy
    camera.position.z += dz
  }

  function handleResize(): void {
    const { width, height } = mountSize()
    const nextAspect = width / height
    camera.left = -halfHeight * nextAspect
    camera.right = halfHeight * nextAspect
    camera.updateProjectionMatrix()
    renderer.setSize(width, height)
  }
  const resizeObserver = new ResizeObserver(handleResize)
  resizeObserver.observe(mount)
  window.addEventListener('resize', handleResize)

  // -------------------------------------------------------------------------
  // Selection — click a model to open its detail panel. Box-helper highlight
  // doubles as the "which one is selected" indicator since there's no more
  // always-on label floating over every cell.
  // -------------------------------------------------------------------------

  let selectedEntry: GalleryEntry | null = null
  let showBboxGlobal = false

  function refreshBoxHelperVisibility(): void {
    for (const entry of entries) {
      const selected = entry === selectedEntry
      entry.boxHelper.visible = showBboxGlobal || selected
      const material = entry.boxHelper.material as THREE.LineBasicMaterial
      material.color.set(selected ? BBOX_SELECTED_COLOR : BBOX_COLOR)
    }
  }

  function renderDetailPanel(entry: GalleryEntry | null): void {
    detailBody.replaceChildren()
    if (!entry) {
      const empty = el('p', 'model-gallery-detail-empty')
      empty.textContent = '点击场景中的模型，查看它的详细参数。'
      detailBody.appendChild(empty)
      return
    }

    const heading = el('div', 'model-gallery-detail-heading')
    const titles = el('div')
    const title = el('h2')
    // Facilities carry their display name on `facilityDefinition`, not
    // `definition` (which is the decoration side) — without this a facility's
    // panel was headed with its English modelKey instead of 旋转木马 etc.
    title.textContent = entry.definition?.name ?? entry.facilityDefinition?.name ?? entry.modelKey
    const subtitle = el('small')
    subtitle.textContent = entry.group.label
    titles.append(title, subtitle)
    const closeButton = el('button', 'model-gallery-detail-close')
    closeButton.type = 'button'
    closeButton.textContent = '×'
    closeButton.setAttribute('aria-label', '取消选中')
    closeButton.addEventListener('click', () => selectEntry(null))
    heading.append(titles, closeButton)
    detailBody.appendChild(heading)

    if (entry.error) {
      const errorBox = el('div', 'model-gallery-detail-error')
      errorBox.textContent = `⚠ builder 抛出异常：\n${entry.error}`
      detailBody.appendChild(errorBox)
    }

    const { primary, basic } = describeEntry(entry)

    const primaryList = el('dl', 'model-gallery-facts')
    for (const [label, value] of primary) {
      const row = el('div')
      const dt = el('dt')
      dt.textContent = label
      const dd = el('dd')
      dd.textContent = value
      row.append(dt, dd)
      primaryList.appendChild(row)
    }
    detailBody.appendChild(primaryList)

    detailBody.appendChild(el('hr'))
    const basicHeading = el('p', 'model-gallery-facts-basic-heading')
    basicHeading.textContent = '基础数据'
    detailBody.appendChild(basicHeading)

    const basicList = el('dl', 'model-gallery-facts is-basic')
    for (const [label, value] of basic) {
      const row = el('div')
      const dt = el('dt')
      dt.textContent = label
      const dd = el('dd')
      dd.textContent = value
      row.append(dt, dd)
      basicList.appendChild(row)
    }
    detailBody.appendChild(basicList)
  }

  function selectEntry(entry: GalleryEntry | null): void {
    selectedEntry = entry
    refreshBoxHelperVisibility()
    renderDetailPanel(entry)
  }

  const raycaster = new THREE.Raycaster()
  const pointerNdc = new THREE.Vector2()
  let pointerDownAt: { x: number; y: number } | null = null

  function entryAtPointer(event: PointerEvent): GalleryEntry | null {
    const rect = renderer.domElement.getBoundingClientRect()
    pointerNdc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    )
    raycaster.setFromCamera(pointerNdc, camera)
    // Only visible cells. `Raycaster` deliberately ignores `Object3D.visible`
    // (its docs say so), and filtered-out cells keep their last position —
    // so raycasting the whole ground group let a hidden cell sitting at a
    // now-reused grid slot swallow the click and open the wrong model's
    // detail panel. Reproduced by ticking only 游乐设施 and clicking a ride:
    // the panel showed 海豚喷泉, the hidden decoration still parked at 0,0.
    const visibleCells = entries.filter((entry) => entry.visible).map((entry) => entry.cellRoot)
    const hit = raycaster.intersectObjects(visibleCells, true)[0]?.object ?? null
    let node: THREE.Object3D | null = hit
    while (node && !entryByCellRoot.has(node)) node = node.parent
    return node ? (entryByCellRoot.get(node) ?? null) : null
  }

  function handlePointerDown(event: PointerEvent): void {
    pointerDownAt = { x: event.clientX, y: event.clientY }
  }
  function handlePointerUp(event: PointerEvent): void {
    const start = pointerDownAt
    pointerDownAt = null
    if (!start) return
    const dragDistance = Math.hypot(event.clientX - start.x, event.clientY - start.y)
    if (dragDistance > CLICK_DRAG_THRESHOLD_PX) return // was an orbit drag, not a click
    selectEntry(entryAtPointer(event))
  }
  function handlePointerMove(event: PointerEvent): void {
    if (pointerDownAt) return
    renderer.domElement.style.cursor = entryAtPointer(event) ? 'pointer' : 'default'
  }
  renderer.domElement.addEventListener('pointerdown', handlePointerDown)
  renderer.domElement.addEventListener('pointerup', handlePointerUp)
  renderer.domElement.addEventListener('pointermove', handlePointerMove)

  // -------------------------------------------------------------------------
  // Control panel (left)
  // -------------------------------------------------------------------------

  const panel = el('div', 'model-gallery-panel')
  panel.appendChild(el('h1')).textContent = '模型画廊'

  function field(labelText: string, input: HTMLElement): HTMLDivElement {
    const wrap = el('div', 'model-gallery-field')
    const label = el('label', 'model-gallery-field-label')
    label.textContent = labelText
    wrap.append(label, input)
    return wrap
  }

  const hourInput = el('input')
  hourInput.type = 'range'
  hourInput.min = '0'
  hourInput.max = '24'
  hourInput.step = '0.5'
  hourInput.value = '12'
  const hourValueSpan = el('span')
  hourValueSpan.textContent = '12.0h'
  const hourLabel = el('label', 'model-gallery-field-label')
  hourLabel.append('时间 ', hourValueSpan)
  const hourField = el('div', 'model-gallery-field')
  hourField.append(hourLabel, hourInput)
  panel.appendChild(hourField)

  const animateRow = el('div', 'model-gallery-field model-gallery-row')
  const animateInput = el('input')
  animateInput.type = 'checkbox'
  animateInput.checked = true
  const animateLabel = el('label')
  animateLabel.textContent = '播放动画'
  const timeScaleLabel = el('label')
  timeScaleLabel.textContent = '倍速'
  timeScaleLabel.style.marginLeft = 'auto'
  const timeScaleInput = el('input')
  timeScaleInput.type = 'number'
  timeScaleInput.min = '0'
  timeScaleInput.step = '0.5'
  timeScaleInput.value = '1'
  animateRow.append(animateInput, animateLabel, timeScaleLabel, timeScaleInput)
  panel.appendChild(animateRow)

  // Facilities gate their animation, RunningLight beacons and nightGlow
  // intensity on `running` (see `tickFacilityModel`); without this toggle
  // half of a ride's visual language is unreviewable — it would always be
  // shown parked with its lights dim.
  const runningRow = el('div', 'model-gallery-field model-gallery-row')
  const runningInput = el('input')
  runningInput.type = 'checkbox'
  runningInput.checked = true
  const runningLabel = el('label')
  runningLabel.textContent = '设施运行中'
  runningRow.append(runningInput, runningLabel)
  panel.appendChild(runningRow)
  const runningNote = el('p', 'model-gallery-groups-note')
  runningNote.textContent =
    '关掉后设施停摆、运行灯变暗、夜间光晕降到待机亮度（与游戏内非运行状态一致）'
  panel.appendChild(runningNote)

  const wireframeRow = el('div', 'model-gallery-field model-gallery-row')
  const wireframeInput = el('input')
  wireframeInput.type = 'checkbox'
  const wireframeLabel = el('label')
  wireframeLabel.textContent = '线框模式'
  wireframeRow.append(wireframeInput, wireframeLabel)
  panel.appendChild(wireframeRow)

  const bboxRow = el('div', 'model-gallery-field model-gallery-row')
  const bboxInput = el('input')
  bboxInput.type = 'checkbox'
  const bboxLabel = el('label')
  bboxLabel.textContent = '显示全部包围盒'
  bboxRow.append(bboxInput, bboxLabel)
  panel.appendChild(bboxRow)

  const footprintRow = el('div', 'model-gallery-field model-gallery-row')
  const footprintInput = el('input')
  footprintInput.type = 'checkbox'
  footprintInput.checked = true
  const footprintLabel = el('label')
  footprintLabel.textContent = '显示占地网格'
  footprintRow.append(footprintInput, footprintLabel)
  panel.appendChild(footprintRow)
  const footprintNote = el('p', 'model-gallery-groups-note')
  footprintNote.textContent = `绿色网格 = 建造占地（每格 ${GRID_CELL_SIZE} 世界单位，与地图建造网格同尺度）`
  panel.appendChild(footprintNote)

  panel.appendChild(el('hr'))

  const searchInput = el('input')
  searchInput.type = 'text'
  searchInput.placeholder = '例如 lighthouse'
  panel.appendChild(field('关键字（modelKey）', searchInput))

  const groupChecks: HTMLInputElement[] = []

  function addGroupSection(title: string, groups: readonly ModelGroup[]): HTMLDivElement {
    const wrap = el('div', 'model-gallery-field')
    wrap.appendChild(el('label', 'model-gallery-field-label')).textContent = title
    const list = el('div', 'model-gallery-groups')
    for (const group of groups) {
      const label = el('label')
      const checkbox = el('input')
      checkbox.type = 'checkbox'
      checkbox.checked = true
      checkbox.dataset.group = group.id
      const count = entries.filter((entry) => entry.group.id === group.id).length
      label.append(checkbox, ` ${group.label} (${count})`)
      list.appendChild(label)
      groupChecks.push(checkbox)
    }
    wrap.appendChild(list)
    panel.appendChild(wrap)
    return wrap
  }

  addGroupSection('主题分组（装饰）', DECORATION_GROUPS)

  const facilityWrap = addGroupSection('分类（设施）', FACILITY_GROUPS)
  const migratedCount = entries.filter((entry) => entry.kind === 'facility').length
  const facilityNote = el('p', 'model-gallery-groups-note')
  facilityNote.textContent = `${migratedCount}/${FACILITY_DEFINITIONS_BY_MODEL_KEY.size} 个设施。摩天轮与过山车走 m3/LargeRideModels.ts 的自驱动模型，经适配器接入（见 L2 实施计划 §9/§10）`
  facilityWrap.appendChild(facilityNote)

  // Roads render through `rendering/roads`, an entirely separate path with
  // no model registry, so this row stays disabled — it gets its own plan.
  // See docs/planning/milestones/L2-设施模型注册表化-实施计划.md §1.2.
  const roadWrap = el('div', 'model-gallery-field')
  const roadList = el('div', 'model-gallery-groups is-placeholder')
  const roadLabel = el('label')
  const roadCheckbox = el('input')
  roadCheckbox.type = 'checkbox'
  roadCheckbox.disabled = true
  roadLabel.append(roadCheckbox, ' 🛤️ 道路')
  roadList.appendChild(roadLabel)
  roadWrap.appendChild(roadList)
  const roadNote = el('p', 'model-gallery-groups-note')
  roadNote.textContent = '道路走独立渲染路径，需单独立项《道路建模与审核计划》，暂不可用'
  roadWrap.appendChild(roadNote)
  panel.appendChild(roadWrap)

  const hintEl = el('div', 'model-gallery-status')
  hintEl.textContent =
    '左键拖动移动视角 · Shift/⌘ + 左键或中键拖动旋转 · 滚轮缩放 · 方向键或右键拖动平移（范围已限制，与游戏内镜头操作一致）'
  panel.appendChild(hintEl)

  const statusEl = el('div', 'model-gallery-status')
  panel.appendChild(statusEl)

  mount.appendChild(panel)

  // -------------------------------------------------------------------------
  // Detail panel (right)
  // -------------------------------------------------------------------------

  const detailPanel = el('div', 'model-gallery-detail-panel')
  const detailBody = el('div')
  detailPanel.appendChild(detailBody)
  mount.appendChild(detailPanel)
  renderDetailPanel(null)

  // -------------------------------------------------------------------------
  // Control wiring
  // -------------------------------------------------------------------------

  function applyWireframe(on: boolean): void {
    for (const entry of entries) {
      entry.cellRoot.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        const material = object.material
        if (Array.isArray(material))
          material.forEach((m) =>
            'wireframe' in m ? ((m as THREE.MeshStandardMaterial).wireframe = on) : undefined,
          )
        else if ('wireframe' in material) (material as THREE.MeshStandardMaterial).wireframe = on
      })
    }
  }

  function applyFilter(): void {
    const activeGroups = new Set(
      groupChecks.filter((input) => input.checked).map((input) => input.dataset.group),
    )
    const keyword = searchInput.value.trim().toLowerCase()
    let visibleCount = 0
    let errorCount = 0
    for (const entry of entries) {
      const groupOn = activeGroups.has(entry.group.id)
      const keywordOn = keyword.length === 0 || entry.modelKey.toLowerCase().includes(keyword)
      entry.visible = groupOn && keywordOn
      if (entry.visible) visibleCount += 1
      if (entry.error) errorCount += 1
    }
    if (selectedEntry && !selectedEntry.visible) selectEntry(null)
    reflowVisibleEntries()
    const decorationTotal = entries.filter((entry) => entry.kind === 'decoration').length
    const facilityTotal = entries.length - decorationTotal
    statusEl.textContent = `共 ${entries.length} 个模型（装饰 ${decorationTotal} · 设施 ${facilityTotal}） · 显示 ${visibleCount} 个${errorCount > 0 ? ` · ${errorCount} 个报错` : ''}`
  }

  const onHourInput = () => {
    hourValueSpan.textContent = `${Number(hourInput.value).toFixed(1)}h`
  }
  const onWireframeChange = () => applyWireframe(wireframeInput.checked)
  const onBboxChange = () => {
    showBboxGlobal = bboxInput.checked
    refreshBoxHelperVisibility()
  }
  const onFootprintChange = () => {
    for (const entry of entries) {
      if (entry.footprintOverlay) entry.footprintOverlay.visible = footprintInput.checked
    }
  }

  hourInput.addEventListener('input', onHourInput)
  wireframeInput.addEventListener('change', onWireframeChange)
  bboxInput.addEventListener('change', onBboxChange)
  footprintInput.addEventListener('change', onFootprintChange)
  // No handler needed: `tick` reads `runningInput.checked` every frame. The
  // listener exists only so the change is applied immediately when the
  // animation toggle is off and `tick` would otherwise show a stale pose.
  runningInput.addEventListener('change', () => refreshBoxHelperVisibility())
  searchInput.addEventListener('input', applyFilter)
  groupChecks.forEach((input) => input.addEventListener('change', applyFilter))

  applyFilter()

  // -------------------------------------------------------------------------
  // Animation loop
  // -------------------------------------------------------------------------

  let elapsed = 0
  let wallClock = 0
  const clock = new THREE.Clock()
  let rafId = 0
  let disposed = false

  function tick(): void {
    if (disposed) return
    const delta = clock.getDelta()
    const daylight = applyDaylight(Number(hourInput.value))

    const scaledDelta = animateInput.checked ? delta * Number(timeScaleInput.value || '1') : 0
    if (animateInput.checked) elapsed += scaledDelta

    // Wall-clock, independent of the animation toggle and time scale, so a
    // paused gallery still breathes its night glows at the game's rate.
    wallClock += delta
    const nightFactor = computeNightFactor(daylight)
    const pulse = computeGlowPulse(wallClock)
    const facilityRunning = runningInput.checked

    for (const entry of entries) {
      if (!entry.visible) continue
      if (entry.parts) {
        // The exact function `PlacedFacilityRenderer.update()` calls, with
        // the same park-wide nightFactor/pulse contract — that shared path
        // is why a judgement made here transfers to the game.
        // 时间滑块同时驱动光照与钟面 —— 拖它就能审报时是否正确。
        tickFacilityModel(
          entry.parts,
          scaledDelta,
          facilityRunning,
          nightFactor,
          pulse,
          Number(hourInput.value) / 24,
        )
        // …and the self-driving M3 rides get the same second call the game
        // makes right after its own `tickFacilityModel`. Two calls, not two
        // implementations: both sides still run the one copy of each.
        entry.largeRideModel?.update(scaledDelta, facilityRunning)
      } else if (animateInput.checked) {
        entry.instance?.update?.(elapsed, daylight)
      }
    }

    controls.update()
    clampPan()
    renderer.render(scene, camera)
    rafId = requestAnimationFrame(tick)
  }
  rafId = requestAnimationFrame(tick)

  if (entries.some((entry) => entry.error)) {
    console.warn(
      '[model-gallery] builder errors:',
      entries.filter((entry) => entry.error).map((entry) => `${entry.modelKey}: ${entry.error}`),
    )
  }

  // Console-only inspection hook — never read by the page itself. Handy for
  // jumping the camera at a specific cell (`__modelGallery.focus('modelKey')`)
  // without hunting for it in the grid by eye.
  ;(window as unknown as { __modelGallery: unknown }).__modelGallery = {
    camera,
    controls,
    entries,
    select: selectEntry,
    focus(modelKey: string, distance = 6) {
      const entry = entries.find((candidate) => candidate.modelKey === modelKey)
      if (!entry) {
        console.warn(`[model-gallery] no such modelKey: ${modelKey}`)
        return
      }
      const target = entry.cellRoot.position.clone().add(new THREE.Vector3(0, 1, 0))
      controls.target.copy(target)
      camera.position.copy(target).add(new THREE.Vector3(distance, distance * 1.1, distance))
      camera.zoom = 3
      camera.updateProjectionMatrix()
      controls.update()
    },
  }

  return {
    dispose() {
      if (disposed) return
      disposed = true
      cancelAnimationFrame(rafId)
      resizeObserver.disconnect()
      window.removeEventListener('resize', handleResize)
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
      renderer.domElement.removeEventListener('pointerup', handlePointerUp)
      renderer.domElement.removeEventListener('pointermove', handlePointerMove)
      controls.dispose()
      renderer.dispose()
      for (const entry of entries) {
        entry.instance?.dispose()
        if (entry.parts) disposeFacilityModelParts(entry.parts)
        // Owns its own geometries/materials — `disposeFacilityModelParts`
        // above finds none of them (see `wrapLargeRideModel`).
        entry.largeRideModel?.dispose()
      }
      owned.geometries.forEach((geometry) => geometry.dispose())
      owned.materials.forEach((material) => material.dispose())
      delete (window as unknown as { __modelGallery?: unknown }).__modelGallery
      mount.remove()
    },
  }
}
