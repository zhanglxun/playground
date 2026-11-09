import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { computeSunDirection } from '../domain/weather/dayCycle'
import { EnvironmentRenderer, resolveFogView } from '../rendering/environment/EnvironmentRenderer'
import { HorizonBackdrop } from '../rendering/environment/HorizonBackdrop'
import { PlacedFacilityRenderer } from '../rendering/facilities/PlacedFacilityRenderer'
import { createFacilityInstance } from '../domain/facilities/Facility'
import { MapGrid } from '../domain/world/MapGrid'
import { themeRegistry } from '../themes'
import { listThemesForTools } from '../themes/drafts'
import { formatLandmarkModule } from './landmarkModuleFormat'
import { frameOrthographicView } from './orthographicFraming'
import { createSceneDefenseMode } from './sceneDefenseMode'
import { createSceneTerrainMode } from './sceneTerrainMode'
import { TERRACE_STEP_HEIGHT } from '../themes/shared/terraceTerrain'
import type { EditorGuide, LandmarkPlacement, ThemePack } from '../themes/types'
import '../styles/sceneLayoutEditor.css'

/**
 * 场景布局编辑器（管理员）——见
 * docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二。
 *
 * 它编辑的是 `WorldDefinition.landmarks`：E1 阶段一把 5 个主题 15 个地标的摆放
 * 收敛成的那份单一真相。改动只存在内存里，**不落盘**——最后导出一段 TS 字面量，
 * 由人贴回 `xxxTheme.ts` 再走 code review 和 `sceneLandmarkAlignment.test.ts`。
 * 这条"导出而不是写文件"的取舍见该文档 §6 S9 与 §9。
 *
 * 三条与模型画廊共享的经验：
 * - **相机键位抄 `ParkCameraController`**（左键拖动=平移），画廊那边曾因为用了
 *   `OrbitControls` 默认值而与游戏内手感相反，见画廊计划 §10.1。
 * - **光照装置抄 `themeScenePreview.ts`**，好让这里做的位置判断在真实光照下成立。
 * - 本文件**不长在 `modelGallery.ts` 里**（画廊计划 §3.2 的护栏：审核工具不是编辑器）。
 */
export interface SceneLayoutEditorHandle {
  dispose(): void
}

/** 地标不吸附网格：15 个里有 2 个（悉尼大桥、灯塔）根本在网格之外，
 * 玻璃金字塔的 x=-42.7 也不在格线上。网格在这里只作空间参照，不作约束。 */
const GRID_LINE_COLOR = 0x4f7d95
const SELECTION_COLOR = 0xffb347

interface EditorLandmark {
  readonly id: string
  readonly name: string
  /** 主题数据里的原值，用于「重置」与「只导出改过的项」。 */
  readonly original: LandmarkPlacement
  draft: { x: number; y: number; z: number; rotationY: number; scale: number }
  object?: THREE.Object3D
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  return node
}

function toDraft(placement: LandmarkPlacement) {
  return {
    x: placement.position[0],
    y: placement.position[1],
    z: placement.position[2],
    rotationY: placement.rotationY ?? 0,
    scale: placement.scale ?? 1,
  }
}

function isDirty(entry: EditorLandmark): boolean {
  const o = toDraft(entry.original)
  const d = entry.draft
  return (
    o.x !== d.x || o.y !== d.y || o.z !== d.z || o.rotationY !== d.rotationY || o.scale !== d.scale
  )
}

/**
 * 待保存的整份地标模块内容。走的是和仓库里 5 个现存文件同一个格式化器，
 * 由 `landmarkModuleFormat.test.ts` 逐字节锁死——保存后的 diff 里只会出现
 * 真正动过的那几个数字，不会整文件重排。
 */
function moduleSource(themeId: string, entries: readonly EditorLandmark[]): string {
  return formatLandmarkModule(
    themeId,
    entries.map((entry) => ({
      id: entry.id,
      position: [entry.draft.x, entry.draft.y, entry.draft.z] as const,
      rotationY: entry.draft.rotationY,
      scale: entry.draft.scale,
    })),
  )
}

export function mountSceneLayoutEditor(container: HTMLElement): SceneLayoutEditorHandle {
  container.classList.add('scene-editor-mount')

  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const hemisphere = new THREE.HemisphereLight()
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  sun.shadow.normalBias = 0.03
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = -90
  sun.shadow.camera.right = 90
  sun.shadow.camera.top = 90
  sun.shadow.camera.bottom = -90
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 220
  scene.add(hemisphere, sun)

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 900)
  const controls = new OrbitControls(camera, renderer.domElement)
  // 与游戏内 `ParkCameraController` 完全一致：左键拖动=平移，按住 Shift/⌘ 才是旋转
  // （后者是 OrbitControls 内置的修饰键互换，不是这里写的判断）。
  controls.mouseButtons.LEFT = THREE.MOUSE.PAN
  controls.mouseButtons.MIDDLE = THREE.MOUSE.ROTATE
  controls.mouseButtons.RIGHT = THREE.MOUSE.PAN
  controls.touches.ONE = THREE.TOUCH.PAN
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
  controls.enableDamping = true
  // 地形是单面高度场，从下方看是透空的：转到岛底下会直接看穿地面。
  // OrbitControls 默认极角是 0～π，必须自己收住。上限留 2° 余量，别贴着水平面。
  controls.maxPolarAngle = THREE.MathUtils.degToRad(88)

  let theme: ThemePack = listThemesForTools(themeRegistry.list())[0]!
  let hour = 13
  let environment: EnvironmentRenderer | undefined
  let backdrop: HorizonBackdrop | undefined
  let world: { root: THREE.Group; update(seconds: number): void; dispose(): void } | undefined
  /**
   * 主题的预置设施（金峰镜湖的小火车与索道、黑沙岸的熔岩观景塔）。它们是设施、不在
   * `createWorld()` 的世界里，不画的话编辑器里只剩空轨道和空钢缆。按原位放进来、保持运行。
   */
  let presetFacilities: PlacedFacilityRenderer | undefined
  function disposePresetFacilities(): void {
    presetFacilities?.dispose()
    presetFacilities = undefined
  }
  function buildPresetFacilities(): void {
    const presets = theme.initialState.facilities
    if (presets.length === 0) return
    const { environment: env } = theme.world
    presetFacilities = new PlacedFacilityRenderer(
      scene,
      new MapGrid(theme.world.mapGrid),
      theme.facilities.definitions,
      env.groundSurfaceY,
      {},
      env.waterLevel,
      false,
      theme.world.waterMarkers,
      theme.world.terrainHeightAt,
    )
    presetFacilities.sync(
      presets.flatMap((preset) => {
        const definition = theme.facilities.definitions[preset.definitionId]
        if (!definition) return []
        const instance = createFacilityInstance(
          preset.id,
          definition,
          preset.gridPosition,
          preset.rotation,
        )
        return [{ ...instance, status: 'running' as const, entranceNodeId: 'editor' }]
      }),
    )
  }
  let gridHelper: THREE.LineSegments | undefined
  let guideGroup: THREE.Group | undefined
  let guides: readonly EditorGuide[] | undefined
  let entries: EditorLandmark[] = []
  let selectedId: string | null = null
  let elapsed = 0

  const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), SELECTION_COLOR)
  selectionBox.visible = false
  scene.add(selectionBox)

  // ---------------------------------------------------------------- 场景装配

  /** Use the game renderer so sky, twilight and theme light overrides cannot drift. */
  function applyLighting(): void {
    const dayFraction = (((hour / 24) % 1) + 1) % 1
    const daylight = Math.min(1, Math.max(0, Math.sin(((hour - 5) / 14) * Math.PI)))
    environment?.update(
      {
        baseWeather: 'sunny',
        previousWeather: 'sunny',
        transitionProgress: 1,
        daylight,
        dayFraction,
        clockDayFraction: dayFraction,
        pinnedTimeOfDay: null,
        windLevel: 'calm',
        season: 'spring',
        rainbowActive: false,
        rainbowRemainingSeconds: 0,
      },
      resolveFogView(camera, controls.target),
    )
    const direction = computeSunDirection(daylight, dayFraction)
    sun.position.set(direction.x * 69.5, direction.y * 69.5, direction.z * 69.5)
    backdrop?.update(controls.target)
  }

  /** 可建网格的参照线——地标不吸附它，只是给拖动一个空间尺度感。 */
  function buildGrid(): THREE.LineSegments {
    const { mapGrid } = theme.world
    const x0 = mapGrid.originWorldX
    const z0 = mapGrid.originWorldZ
    const x1 = x0 + mapGrid.width * mapGrid.cellSize
    const z1 = z0 + mapGrid.height * mapGrid.cellSize
    // 大地图（新西兰 72×300）逐格画会有上万条线；按需抽稀到 ~60 条一轴。
    const stepX = Math.max(1, Math.ceil(mapGrid.width / 60)) * mapGrid.cellSize
    const stepZ = Math.max(1, Math.ceil(mapGrid.height / 60)) * mapGrid.cellSize
    const points: number[] = []
    for (let x = x0; x <= x1 + 1e-6; x += stepX) points.push(x, 0, z0, x, 0, z1)
    for (let z = z0; z <= z1 + 1e-6; z += stepZ) points.push(x0, 0, z, x1, 0, z)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    const lines = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ color: GRID_LINE_COLOR, transparent: true, opacity: 0.28 }),
    )
    lines.position.y = theme.world.environment.groundSurfaceY + 0.05
    lines.renderOrder = 2
    return lines
  }

  function disposeGuides(): void {
    if (!guideGroup) return
    scene.remove(guideGroup)
    guideGroup.traverse((object) => {
      const line = object as THREE.Line
      if (!line.isLine) return
      line.geometry.dispose()
      ;(line.material as THREE.Material).dispose()
    })
    guideGroup = undefined
  }

  /** 参考线（航行边界、航线）：主题给了才画；勾选框控制显示。 */
  function rebuildGuides(): void {
    disposeGuides()
    guideLegend.replaceChildren()
    guides = theme.editorGuides?.()
    guideRow.hidden = !guides
    guideLegend.hidden = !guides
    if (!guides) return
    guideGroup = new THREE.Group()
    guideGroup.name = 'Editor guides'
    for (const guide of guides) {
      const points = guide.points.map(([x, z]) => new THREE.Vector3(x, 0.4, z))
      const geometry = new THREE.BufferGeometry().setFromPoints(points)
      const material = new THREE.LineBasicMaterial({ color: guide.color, depthTest: false, transparent: true })
      const line = guide.closed ? new THREE.LineLoop(geometry, material) : new THREE.Line(geometry, material)
      line.renderOrder = 20
      guideGroup.add(line)
      const item = guideLegend.appendChild(el('div', 'scene-editor-legend-item'))
      const swatch = item.appendChild(el('i'))
      swatch.style.background = `#${guide.color.toString(16).padStart(6, '0')}`
      item.appendChild(document.createTextNode(` ${guide.label}`))
    }
    guideGroup.visible = guideInput.checked
    scene.add(guideGroup)
  }

  function disposeGrid(): void {
    if (!gridHelper) return
    scene.remove(gridHelper)
    gridHelper.geometry.dispose()
    ;(gridHelper.material as THREE.Material).dispose()
    gridHelper = undefined
  }

  function loadTheme(next: ThemePack): void {
    if (world) {
      scene.remove(world.root)
      world.dispose()
      world = undefined
    }
    disposePresetFacilities()
    disposeGrid()
    environment?.dispose()
    backdrop?.dispose()
    theme = next
    sun.shadow.radius = theme.world.environment.shadowRadius ?? 1
    environment = new EnvironmentRenderer(scene, renderer, hemisphere, sun, theme.weatherPalette)
    backdrop = new HorizonBackdrop(scene, theme.world.environment)
    selectedId = null
    selectionBox.visible = false

    entries = theme.world.landmarks.map((placement) => ({
      id: placement.id,
      name: theme.scene.landmarks.find(({ id }) => id === placement.id)?.name ?? placement.id,
      original: placement,
      draft: toDraft(placement),
    }))

    world = theme.createWorld(theme.world)
    // 把所有钓场、发射台都摆出来（游戏里要解锁才出现），好在这里看位置、挪位置。
    world.root.userData.sceneEditorShowAll = true
    scene.add(world.root)
    buildPresetFacilities()
    world.root.updateMatrixWorld(true)
    for (const entry of entries) {
      world.root.traverse((object) => {
        if (object.userData.sceneElementId === entry.id && !entry.object) entry.object = object
      })
    }

    gridHelper = buildGrid()
    scene.add(gridHelper)
    gridHelper.visible = gridInput.checked
    rebuildGuides()

    const { camera: config } = theme.world
    camera.position.set(...config.initialPosition)
    controls.target.set(...config.initialTarget)
    camera.zoom = 1
    resize()
    frameLandmarks()
    applyLighting()
    renderList()
    renderDetail()
    terrain.setTheme(theme)
    defense.setTheme(theme)
    defenseMode.disabled = !defense.supports(theme)
    if (mode === 'defense' && !defense.supports(theme)) setMode('landmark')
  }

  /**
   * 两块浮层面板各自占的像素宽度（外边距 + 宽度 + 同样的外边距当余白）。**必须和
   * `sceneLayoutEditor.css` 里的 `.scene-editor-panel` / `.scene-editor-detail`
   * 保持一致**——取景靠它把内容从面板底下让开，一旦对不上，症状只是地标又悄悄躲到
   * 面板后面。
   */
  const LEFT_PANEL_PX = 12 + 272 + 12
  const RIGHT_PANEL_PX = 12 + 296 + 12

  /**
   * 开局取景：把**这个主题的全部地标**装进画面。
   *
   * 原来直接用主题的 `world.camera`，也就是游戏内那台镜头。问题是那台镜头是按
   * "跟着玩家的园区"调的，和"看清你要摆的这批地标"没有关系，于是按主题视高的大小
   * 随机地过近或过远：悉尼（视高 76）开局把歌剧院、海港大桥、灯塔三个都切在画外；
   * 新西兰（视高 96，而世界跨度 144×600）四个地标一个都不在画面里——`focusOn` 的
   * 注释早就写明了这件事，只是当时用"逐个对准"绕过去了。编辑器打开就该看见它要编辑
   * 的东西。
   *
   * `maxZoom: 1` 是"绝不比游戏内的默认取景更近"：地标摆得对不对，必须在玩家真会
   * 看到的画幅下判断，凑到眼前看反而会做出在游戏里不成立的决定。
   */
  function frameLandmarks(): void {
    const box = new THREE.Box3()
    const boxes = entries
      .filter((entry): entry is EditorLandmark & { object: THREE.Object3D } => !!entry.object)
      .map((entry) => box.setFromObject(entry.object).clone())
    // 一个地标都没解析出来（主题还没登记地标，或 id 对不上）时什么都不做，保留
    // 主题自己的镜头——那至少是个能用的取景，而不是把镜头甩到原点。
    frameOrthographicView({
      camera,
      controls,
      boxes,
      canvasWidth: container.clientWidth || window.innerWidth,
      insetLeftPx: LEFT_PANEL_PX,
      insetRightPx: RIGHT_PANEL_PX,
      maxZoom: 1,
    })
  }

  /**
   * 把镜头平移到地标上，保持当前的视角与缩放。
   *
   * 没有这个功能编辑器在大地图上是不可用的：新西兰的世界跨度 144×600 世界单位，
   * 而默认视高只有 96——奥克兰天空塔在 z=-294，靠滚轮找它不现实。
   */
  function focusOn(entry: EditorLandmark): void {
    const offset = camera.position.clone().sub(controls.target)
    controls.target.set(entry.draft.x, entry.draft.y, entry.draft.z)
    camera.position.copy(controls.target).add(offset)
    controls.update()
  }

  function applyDraft(entry: EditorLandmark): void {
    if (!entry.object) return
    entry.object.position.set(entry.draft.x, entry.draft.y, entry.draft.z)
    entry.object.rotation.y = entry.draft.rotationY
    entry.object.scale.setScalar(entry.draft.scale)
    entry.object.updateMatrixWorld(true)
    if (entry.id === selectedId) selectionBox.setFromObject(entry.object)
  }

  // ------------------------------------------------------------------ 面板

  const panel = container.appendChild(el('div', 'scene-editor-panel'))
  panel.appendChild(el('h1')).textContent = '场景布局编辑器'

  const themeField = panel.appendChild(el('div', 'scene-editor-field'))
  themeField.appendChild(el('label', 'scene-editor-label')).textContent = '场景'
  const themeSelect = themeField.appendChild(el('select'))
  for (const pack of listThemesForTools(themeRegistry.list())) {
    const option = themeSelect.appendChild(el('option'))
    option.value = pack.id
    option.textContent = `${pack.branding.cityName}（${pack.id}）`
  }

  const modeField = panel.appendChild(el('div', 'scene-editor-field'))
  modeField.appendChild(el('label', 'scene-editor-label')).textContent = '编辑对象'
  const modeList = modeField.appendChild(el('div', 'scene-editor-modes'))
  const landmarkMode = modeList.appendChild(el('button', 'scene-editor-mode is-active'))
  landmarkMode.type = 'button'
  landmarkMode.textContent = '🗿 地标（自由坐标）'
  const terrainMode = modeList.appendChild(el('button', 'scene-editor-mode'))
  terrainMode.type = 'button'
  terrainMode.textContent = '⛰ 地形（台地）'
  const defenseMode = modeList.appendChild(el('button', 'scene-editor-mode'))
  defenseMode.type = 'button'
  defenseMode.disabled = true
  defenseMode.textContent = '⚓ 海防布局（仅崖岛要塞）'
  const layoutMode = modeList.appendChild(el('button', 'scene-editor-mode'))
  layoutMode.type = 'button'
  layoutMode.disabled = true
  layoutMode.textContent = '▦ 预置布局（网格，阶段二 B）'
  const modeNote = modeField.appendChild(el('p', 'scene-editor-note'))
  modeNote.textContent =
    '地标是自由世界坐标、不吸附网格（15 个里有 2 个在网格之外）。道路/设施/装饰才是格子对齐的，走另一个模式。'

  const hourField = panel.appendChild(el('div', 'scene-editor-field'))
  const hourLabel = hourField.appendChild(el('label', 'scene-editor-label'))
  const hourInput = hourField.appendChild(el('input'))
  hourInput.type = 'range'
  hourInput.min = '0'
  hourInput.max = '24'
  hourInput.step = '0.5'
  hourInput.value = String(hour)
  const syncHourLabel = () => {
    hourLabel.textContent = `时间：${hour.toFixed(1)} 时`
  }
  syncHourLabel()

  const gridRow = panel.appendChild(el('label', 'scene-editor-check'))
  const gridInput = gridRow.appendChild(el('input'))
  gridInput.type = 'checkbox'
  gridInput.checked = true
  gridRow.appendChild(document.createTextNode(' 显示可建网格参照'))

  // 参考线：航行边界（柔性 / 硬）、货轮航线、巡游航线、渡轮航线——摆位置时对着看。
  const guideRow = panel.appendChild(el('label', 'scene-editor-check'))
  const guideInput = guideRow.appendChild(el('input'))
  guideInput.type = 'checkbox'
  guideInput.checked = true
  guideRow.appendChild(document.createTextNode(' 显示航行边界与航线（参考线）'))
  const guideLegend = panel.appendChild(el('div', 'scene-editor-legend'))

  // 对应游戏 HUD 的「回到公园中心」和画廊的同名按钮：一键回到打开编辑器时的取景。
  const resetView = panel.appendChild(el('button', 'scene-editor-reset-view'))
  resetView.type = 'button'
  resetView.textContent = '⤢ 回到画面中心'
  resetView.addEventListener('click', () => resetViewForMode())

  // 地标专属的一整块。地形模式下整块收起来，而不是逐个元素去 hidden。
  const landmarkSection = panel.appendChild(el('div', 'scene-editor-section'))
  landmarkSection.appendChild(el('hr'))
  landmarkSection.appendChild(el('p', 'scene-editor-label')).textContent = '地标'
  const list = landmarkSection.appendChild(el('div', 'scene-editor-list'))

  const hint = landmarkSection.appendChild(el('p', 'scene-editor-note'))
  hint.textContent =
    '左键拖动=平移镜头 · Shift/⌘+左键=旋转 · 滚轮缩放。选中地标后在右侧面板拖动「水平位置」，或直接在场景里拖动它。开局取景装下该主题的全部地标；跨度大的主题（新西兰 144×600）请用地标条目里的「镜头对准它」凑近看。'

  // ------------------------------------------------------------- 详情/导出

  const detail = container.appendChild(el('div', 'scene-editor-detail'))
  const landmarkDetail = detail.appendChild(el('div', 'scene-editor-section'))

  /**
   * 地形模式。它自带面板与详情两块 DOM，挂进现有两栏；切模式时**把主题自己的世界
   * 藏起来**——要判断的是地貌而不是和既有布景抢画面，而且新场景在写出
   * `createWorld()` 之前根本没有世界可显示。建造网格两个模式下都留着：区域坐标是格
   * 坐标，看得见格线才好落点。
   */
  const terrain = createSceneTerrainMode({
    scene,
    camera,
    domElement: renderer.domElement,
    setWorldVisible: (visible) => {
      if (world) world.root.visible = visible
    },
  })
  panel.appendChild(terrain.panelSection)
  detail.appendChild(terrain.detailSection)

  const defense = createSceneDefenseMode({
    scene,
    camera,
    controls,
    domElement: renderer.domElement,
    canSave: () => canSave,
    pickGround: (ray) => {
      if (!world) return null
      const hit = ray.intersectObject(world.root, true).find((h) => h.object.visible)
      return hit ? hit.point : null
    },
  })
  panel.appendChild(defense.panelSection)
  detail.appendChild(defense.detailSection)

  type EditorMode = 'landmark' | 'terrain' | 'defense'
  let mode: EditorMode = 'landmark'

  function setMode(next: EditorMode): void {
    mode = next
    landmarkMode.classList.toggle('is-active', next === 'landmark')
    defenseMode.classList.toggle('is-active', next === 'defense')
    terrainMode.classList.toggle('is-active', next === 'terrain')
    landmarkSection.hidden = next !== 'landmark'
    landmarkDetail.hidden = next !== 'landmark'
    selectionBox.visible = next === 'landmark' && selectionBox.visible
    terrain.setActive(next === 'terrain')
    defense.setActive(next === 'defense')
    // 海防布局模式要看见世界（崖岛地貌）才能判断位置，所以不收起世界。
    resetViewForMode()
  }

  landmarkMode.addEventListener('click', () => setMode('landmark'))
  terrainMode.addEventListener('click', () => setMode('terrain'))
  defenseMode.addEventListener('click', () => setMode('defense'))

  /** 地形模式下"回到画面中心"要装下整张地图，而不是几个地标。 */
  function resetViewForMode(): void {
    if (mode === 'landmark') {
      frameLandmarks()
      return
    }
    if (mode === 'defense') {
      frameOrthographicView({
        camera,
        controls,
        boxes: defense.frameBoxes(),
        canvasWidth: container.clientWidth || window.innerWidth,
        insetLeftPx: LEFT_PANEL_PX,
        insetRightPx: RIGHT_PANEL_PX,
        maxZoom: 1,
      })
      return
    }
    const { width, height, cellSize, originWorldX, originWorldZ } = theme.world.mapGrid
    frameOrthographicView({
      camera,
      controls,
      boxes: [
        new THREE.Box3(
          new THREE.Vector3(originWorldX, 0, originWorldZ),
          new THREE.Vector3(
            originWorldX + width * cellSize,
            TERRACE_STEP_HEIGHT * 3,
            originWorldZ + height * cellSize,
          ),
        ),
      ],
      canvasWidth: container.clientWidth || window.innerWidth,
      insetLeftPx: LEFT_PANEL_PX,
      insetRightPx: RIGHT_PANEL_PX,
      maxZoom: 1,
    })
  }

  function renderList(): void {
    list.replaceChildren()
    for (const entry of entries) {
      const row = list.appendChild(el('button', 'scene-editor-item'))
      row.type = 'button'
      if (entry.id === selectedId) row.classList.add('is-selected')
      if (isDirty(entry)) row.classList.add('is-dirty')
      row.appendChild(el('strong')).textContent = entry.name
      row.appendChild(el('small')).textContent = entry.id
      row.addEventListener('click', () => {
        selectedId = entry.id
        if (entry.object) {
          selectionBox.setFromObject(entry.object)
          selectionBox.visible = true
        }
        focusOn(entry)
        renderList()
        renderDetail()
      })
    }
  }

  function renderDetail(): void {
    landmarkDetail.replaceChildren()

    const heading = landmarkDetail.appendChild(el('div', 'scene-editor-detail-heading'))
    heading.appendChild(el('h2')).textContent = selectedId
      ? (entries.find((entry) => entry.id === selectedId)?.name ?? '')
      : '未选中地标'
    const entry = entries.find((item) => item.id === selectedId)

    if (entry) {
      heading.appendChild(el('small')).textContent = entry.id

      const axis = (
        label: string,
        key: 'x' | 'y' | 'z',
        min: number,
        max: number,
        step: number,
      ) => {
        const field = landmarkDetail.appendChild(el('div', 'scene-editor-field'))
        const caption = field.appendChild(el('label', 'scene-editor-label'))
        const row = field.appendChild(el('div', 'scene-editor-row'))
        const slider = row.appendChild(el('input'))
        slider.type = 'range'
        slider.min = String(min)
        slider.max = String(max)
        slider.step = String(step)
        const box = row.appendChild(el('input'))
        box.type = 'number'
        box.step = String(step)
        const sync = () => {
          caption.textContent = label
          slider.value = String(entry.draft[key])
          box.value = String(entry.draft[key])
        }
        const commit = (raw: number) => {
          if (!Number.isFinite(raw)) return
          entry.draft[key] = Math.round(raw * 1000) / 1000
          applyDraft(entry)
          sync()
          renderList()
          renderExport()
        }
        slider.addEventListener('input', () => commit(Number(slider.value)))
        box.addEventListener('change', () => commit(Number(box.value)))
        sync()
      }

      const { mapGrid } = theme.world
      const spanX = mapGrid.width * mapGrid.cellSize
      const spanZ = mapGrid.height * mapGrid.cellSize
      // 允许拖出网格 40%：悉尼大桥/灯塔本来就在网格外，滑杆不能把它们夹回来。
      axis(
        'X（东西）',
        'x',
        mapGrid.originWorldX - spanX * 0.4,
        mapGrid.originWorldX + spanX * 1.4,
        0.1,
      )
      axis('Y（高度）', 'y', -5, 20, 0.01)
      axis(
        'Z（南北）',
        'z',
        mapGrid.originWorldZ - spanZ * 0.4,
        mapGrid.originWorldZ + spanZ * 1.4,
        0.1,
      )

      const rotField = landmarkDetail.appendChild(el('div', 'scene-editor-field'))
      const rotLabel = rotField.appendChild(el('label', 'scene-editor-label'))
      const rot = rotField.appendChild(el('input'))
      rot.type = 'range'
      rot.min = String(-Math.PI)
      rot.max = String(Math.PI)
      rot.step = '0.01'
      rot.value = String(entry.draft.rotationY)
      const syncRot = () => {
        rotLabel.textContent = `朝向：${((entry.draft.rotationY * 180) / Math.PI).toFixed(1)}°`
      }
      syncRot()
      rot.addEventListener('input', () => {
        entry.draft.rotationY = Math.round(Number(rot.value) * 1000) / 1000
        applyDraft(entry)
        syncRot()
        renderList()
        renderExport()
      })

      const scaleField = landmarkDetail.appendChild(el('div', 'scene-editor-field'))
      const scaleLabel = scaleField.appendChild(el('label', 'scene-editor-label'))
      const scaleInput = scaleField.appendChild(el('input'))
      scaleInput.type = 'range'
      scaleInput.min = '0.2'
      scaleInput.max = '3'
      scaleInput.step = '0.01'
      scaleInput.value = String(entry.draft.scale)
      const syncScale = () => {
        scaleLabel.textContent = `缩放：${entry.draft.scale.toFixed(2)}×`
      }
      syncScale()
      scaleInput.addEventListener('input', () => {
        entry.draft.scale = Math.round(Number(scaleInput.value) * 1000) / 1000
        applyDraft(entry)
        syncScale()
        renderList()
        renderExport()
      })

      const recenter = landmarkDetail.appendChild(el('button', 'scene-editor-reset'))
      recenter.type = 'button'
      recenter.textContent = '⌖ 镜头对准它'
      recenter.addEventListener('click', () => focusOn(entry))

      const reset = landmarkDetail.appendChild(el('button', 'scene-editor-reset'))
      reset.type = 'button'
      reset.textContent = '↺ 还原这个地标'
      reset.addEventListener('click', () => {
        entry.draft = toDraft(entry.original)
        applyDraft(entry)
        renderList()
        renderDetail()
      })
    } else {
      landmarkDetail.appendChild(el('p', 'scene-editor-note')).textContent =
        '在左侧点一个地标开始编辑，或直接在场景里点它。'
    }

    landmarkDetail.appendChild(el('hr'))
    exportHeading = landmarkDetail.appendChild(el('p', 'scene-editor-label'))
    const note = landmarkDetail.appendChild(el('p', 'scene-editor-note'))
    note.textContent = canSave
      ? '「保存」直接写回该主题的地标模块（整文件覆盖，只有开发服务器下可用）。改动落在 git 工作区里，照常走 diff 复核与测试闸门。'
      : '当前不是开发服务器，无法写文件。复制这段内容覆盖该主题的 …Landmarks.ts，再跑 sceneLandmarkAlignment.test.ts。'
    exportBox = landmarkDetail.appendChild(el('textarea', 'scene-editor-export'))
    exportBox.readOnly = true
    exportBox.rows = 8
    if (canSave) {
      const save = landmarkDetail.appendChild(el('button', 'scene-editor-copy'))
      save.type = 'button'
      save.textContent = '💾 保存到主题文件'
      save.addEventListener('click', () => {
        save.disabled = true
        save.textContent = '保存中…'
        void fetch('/__scene-editor/landmarks', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ themeId: theme.id, source: exportBox.value }),
        })
          .then(async (response) => {
            const body: unknown = await response.json().catch(() => null)
            if (!response.ok) {
              const message =
                typeof body === 'object' && body !== null && 'error' in body
                  ? String((body as { error: unknown }).error)
                  : `HTTP ${response.status}`
              throw new Error(message)
            }
            // 写盘后 Vite 会热更新这个模块并整页重载，重载后读到的就是新数据——
            // 也就顺带验证了这一趟确实落盘了。
            save.textContent = '已保存 ✓ 页面即将刷新'
          })
          .catch((caught: unknown) => {
            save.disabled = false
            save.textContent =
              '保存失败：' + (caught instanceof Error ? caught.message : '未知错误')
          })
      })
    }

    const copy = landmarkDetail.appendChild(el('button', 'scene-editor-copy'))
    copy.type = 'button'
    copy.textContent = canSave ? '复制 TS 片段（备用）' : '复制 TS 片段'
    copy.addEventListener('click', () => {
      exportBox.select()
      void navigator.clipboard?.writeText(exportBox.value).catch(() => {
        /* 剪贴板不可用时 textarea 已选中，用户可以自己 Cmd+C */
      })
      copy.textContent = '已复制 ✓'
      window.setTimeout(() => (copy.textContent = '复制 TS 片段'), 1200)
    })
    renderExport()
  }

  let exportBox = el('textarea')
  let exportHeading = el('p')
  /** 保存端点只在 `npm run dev` 下存在（vite 插件 `apply: 'serve'`）。
   * 生产构建里探测失败，界面只留「复制片段」。 */
  let canSave = false
  /** 每次改动都要重跑：脏项计数和导出内容都是从 `entries` 现算的，
   * 不能只在 `renderDetail()` 里算一次——滑杆拖动不会重建详情面板。 */
  function renderExport(): void {
    exportBox.value = moduleSource(theme.id, entries)
    const dirtyCount = entries.filter(isDirty).length
    exportHeading.textContent =
      dirtyCount === 0 ? '导出（与主题文件一致）' : `导出（${dirtyCount} 项已改动）`
  }

  // -------------------------------------------------------------- 场景交互

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const dragPlane = new THREE.Plane()
  const dragPoint = new THREE.Vector3()
  const dragOffset = new THREE.Vector3()
  let dragging: EditorLandmark | null = null

  function setPointer(event: PointerEvent): void {
    const rect = renderer.domElement.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  }

  /** 命中测试走整棵子树：地标根组本身通常没有几何体。 */
  function pickLandmark(): EditorLandmark | null {
    raycaster.setFromCamera(pointer, camera)
    const targets = entries.filter((entry) => entry.object).map((entry) => entry.object!)
    const hits = raycaster.intersectObjects(targets, true)
    if (hits.length === 0) return null
    for (let object: THREE.Object3D | null = hits[0]!.object; object; object = object.parent) {
      const match = entries.find((entry) => entry.object === object)
      if (match) return match
    }
    return null
  }

  function onPointerDown(event: PointerEvent): void {
    if (mode !== 'landmark') return
    if (event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey) return
    setPointer(event)
    const hit = pickLandmark()
    if (!hit || !hit.object) return
    selectedId = hit.id
    selectionBox.setFromObject(hit.object)
    selectionBox.visible = true
    renderList()
    renderDetail()

    // 在地标当前高度的水平面上拖动——沿地面拖比沿屏幕拖更符合"摆放"的直觉。
    dragPlane.setFromNormalAndCoplanarPoint(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(hit.draft.x, hit.draft.y, hit.draft.z),
    )
    raycaster.setFromCamera(pointer, camera)
    if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return
    dragOffset.set(hit.draft.x - dragPoint.x, 0, hit.draft.z - dragPoint.z)
    dragging = hit
    controls.enabled = false
    renderer.domElement.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function onPointerMove(event: PointerEvent): void {
    if (!dragging) return
    setPointer(event)
    raycaster.setFromCamera(pointer, camera)
    if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return
    dragging.draft.x = Math.round((dragPoint.x + dragOffset.x) * 1000) / 1000
    dragging.draft.z = Math.round((dragPoint.z + dragOffset.z) * 1000) / 1000
    applyDraft(dragging)
    renderExport()
  }

  function onPointerUp(event: PointerEvent): void {
    if (!dragging) return
    dragging = null
    controls.enabled = true
    if (renderer.domElement.hasPointerCapture(event.pointerId)) {
      renderer.domElement.releasePointerCapture(event.pointerId)
    }
    renderList()
    renderDetail()
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown)
  renderer.domElement.addEventListener('pointermove', onPointerMove)
  renderer.domElement.addEventListener('pointerup', onPointerUp)
  renderer.domElement.addEventListener('pointercancel', onPointerUp)

  themeSelect.addEventListener('change', () => {
    const next = listThemesForTools(themeRegistry.list()).find(
      (pack) => pack.id === themeSelect.value,
    )
    if (next) loadTheme(next)
  })
  hourInput.addEventListener('input', () => {
    hour = Number(hourInput.value)
    syncHourLabel()
    applyLighting()
  })
  guideInput.addEventListener('change', () => {
    if (guideGroup) guideGroup.visible = guideInput.checked
  })
  gridInput.addEventListener('change', () => {
    if (gridHelper) gridHelper.visible = gridInput.checked
  })

  // ---------------------------------------------------------------- 循环

  function resize(): void {
    const width = container.clientWidth || window.innerWidth
    const height = container.clientHeight || window.innerHeight
    renderer.setSize(width, height, false)
    const halfHeight = theme.world.camera.viewHeight / 2
    const aspect = width / height
    camera.left = -halfHeight * aspect
    camera.right = halfHeight * aspect
    camera.top = halfHeight
    camera.bottom = -halfHeight
    // 远裁剪面**跟着主题画幅走**，和 `themeScenePreview.ts` 同一套理由：写死的话，
    // 画幅大的主题会被从中间切断（翡翠孤峰首次接入时 `viewHeight` 355、机位到原点 450、地形铺到
    // ±860，原来的 900 框不住远海）。`max(900, viewHeight * 4)` 保证没有主题会变小。
    camera.far = Math.max(900, theme.world.camera.viewHeight * 4)
    camera.updateProjectionMatrix()
  }

  /**
   * 首次真实布局之前，容器常常还是 0×0，`resize()` 只能退回 `window.innerWidth`
   * 去解画幅——开局那一次取景于是是按一个假的宽高比算的。所以在编辑者自己动镜头
   * 之前，每次 resize 都重取一次景；一旦动过，resize 就不许再把他停镜头的地方丢掉。
   */
  let cameraAdjustedByUser = false
  controls.addEventListener('start', () => {
    cameraAdjustedByUser = true
  })

  const resizeObserver = new ResizeObserver(() => {
    resize()
    if (!cameraAdjustedByUser) frameLandmarks()
  })
  resizeObserver.observe(container)

  const clock = new THREE.Clock()
  let frame = 0
  function tick(): void {
    frame = requestAnimationFrame(tick)
    const delta = clock.getDelta()
    elapsed += delta
    world?.update(elapsed)
    presetFacilities?.update(delta)
    controls.update()
    applyLighting()
    if (selectionBox.visible) selectionBox.update()
    renderer.render(scene, camera)
  }

  loadTheme(theme)
  tick()

  void fetch('/__scene-editor/landmarks')
    .then((response) => (response.ok ? response.json() : null))
    .then((body: unknown) => {
      canSave = typeof body === 'object' && body !== null && 'available' in body
      if (canSave) renderDetail()
    })
    .catch(() => {
      /* 生产环境没有这个端点，保持只读导出即可 */
    })

  return {
    dispose() {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('pointercancel', onPointerUp)
      environment?.dispose()
      backdrop?.dispose()
      controls.dispose()
      disposeGrid()
      disposePresetFacilities()
      if (world) {
        scene.remove(world.root)
        world.dispose()
      }
      renderer.dispose()
      panel.remove()
      terrain.dispose()
      defense.dispose()
      detail.remove()
      renderer.domElement.remove()
      container.classList.remove('scene-editor-mount')
    },
  }
}
