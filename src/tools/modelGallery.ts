import { buildCarnivalParadePreview } from './carnival/carnivalParadePreview'
import { CARNIVAL_STREETSCAPE } from '../data/carnivalStreetscape'
import { CARNIVAL_STREETSCAPE_MODELS } from '../rendering/decorations/decorationModels/carnivalStreetscapeModels'
import { CARNIVAL_FACILITY_DEFINITIONS } from '../data/carnivalFacilities'
import { buildCarnivalEntranceMarker } from './carnival/carnivalEntranceMarker'
import { summarizeSceneCost } from '../rendering/sceneCost'
import { CARNIVAL_MODEL_BUDGETS } from './carnival/carnivalModelBudgets'
import {
  CARNIVAL_MODELS,
  carnivalKey,
  buildCarnivalModel,
  type CarnivalModelInstance,
} from './carnival/carnivalModels'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { FACILITY_DEFINITIONS } from '../data/facilities'
import { M3_FACILITY_DEFINITIONS } from '../data/m3Facilities'
import { WATER_FACILITY_DEFINITIONS } from '../data/waterFacilities'
import type { DecorationDefinition } from '../domain/decorations/Decoration'
import type { FacilityCategory, FacilityDefinition } from '../domain/facilities/Facility'
import { MapGrid } from '../domain/world/MapGrid'
import type { RoadCell } from '../domain/world/RoadNetwork'
import { ROAD_STYLES, roadRefundPerCell, type RoadStyle } from '../domain/world/RoadStyle'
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
import {
  SYDNEY_HARBOUR_KIT_META,
  SYDNEY_HARBOUR_KIT_MODELS,
} from '../themes/sydney/harbourKit/harbourKitModels'
import '../styles/modelGallery.css'
import { RoadRenderer } from '../rendering/roads/RoadRenderer'
import { frameOrthographicView } from './orthographicFraming'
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
   * `DecorationModelInstance`, facilities a `FacilityModelParts`, roads a
   * `RoadRenderer` batch. The three have different per-frame and disposal
   * contracts, so cells carry the distinction. */
  readonly kind: 'decoration' | 'facility' | 'road' | 'parade'
}

interface DecorationGroup extends ModelGroup {
  readonly kind: 'decoration'
  readonly builders: Record<string, DecorationModelBuilder>
}

const SYDNEY_HARBOUR_KIT_BY_KEY = new Map(
  SYDNEY_HARBOUR_KIT_META.map((item) => [item.key as string, item]),
)

const DECORATION_GROUPS: readonly DecorationGroup[] = (
  [
    {
      id: 'sydney-harbour-kit-preview',
      label: '悉尼港湾套件（待审）',
      builders: SYDNEY_HARBOUR_KIT_MODELS,
    },
    {
      id: 'carnival-streetscape',
      label: '嘉年华 · 路边配套',
      builders: CARNIVAL_STREETSCAPE_MODELS,
    },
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

const CARNIVAL_GROUPS: readonly ModelGroup[] = [
  '商店',
  '游乐设施',
  '公共设施',
  '道路',
  '游行花车',
].map((category) => ({
  id: `carnival-${category}`,
  label: category,
  kind: category === '道路' ? 'road' : category === '游行花车' ? 'parade' : 'facility',
}))
const CARNIVAL_BY_KEY = new Map(CARNIVAL_MODELS.map((model) => [carnivalKey(model), model]))

/** modelKey → its `FacilityDefinition`, across the base catalogue and the
 * M3 large rides. The facility counterpart of `DEFINITIONS_BY_MODEL_KEY`. */
const FACILITY_DEFINITIONS_BY_MODEL_KEY = new Map<string, FacilityDefinition>(
  [
    ...Object.values(FACILITY_DEFINITIONS),
    ...Object.values(M3_FACILITY_DEFINITIONS),
    ...Object.values(CARNIVAL_FACILITY_DEFINITIONS),
    ...Object.values(WATER_FACILITY_DEFINITIONS),
  ].map((definition) => [definition.modelKey, definition]),
)

/** The build-menu categories facilities are filed under. ids/labels/icons
 * copied verbatim from each theme's `*Facilities.ts` so the wording matches
 * what players see. Roads are not one of these — they render through
 * `rendering/roads`, an entirely separate path with no model registry, so
 * they get their own block below (`ROAD_GROUP`). */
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

const ROAD_GROUP: ModelGroup = { id: 'road', label: '🛤️ 道路', kind: 'road' }

/**
 * The tile pattern every road cell is built from, in grid coordinates on a
 * 5×5 scratch grid.
 *
 * Deliberately an **L with a stub**, not a straight run: the three things a
 * road style has to be judged on are the long edge, the *outside* corner and
 * the *inside* corner, and a straight strip shows only the first. The stub at
 * (2,2) also produces a T-junction, which is where the trim-shortening rule
 * (`RoadRenderer.trimMatrix`) either works or leaves a flickering overlap.
 */
const ROAD_DEMO_PATH: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [2, 1],
  [3, 1],
  [3, 2],
  [3, 3],
  [2, 2],
]

/**
 * One cell to build, resolved before any three.js object exists so the two
 * registries' different shapes are reconciled in exactly one place.
 */
type CellSpec =
  | {
      readonly kind: 'prototype'
      readonly modelKey: string
      readonly group: ModelGroup
      readonly build: () => CarnivalModelInstance
    }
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
  | {
      readonly kind: 'road'
      readonly modelKey: string
      readonly group: ModelGroup
      readonly style: RoadStyle
    }

function collectCellSpecs(): CellSpec[] {
  const specs: CellSpec[] = []
  for (const group of DECORATION_GROUPS) {
    for (const modelKey of Object.keys(group.builders).sort()) {
      specs.push({ kind: 'decoration', modelKey, group, build: group.builders[modelKey]! })
    }
  }
  for (const model of CARNIVAL_MODELS) {
    if (model.key === 'star-moon-float') continue
    if (model.key === 'parade-base') {
      specs.push({
        kind: 'prototype',
        modelKey: carnivalKey(model),
        group: CARNIVAL_GROUPS.find((g) => g.label === '游行花车')!,
        build: buildCarnivalParadePreview,
      })
      continue
    }
    const modelKey = carnivalKey(model)
    const group = CARNIVAL_GROUPS.find((group) => group.label === model.category)!
    const definition = CARNIVAL_FACILITY_DEFINITIONS[modelKey]
    if (definition)
      specs.push({
        kind: 'facility',
        modelKey,
        group,
        definition,
        build: () => ({
          parts: FACILITY_MODEL_REGISTRY[modelKey]!({
            definition,
            worldWidth: definition.footprint.width * GRID_CELL_SIZE,
            worldDepth: definition.footprint.height * GRID_CELL_SIZE,
            facilityId: `gallery-${modelKey}`,
            flightRange: 0,
          }),
          largeRideModel: null,
        }),
      })
    else
      specs.push({ kind: 'prototype', modelKey, group, build: () => buildCarnivalModel(model.key) })
  }
  for (const [index, category] of FACILITY_CATEGORY_GROUPS.entries()) {
    const group = FACILITY_GROUPS[index]!
    const keys = Object.keys(FACILITY_MODEL_REGISTRY)
      .filter(
        (modelKey) =>
          !CARNIVAL_BY_KEY.has(modelKey) &&
          FACILITY_DEFINITIONS_BY_MODEL_KEY.get(modelKey)?.category === category.id,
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
  for (const style of ROAD_STYLES) {
    specs.push({ kind: 'road', modelKey: `road-${style.id}`, group: ROAD_GROUP, style })
  }
  return specs
}

/** modelKey → its game-facing `DecorationDefinition`, joined across every
 * theme's decoration list (Paris excluded — it isn't in the model registry
 * either, see the module doc comment above). */
const DEFINITIONS_BY_MODEL_KEY = new Map<string, DecorationDefinition>(
  [
    ...Object.values(CARNIVAL_STREETSCAPE),
    ...Object.values(SYDNEY_DECORATIONS),
    ...Object.values(GUANGZHOU_DECORATIONS),
    ...Object.values(EGYPT_DECORATIONS),
    ...Object.values(NEW_ZEALAND_DECORATIONS),
    ...Object.values(ATOLL_LAGOON_DECORATIONS),
  ].map((definition) => [definition.modelKey, definition]),
)

interface GalleryEntry {
  readonly kind: 'decoration' | 'facility' | 'road' | 'parade'
  readonly modelKey: string
  readonly group: ModelGroup
  readonly definition: DecorationDefinition | null
  /** Set for facility cells only; the facility counterpart of `definition`. */
  readonly facilityDefinition: FacilityDefinition | null
  /** Build footprint in grid cells, from whichever definition this cell has. */
  readonly footprint: { width: number; height: number } | null
  readonly cellRoot: THREE.Group
  readonly instance: DecorationModelInstance | CarnivalModelInstance | null
  /** Set for facility cells only; driven per frame by `tickFacilityModel`. */
  readonly parts: FacilityModelParts | null
  /**
   * Set only for the two M3 large rides, which animate through their own
   * closure rather than `RideAnimation` data — the render loop must call
   * `update` on this in addition to `tickFacilityModel`, mirroring what
   * `PlacedFacilityRenderer.update()` does in game.
   */
  readonly largeRideModel: LargeRideModel | null
  /**
   * Set for road cells only. Roads have no model registry and no per-frame
   * behaviour — the renderer is kept purely so `dispose()` can free the
   * geometries and materials it owns, which no other path here tracks.
   */
  readonly roadRenderer: RoadRenderer | null
  /** Set for road cells only; drives the detail panel's facts. */
  readonly roadStyle: RoadStyle | null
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

/**
 * Builds one road cell: a short stretch of road in one style, laid out on a
 * throwaway 5×5 grid and re-centred on the pad.
 *
 * Roads are the one thing in this gallery with **no model builder at all** —
 * `RoadRenderer` owns both the geometry and the layout rules (which edges get
 * a curb, how corners are shortened so they don't z-fight). So the cell drives
 * the real renderer rather than reproducing its output, exactly as the
 * facility cells drive the real `tickFacilityModel`. A reviewer looking at a
 * corner here is looking at the same code the park runs.
 *
 * `groundSurfaceY` is 0 because the cell root already sits on the pad; the
 * renderer's own offsets are relative to it either way.
 */
function buildRoadCell(style: RoadStyle): RoadRenderer {
  const grid = new MapGrid({
    width: 5,
    height: 5,
    cellSize: GRID_CELL_SIZE,
    originWorldX: -(5 * GRID_CELL_SIZE) / 2,
    originWorldZ: -(5 * GRID_CELL_SIZE) / 2,
    buildableRadius: 5 * GRID_CELL_SIZE,
  })
  // The renderer adds its root to whatever scene it is handed; a throwaway
  // one keeps that side effect off the gallery scene, and the caller then
  // parents `root` into the cell itself.
  const renderer = new RoadRenderer(grid, new THREE.Scene(), 0)
  const cells: RoadCell[] = ROAD_DEMO_PATH.map(([x, y]) => ({
    coordinate: { x, y },
    visitorCount: 0,
    style: style.id,
  }))
  renderer.sync(cells)
  // Centre the pattern on the pad. The demo path is not symmetric about the
  // grid's middle, and an off-centre stretch reads as "this style is offset"
  // rather than "this cell is laid out differently from the others".
  const centre = new THREE.Box3().setFromObject(renderer.root).getCenter(new THREE.Vector3())
  renderer.root.position.set(-centre.x, 0, -centre.z)
  return renderer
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

  const prototype = CARNIVAL_BY_KEY.get(entry.modelKey)
  if (prototype) {
    primary.push(['审核阶段', 'M15-B · 模型视觉评审'])
    if (prototype.key === 'parade-base')
      primary.push(['组合展示', '花仙子花车 + 花车起点门；环线仅用于画廊预览'])
    primary.push(['建造分类', prototype.category])
    primary.push(['计划职责', prototype.purpose])
    primary.push([
      '候选占地',
      prototype.footprint
        ? `${prototype.footprint[0]}×${prototype.footprint[1]} 格`
        : '运行实体，不占建设格',
    ])
    primary.push([
      '接入状态',
      CARNIVAL_FACILITY_DEFINITIONS[entry.modelKey]
        ? '已接入八主题建造与营业；巡游、收集奖励待后续'
        : '预览模型；巡游待后续接入',
    ])
    if (prototype.footprint && prototype.key !== 'parade-lane')
      primary.push(['入口标识', '绿色小旗为接路状态预览；实际连通性待场景接入'])
    const costRoot = entry.instance?.group ?? entry.parts?.group.getObjectByName(entry.modelKey)
    if (costRoot) {
      const cost = summarizeSceneCost(costRoot)
      const baseBudget = CARNIVAL_MODEL_BUDGETS[prototype.key]
      const budget =
        prototype.key === 'parade-base'
          ? {
              drawCalls: baseBudget.drawCalls + CARNIVAL_MODEL_BUDGETS['star-moon-float'].drawCalls,
              triangles: baseBudget.triangles + CARNIVAL_MODEL_BUDGETS['star-moon-float'].triangles,
            }
          : baseBudget
      primary.push([
        '主通道提交',
        `${cost.drawCalls} / 预算 ${budget.drawCalls}（不含阴影、入口旗、展台和游客标尺）`,
      ])
      primary.push([
        '三角面',
        `${cost.triangles.toLocaleString()} / 预算 ${budget.triangles.toLocaleString()}`,
      ])
    }
  }
  const road = entry.roadStyle
  const facility = entry.facilityDefinition
  const harbourKitMeta = SYDNEY_HARBOUR_KIT_BY_KEY.get(entry.modelKey)
  if (harbourKitMeta) {
    primary.push(['审核阶段', 'M15-C2-b · Polyfork 离线烘焙待审（未接入场景）'])
    primary.push(['用途', harbourKitMeta.purpose])
    if (entry.instance) {
      const cost = summarizeSceneCost(entry.instance.group)
      primary.push(['主通道提交', `${cost.drawCalls}`])
      primary.push([
        '三角面',
        `${cost.triangles.toLocaleString()} / 预算 ${harbourKitMeta.budgetTriangles.toLocaleString()}（原始 ${harbourKitMeta.originalTriangles.toLocaleString()}）`,
      ])
    }
    primary.push([
      '夜间发光',
      harbourKitMeta.hasNightGlow ? '有（将时间滑块调至夜间可验收）' : '无',
    ])
    primary.push(['资产来源', harbourKitMeta.credit])
    primary.push(['修改说明', harbourKitMeta.modifications])
  } else if (road) {
    primary.push(['描述', road.description])
    primary.push(['铺设造价', `🪙 ${road.costPerCell} / 格`])
    primary.push(['拆除返还', `🪙 ${roadRefundPerCell(road.id)} / 格`])
    primary.push(['路面顶面高度', `${road.surface.topY} （相对可建造地面）`])
    primary.push(['镶边', road.trim ? `有，顶面 ${road.trim.height}` : '无'])
    primary.push([
      '面层贴花',
      road.inlay ? `${road.inlay.count} 块 / 格（${road.inlay.layout}）` : '无',
    ])
    // 样式只改外观和造价，不改任何数值——把这条写在面板上，免得审核时反复问。
    primary.push(['对玩法的影响', '仅造价与外观；寻路、连通性、游客速度均与其它样式一致'])
  } else if (facility) {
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
    ['类型', entry.kind],
    ['定义 ID', definition?.id ?? facility?.id ?? road?.id ?? '—'],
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

  const PARADE_PAD_SIZE = 35
  const paradePadGeometry = new THREE.CircleGeometry(PARADE_PAD_SIZE / 2, 40)
  paradePadGeometry.rotateX(-Math.PI / 2)
  const padGeometry = new THREE.CircleGeometry(PAD_SIZE / 2, 24)
  padGeometry.rotateX(-Math.PI / 2)
  /**
   * Road cells need their own pad: `ROAD_DEMO_PATH` spans 3×3 build cells
   * (6 world units) plus curbs, which overhangs the decoration pad. Sized off
   * the constant rather than hard-coded so lengthening the demo path can't
   * silently push the road off its own pad.
   */
  const ROAD_PAD_SIZE = Math.max(PAD_SIZE, 3 * GRID_CELL_SIZE * 1.45)
  const ROAD_SPACING = ROAD_PAD_SIZE + 3
  const roadPadGeometry = new THREE.CircleGeometry(ROAD_PAD_SIZE / 2, 24)
  roadPadGeometry.rotateX(-Math.PI / 2)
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
    geometries: [padGeometry, facilityPadGeometry, roadPadGeometry, paradePadGeometry],
    materials: [padMaterial, footprintFillMaterial, footprintLineMaterial],
  }
  const getFootprintGeometry = makeFootprintGeometryCache(owned)

  const entries: GalleryEntry[] = []
  const entryByCellRoot = new Map<THREE.Object3D, GalleryEntry>()

  for (const spec of specs) {
    const { modelKey, group } = spec
    const displayKind = spec.kind === 'prototype' ? group.kind : spec.kind
    const padSize =
      displayKind === 'parade'
        ? PARADE_PAD_SIZE
        : displayKind === 'facility'
          ? FACILITY_PAD_SIZE
          : displayKind === 'road'
            ? ROAD_PAD_SIZE
            : PAD_SIZE
    const cellRoot = new THREE.Group()
    cellRoot.name = `Gallery Cell ${modelKey}`

    let instance: DecorationModelInstance | CarnivalModelInstance | null = null
    let parts: FacilityModelParts | null = null
    let largeRideModel: LargeRideModel | null = null
    let roadRenderer: RoadRenderer | null = null
    let error: string | null = null
    let modelRoot: THREE.Object3D
    try {
      if (spec.kind === 'decoration' || spec.kind === 'prototype') {
        instance = spec.build()
        modelRoot = instance.group
        if (spec.kind === 'prototype') {
          parts = buildCarnivalEntranceMarker(CARNIVAL_BY_KEY.get(modelKey)!.key)
          if (parts) cellRoot.add(parts.group)
        }
      } else if (spec.kind === 'road') {
        roadRenderer = buildRoadCell(spec.style)
        modelRoot = roadRenderer.root
      } else {
        const built = spec.build()
        parts = built.parts
        largeRideModel = built.largeRideModel
        // The same flagged pole the game plants on the entrance tile, so a
        // reviewer can see a flag that clips into or hides the model it
        // belongs to. Its material is tracked on `parts`, so it is released
        // along with everything else.
        const entranceMaterial = createEntranceMaterial()
        if (CARNIVAL_BY_KEY.has(modelKey)) {
          entranceMaterial.color.setHex(0x43cc72)
          entranceMaterial.emissive.setHex(0x165a31)
        }
        addEntranceMarker(parts, entranceMaterial, spec.definition, GRID_CELL_SIZE)
        if (parts.followTarget && !CARNIVAL_BY_KEY.has(modelKey))
          parts.followTarget.add(buildFollowTargetMarker(owned))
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
      displayKind === 'parade'
        ? paradePadGeometry
        : displayKind === 'facility'
          ? facilityPadGeometry
          : displayKind === 'road'
            ? roadPadGeometry
            : padGeometry,
      padMaterial,
    )
    pad.receiveShadow = true
    cellRoot.add(pad)

    const definition =
      spec.kind === 'decoration' ? (DEFINITIONS_BY_MODEL_KEY.get(modelKey) ?? null) : null
    const facilityDefinition = spec.kind === 'facility' ? spec.definition : null
    const roadStyle = spec.kind === 'road' ? spec.style : null
    const candidateFootprint = CARNIVAL_BY_KEY.get(modelKey)?.footprint
    const footprint =
      definition?.footprint ??
      facilityDefinition?.footprint ??
      (candidateFootprint ? { width: candidateFootprint[0], height: candidateFootprint[1] } : null)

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
      kind: displayKind,
      modelKey,
      group,
      definition,
      facilityDefinition,
      footprint,
      cellRoot,
      instance,
      parts,
      largeRideModel,
      roadRenderer,
      roadStyle,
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

  /**
   * Three stacked blocks — decorations on their tight grid, then facilities
   * on a wider one, then roads.
   *
   * Each block has its own pitch because the three kinds differ by an order
   * of magnitude in ground area: laying them all on one grid makes the big
   * rides overlap their neighbours and leaves acres of empty pad around a
   * lamp post. Column counts are computed once from the **full** set, not the
   * filtered one, so a cell doesn't jump to a different column every time a
   * filter changes — only the compaction within a block moves.
   *
   * Each block's Z origin follows the rows the blocks above it are *actually
   * showing*, so unticking a whole kind pulls the ones below it up rather
   * than leaving a large empty gap.
   */
  const LAYOUT_BLOCKS = (['decoration', 'facility', 'road', 'parade'] as const).map((kind) => {
    const count = entries.filter((entry) => entry.kind === kind).length
    const spacing =
      kind === 'parade'
        ? PARADE_PAD_SIZE + 3
        : kind === 'facility'
          ? FACILITY_SPACING
          : kind === 'road'
            ? ROAD_SPACING
            : SPACING
    const columns = Math.max(1, Math.ceil(Math.sqrt(count)))
    return { kind, spacing, columns, rows: Math.max(1, Math.ceil(count / columns)) }
  })

  /** The widest a block can ever get. Blocks are centred on this. */
  const LAYOUT_WIDTH = Math.max(...LAYOUT_BLOCKS.map((block) => block.columns * block.spacing))

  function reflowVisibleEntries(): void {
    for (const entry of entries) entry.cellRoot.visible = entry.visible

    let z0 = 0
    for (const block of LAYOUT_BLOCKS) {
      const visibleInBlock = entries.filter(
        (entry) => entry.visible && entry.kind === block.kind,
      ).length
      // Centre each block on the widest one. Left-aligning them (the first
      // version) put the three-cell road block hard against the left edge of a
      // facility block five times its width, so it sat in a corner under the
      // control panel while the middle of the screen was empty — which is
      // exactly what "the models aren't in the middle" looked like.
      const blockWidth = Math.min(visibleInBlock, block.columns) * block.spacing
      const x0 = (LAYOUT_WIDTH - blockWidth) / 2

      let index = 0
      for (const entry of entries) {
        if (!entry.visible || entry.kind !== block.kind) continue
        const col = index % block.columns
        const row = Math.floor(index / block.columns)
        entry.cellRoot.position.set(x0 + col * block.spacing, 0, z0 + row * block.spacing)
        index += 1
      }
      const visibleRows = Math.ceil(index / block.columns)
      if (visibleRows > 0) z0 += visibleRows * block.spacing + BLOCK_GAP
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

  const gridSpanX = LAYOUT_WIDTH
  const gridSpanZ = LAYOUT_BLOCKS.reduce(
    (total, block) => total + block.rows * block.spacing + BLOCK_GAP,
    -BLOCK_GAP,
  )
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
  /**
   * How much of the frustum the fitted content fills. Below 1 so the outermost
   * pads keep a margin instead of touching the window edge, and so a cell that
   * grows a little (a taller model, a longer road demo) doesn't immediately
   * get clipped.
   */
  const FIT_MARGIN = 0.9

  /**
   * Horizontal space the two floating panels take, in CSS pixels — the sum of
   * each panel's `left`/`right` offset, its width, and the same offset again
   * as breathing room. **Must track `modelGallery.css`'s
   * `.model-gallery-panel` / `.model-gallery-detail-panel`**; the fit uses them
   * to keep content out from under the panels, and if they drift the only
   * symptom is cells quietly hiding behind a panel again.
   */
  const LEFT_PANEL_PX = 12 + 264 + 12
  const RIGHT_PANEL_PX = 12 + 280 + 12

  /**
   * Frames the camera on whatever is **currently visible**.
   *
   * The gallery used to compute one fixed camera from the *unfiltered* grid's
   * span and never touch it again: `viewHeight = max(spanX, spanZ) * 0.85`,
   * target at the full grid's centre. Two things went wrong with that. The
   * span is measured on the ground plane, but the camera looks down a
   * three-quarter diagonal, so the projected content is wider than the span
   * and overflowed the window — the view opened too close. And because the
   * target was the *full* grid's centre while `reflowVisibleEntries` compacts
   * the visible cells toward the origin, any filter left the models bunched in
   * the top-left with empty grid where the camera was pointing.
   *
   * The measurement itself lives in `orthographicFraming.ts`, shared with the
   * scene layout editor, which opened with the same class of bug.
   */
  function frameVisibleEntries(): void {
    const cellBox = new THREE.Box3()
    const boxes: THREE.Box3[] = []
    for (const entry of entries) {
      if (!entry.visible) continue
      boxes.push(cellBox.setFromObject(entry.cellRoot).clone())
    }
    const framed = frameOrthographicView({
      camera,
      controls,
      boxes,
      canvasWidth: mountSize().width,
      insetLeftPx: LEFT_PANEL_PX,
      insetRightPx: RIGHT_PANEL_PX,
      margin: FIT_MARGIN,
    })
    if (!framed) return
    // The pan clamp runs every frame anyway; applying it here too means the
    // freshly framed target is already legal, instead of being tugged sideways
    // on the very next frame and losing the centring we just computed.
    clampPan()
    controls.update()
  }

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

  /**
   * Set the first time the reviewer orbits, pans or zooms. Until then the view
   * is still "whatever the gallery chose", and re-fitting it on resize is
   * helpful — the mount is often 0×0 on the very first layout pass, so the
   * opening frame would otherwise be solved against a fallback aspect ratio
   * and come out mis-framed. Once the camera has been touched, resizing must
   * not throw away where the reviewer parked it.
   */
  let cameraAdjustedByUser = false

  function handleResize(): void {
    const { width, height } = mountSize()
    const nextAspect = width / height
    camera.left = -halfHeight * nextAspect
    camera.right = halfHeight * nextAspect
    camera.updateProjectionMatrix()
    renderer.setSize(width, height)
    if (!cameraAdjustedByUser) frameVisibleEntries()
  }
  controls.addEventListener('start', () => {
    cameraAdjustedByUser = true
  })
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
    title.textContent =
      SYDNEY_HARBOUR_KIT_BY_KEY.get(entry.modelKey)?.name ??
      CARNIVAL_BY_KEY.get(entry.modelKey)?.name ??
      entry.definition?.name ??
      entry.facilityDefinition?.name ??
      entry.roadStyle?.label ??
      entry.modelKey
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
  searchInput.placeholder = '例如 爆米花 / carnival'
  panel.appendChild(field('关键字（名称 / modelKey）', searchInput))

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

  const carnivalSection = el('div', 'model-gallery-field')
  panel.appendChild(carnivalSection)
  const carnivalButton = el('button', 'model-gallery-reset-view')
  carnivalButton.textContent = '只看嘉年华建模（13 项）'
  carnivalButton.addEventListener('click', () => {
    searchInput.value = ''
    groupChecks.forEach((input) => {
      input.checked = input.dataset.group?.startsWith('carnival-') ?? false
    })
    applyFilter()
  })
  carnivalSection.appendChild(carnivalButton)
  let scaleReview: { dispose(): void } | undefined
  const scaleButton = el('button', 'model-gallery-reset-view')
  scaleButton.textContent = '嘉年华三主题尺度对照'
  scaleButton.addEventListener('click', async () => {
    scaleButton.disabled = true
    try {
      const { mountCarnivalScaleReview } = await import('./carnival/carnivalScaleReview')
      if (!disposed)
        scaleReview = mountCarnivalScaleReview(() => {
          scaleButton.disabled = false
          scaleReview = undefined
        })
    } finally {
      if (!scaleReview) scaleButton.disabled = false
    }
  })
  carnivalSection.appendChild(scaleButton)

  addGroupSection('主题分组（装饰）', DECORATION_GROUPS)

  const facilityWrap = addGroupSection('分类（设施，含 M15-B 初版）', [
    ...FACILITY_GROUPS,
    ...CARNIVAL_GROUPS.filter((group) => group.kind === 'facility'),
  ])
  const migratedCount = entries.filter((entry) => entry.facilityDefinition !== null).length
  const facilityNote = el('p', 'model-gallery-groups-note')
  facilityNote.textContent = `${migratedCount}/${FACILITY_DEFINITIONS_BY_MODEL_KEY.size} 个设施。摩天轮与过山车走 m3/LargeRideModels.ts 的自驱动模型，经适配器接入（见 L2 实施计划 §9/§10）`
  facilityWrap.appendChild(facilityNote)

  // Roads render through `rendering/roads` rather than a model registry, so
  // their cells drive the real `RoadRenderer` instead of a builder — see
  // `buildRoadCell`. The block is one cell per style.
  const roadWrap = addGroupSection('样式（道路，含初版）', [
    ROAD_GROUP,
    ...CARNIVAL_GROUPS.filter((group) => group.kind === 'road'),
  ])
  addGroupSection(
    '游行花车（基座 / 运行车体初版）',
    CARNIVAL_GROUPS.filter((group) => group.kind === 'parade'),
  )
  const roadNote = el('p', 'model-gallery-groups-note')
  roadNote.textContent = `${ROAD_STYLES.length} 档道路样式，走 rendering/roads 的实例化渲染路径（与游戏同一份代码）。每格演示一段带内外转角与三岔口的路，样式只影响外观与造价`
  roadWrap.appendChild(roadNote)

  // The counterpart of the game HUD's 「回到公园中心」: one click puts the view
  // back to the framing the gallery opens with, for whatever is on screen now.
  const resetViewButton = el('button', 'model-gallery-reset-view')
  resetViewButton.type = 'button'
  resetViewButton.textContent = '⤢ 回到画面中心'
  resetViewButton.addEventListener('click', () => frameVisibleEntries())
  const resetViewField = el('div', 'model-gallery-field')
  resetViewField.appendChild(resetViewButton)
  panel.appendChild(resetViewField)

  const hintEl = el('div', 'model-gallery-status')
  hintEl.textContent =
    '左键拖动移动视角 · Shift/⌘ + 左键或中键拖动旋转 · 滚轮缩放 · 方向键或右键拖动平移（范围已限制，与游戏内镜头操作一致）· 切换筛选会自动重新取景'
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
      const keywordOn =
        keyword.length === 0 ||
        `${entry.modelKey} ${SYDNEY_HARBOUR_KIT_BY_KEY.get(entry.modelKey)?.name ?? CARNIVAL_BY_KEY.get(entry.modelKey)?.name ?? entry.definition?.name ?? entry.facilityDefinition?.name ?? ''}`
          .toLowerCase()
          .includes(keyword)
      entry.visible = groupOn && keywordOn
      if (entry.visible) visibleCount += 1
      if (entry.error) errorCount += 1
    }
    if (selectedEntry && !selectedEntry.visible) selectEntry(null)
    reflowVisibleEntries()
    // Re-frame on every filter change, not just at startup: `reflowVisibleEntries`
    // compacts the survivors toward the origin, so a camera left pointing at
    // the old centre ends up staring at empty grid with the models bunched in
    // a corner.
    frameVisibleEntries()
    const decorationTotal = entries.filter((entry) => entry.kind === 'decoration').length
    const roadTotal = entries.filter((entry) => entry.kind === 'road').length
    const facilityTotal = entries.filter((entry) => entry.kind === 'facility').length
    const paradeTotal = entries.filter((entry) => entry.kind === 'parade').length
    statusEl.textContent = `共 ${entries.length} 个模型（装饰 ${decorationTotal} · 设施 ${facilityTotal} · 道路 ${roadTotal} · 游行花车 ${paradeTotal}） · 显示 ${visibleCount} 个${errorCount > 0 ? ` · ${errorCount} 个报错` : ''}`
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
    if (scaleReview) {
      rafId = requestAnimationFrame(tick)
      return
    }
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
      }
      // Prototype entrance-marker parts have their own lifecycle, but must not
      // replace the model's animation update. Both paths run when both exist.
      if (CARNIVAL_BY_KEY.has(entry.modelKey)) {
        ;(entry.instance as CarnivalModelInstance | null)?.update?.(
          elapsed,
          daylight,
          facilityRunning,
        )
      } else if (!entry.parts) entry.instance?.update?.(elapsed, daylight)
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
    frame: frameVisibleEntries,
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
      scaleReview?.dispose()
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
        // Same story for roads: the renderer owns three geometries and up to
        // three materials per style, tracked nowhere else.
        entry.roadRenderer?.dispose()
      }
      owned.geometries.forEach((geometry) => geometry.dispose())
      owned.materials.forEach((material) => material.dispose())
      delete (window as unknown as { __modelGallery?: unknown }).__modelGallery
      mount.remove()
    },
  }
}
