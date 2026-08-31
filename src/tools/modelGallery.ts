import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import type { DecorationDefinition } from '../domain/decorations/Decoration'
import {
  DAY_CYCLE_LIGHTS,
  DAY_PHASES,
  MOONLIGHT_FRACTION,
  computePhaseWeights,
  computeSunDirection,
} from '../domain/weather/dayCycle'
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
import { EGYPT_DECORATIONS } from '../themes/egypt/egyptDecorations'
import { GUANGZHOU_DECORATIONS } from '../themes/guangzhou/guangzhouDecorations'
import { NEW_ZEALAND_DECORATIONS } from '../themes/newZealand/newZealandDecorations'
import { SYDNEY_DECORATIONS } from '../themes/sydney/sydneyDecorations'
import '../styles/modelGallery.css'
import { VISITOR_FIGURE_GEOMETRY, VISITOR_REFERENCE_HEIGHT } from './visitorScaleReference'

/**
 * Model gallery — see docs/planning/建模与场景审核工作台-实施计划.md.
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
  readonly builders: Record<string, DecorationModelBuilder>
}

const GROUPS: readonly ModelGroup[] = [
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
  { id: 'egypt-exploration', label: '埃及 · 探索', builders: EGYPT_EXPLORATION_DECORATION_MODELS },
  {
    id: 'egypt-market-oasis',
    label: '埃及 · 集市绿洲',
    builders: EGYPT_MARKET_OASIS_DECORATION_MODELS,
  },
  { id: 'nz-pasture', label: '新西兰 · 牧场', builders: NEW_ZEALAND_PASTURE_DECORATION_MODELS },
  { id: 'nz-forest', label: '新西兰 · 森林', builders: NEW_ZEALAND_FOREST_DECORATION_MODELS },
]

/** Facility-side build categories the gallery doesn't cover yet (L2, see
 * docs/planning/建模与场景审核工作台-实施计划.md §6/§9.2) — rendered as
 * disabled placeholder rows so the filter panel's layout is already
 * planned for them. ids/labels/icons copied verbatim from each theme's
 * `*Facilities.ts` build-menu categories (`ride`/`shop`/`public-facility`/
 * `road`) so the wording will already match once L2 wires real data in. */
const FACILITY_CATEGORY_PLACEHOLDERS: ReadonlyArray<{
  readonly id: string
  readonly label: string
  readonly icon: string
}> = [
  { id: 'ride', label: '游乐设施', icon: '🎡' },
  { id: 'shop', label: '商店', icon: '🍦' },
  { id: 'public-facility', label: '公共设施', icon: '🚻' },
  { id: 'road', label: '道路', icon: '🛤️' },
]

/** modelKey → its game-facing `DecorationDefinition`, joined across every
 * theme's decoration list (Paris excluded — it isn't in the model registry
 * either, see the module doc comment above). */
const DEFINITIONS_BY_MODEL_KEY = new Map<string, DecorationDefinition>(
  [
    ...Object.values(SYDNEY_DECORATIONS),
    ...Object.values(GUANGZHOU_DECORATIONS),
    ...Object.values(EGYPT_DECORATIONS),
    ...Object.values(NEW_ZEALAND_DECORATIONS),
  ].map((definition) => [definition.modelKey, definition]),
)

interface GalleryEntry {
  readonly modelKey: string
  readonly group: ModelGroup
  readonly definition: DecorationDefinition | null
  readonly cellRoot: THREE.Group
  readonly instance: DecorationModelInstance | null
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

const PAD_SIZE = 5.5
const SPACING = 8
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
  const g = VISITOR_FIGURE_GEOMETRY
  const skin = new THREE.MeshStandardMaterial({ color: 0xf1b58a, roughness: 0.8 })
  const shirt = new THREE.MeshStandardMaterial({ color: 0x46a7d4, roughness: 0.75 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x33475b, roughness: 0.85 })
  const headGeometry = new THREE.SphereGeometry(g.headRadius, 12, 8)
  const bodyGeometry = new THREE.CapsuleGeometry(g.bodyRadius, g.bodyLength, 3, 8)
  const legGeometry = new THREE.BoxGeometry(g.legWidth, g.legHeight, g.legDepth)
  const head = new THREE.Mesh(headGeometry, skin)
  const body = new THREE.Mesh(bodyGeometry, shirt)
  const leftLeg = new THREE.Mesh(legGeometry, dark)
  const rightLeg = new THREE.Mesh(legGeometry, dark)
  head.position.y = g.headY
  body.position.y = g.bodyY
  leftLeg.position.set(-g.legOffsetX, g.legY, 0)
  rightLeg.position.set(g.legOffsetX, g.legY, 0)
  const root = new THREE.Group()
  root.name = 'Scale Reference Visitor'
  root.add(head, body, leftLeg, rightLeg)
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) object.castShadow = true
  })
  owned.geometries.push(headGeometry, bodyGeometry, legGeometry)
  owned.materials.push(skin, shirt, dark)
  return root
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

  if (definition) {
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
    ['定义 ID', definition?.id ?? '—'],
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
    geometries: [padGeometry],
    materials: [padMaterial, footprintFillMaterial, footprintLineMaterial],
  }
  const getFootprintGeometry = makeFootprintGeometryCache(owned)

  const entries: GalleryEntry[] = []
  const entryByCellRoot = new Map<THREE.Object3D, GalleryEntry>()

  for (const group of GROUPS) {
    for (const modelKey of Object.keys(group.builders).sort()) {
      const cellRoot = new THREE.Group()
      cellRoot.name = `Gallery Cell ${modelKey}`

      let instance: DecorationModelInstance | null = null
      let error: string | null = null
      let modelRoot: THREE.Object3D
      try {
        instance = group.builders[modelKey]!()
        modelRoot = instance.group
      } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught)
        modelRoot = buildErrorPlaceholder(owned)
      }
      cellRoot.add(modelRoot)

      const figure = buildReferenceFigure(owned)
      figure.position.set(-PAD_SIZE / 2 + 0.7, 0, 0)
      cellRoot.add(figure)

      const pad = new THREE.Mesh(padGeometry, padMaterial)
      pad.receiveShadow = true
      cellRoot.add(pad)

      const definition = DEFINITIONS_BY_MODEL_KEY.get(modelKey) ?? null
      let footprintOverlay: THREE.Group | null = null
      if (definition) {
        const { fill, lines } = getFootprintGeometry(
          definition.footprint.width,
          definition.footprint.height,
        )
        const fillMesh = new THREE.Mesh(fill, footprintFillMaterial)
        fillMesh.position.y = 0.015
        const gridLines = new THREE.LineSegments(lines, footprintLineMaterial)
        gridLines.position.y = 0.02
        footprintOverlay = new THREE.Group()
        footprintOverlay.name = `Footprint ${definition.footprint.width}x${definition.footprint.height}`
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
        modelKey,
        group,
        definition,
        cellRoot,
        instance,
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
  }

  const GRID_COLUMNS = Math.max(1, Math.ceil(Math.sqrt(entries.length)))
  const GRID_ROWS = Math.max(1, Math.ceil(entries.length / GRID_COLUMNS))

  function reflowVisibleEntries(): void {
    let index = 0
    for (const entry of entries) {
      entry.cellRoot.visible = entry.visible
      if (!entry.visible) continue
      const col = index % GRID_COLUMNS
      const row = Math.floor(index / GRID_COLUMNS)
      entry.cellRoot.position.set(col * SPACING, 0, row * SPACING)
      index += 1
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

  const gridSpanX = GRID_COLUMNS * SPACING
  const gridSpanZ = GRID_ROWS * SPACING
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
  // view enough to inspect a cell sitting right at the grid's edge. Vertical
  // pan (right-drag has a screen-space-up component, not just X/Z) gets a
  // narrower clamp since there's nothing above the models worth panning to.
  const panMinX = -SPACING
  const panMaxX = gridSpanX + SPACING
  const panMinZ = -SPACING
  const panMaxZ = gridSpanZ + SPACING
  const panMinY = -1
  const panMaxY = 8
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
    title.textContent = entry.definition?.name ?? entry.modelKey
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
    const hit = raycaster.intersectObjects(groundGroup.children, true)[0]?.object ?? null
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
  panel.appendChild(el('h1')).textContent = '模型画廊 · 装饰审核'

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

  const groupsWrap = el('div', 'model-gallery-field')
  groupsWrap.appendChild(el('label', 'model-gallery-field-label')).textContent = '主题分组'
  const groupsList = el('div', 'model-gallery-groups')
  const groupChecks: HTMLInputElement[] = []
  for (const group of GROUPS) {
    const label = el('label')
    const checkbox = el('input')
    checkbox.type = 'checkbox'
    checkbox.checked = true
    checkbox.dataset.group = group.id
    label.append(checkbox, ` ${group.label}`)
    groupsList.appendChild(label)
    groupChecks.push(checkbox)
  }
  groupsWrap.appendChild(groupsList)
  panel.appendChild(groupsWrap)

  // Placeholder rows for the facility-side categories — reserves their spot
  // in the filter panel ahead of L2 (facility model registry-isation, see
  // docs/planning/建模与场景审核工作台-实施计划.md §6/§9.2) rather than
  // waiting until that lands to decide where they go. Disabled: there is no
  // data behind them yet, only decorations are in `GROUPS` today.
  const placeholderWrap = el('div', 'model-gallery-field')
  placeholderWrap.appendChild(el('label', 'model-gallery-field-label')).textContent =
    '分类（设施，L2 启动后可用）'
  const placeholderList = el('div', 'model-gallery-groups is-placeholder')
  for (const category of FACILITY_CATEGORY_PLACEHOLDERS) {
    const label = el('label')
    const checkbox = el('input')
    checkbox.type = 'checkbox'
    checkbox.disabled = true
    label.append(checkbox, ` ${category.icon} ${category.label}`)
    placeholderList.appendChild(label)
  }
  placeholderWrap.appendChild(placeholderList)
  const placeholderNote = el('p', 'model-gallery-groups-note')
  placeholderNote.textContent =
    '设施走独立渲染路径，尚未抽成可枚举的模型注册表，暂不可用，见实施计划 §6'
  placeholderWrap.appendChild(placeholderNote)
  panel.appendChild(placeholderWrap)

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
    statusEl.textContent = `共 ${entries.length} 个模型 · 显示 ${visibleCount} 个${errorCount > 0 ? ` · ${errorCount} 个报错` : ''}`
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
  searchInput.addEventListener('input', applyFilter)
  groupChecks.forEach((input) => input.addEventListener('change', applyFilter))

  applyFilter()

  // -------------------------------------------------------------------------
  // Animation loop
  // -------------------------------------------------------------------------

  let elapsed = 0
  const clock = new THREE.Clock()
  let rafId = 0
  let disposed = false

  function tick(): void {
    if (disposed) return
    const delta = clock.getDelta()
    const daylight = applyDaylight(Number(hourInput.value))

    if (animateInput.checked) {
      elapsed += delta * Number(timeScaleInput.value || '1')
      for (const entry of entries) {
        if (!entry.visible || !entry.instance?.update) continue
        entry.instance.update(elapsed, daylight)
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
      for (const entry of entries) entry.instance?.dispose()
      owned.geometries.forEach((geometry) => geometry.dispose())
      owned.materials.forEach((material) => material.dispose())
      delete (window as unknown as { __modelGallery?: unknown }).__modelGallery
      mount.remove()
    },
  }
}
