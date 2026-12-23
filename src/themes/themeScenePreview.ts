import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import {
  DAY_CYCLE_LIGHTS,
  DAY_PHASES,
  MOONLIGHT_FRACTION,
  computePhaseWeights,
  computeSunDirection,
} from '../domain/weather/dayCycle'
import { AnimalPopulationSystem } from '../domain/extensions/AnimalPopulationSystem'
import { resolveSceneElementAnchors } from '../domain/extensions/resolveSceneElementAnchors'
import { MapGrid } from '../domain/world/MapGrid'
import { MapOccupancy } from '../domain/world/MapOccupancy'
import {
  createFacilityInstance,
  type FacilityInstance,
  type FacilityRotation,
} from '../domain/facilities/Facility'
import { PlacedFacilityRenderer } from '../rendering/facilities/PlacedFacilityRenderer'
import {
  AnimalPopulationRenderer,
  type AnimalHabitatRuntime,
} from '../rendering/animals/AnimalPopulationRenderer'
import { EnvironmentRenderer, resolveFogView } from '../rendering/environment/EnvironmentRenderer'
import { HorizonBackdrop } from '../rendering/environment/HorizonBackdrop'
import { themeRegistry } from './index'
import { getBoatFishing } from './shared/boatFishing'
import { getBoatNavigation } from './shared/boatNavigation'
import { listThemesForTools } from './drafts'
import {
  BEATS,
  WAKE_VIEW,
  getWhaleController,
  wakePullBack,
  type WhaleRoute,
} from './whaleIsle/whaleDirector'
import type { ThemePack } from './types'

/**
 * Standalone art-direction harness for whole-theme worlds.
 *
 * It reproduces `SceneManager` + `ParkCameraController` exactly (orthographic
 * camera framed by `viewHeight`, the same hemisphere/sun rig, the same linear
 * fog solved from the theme's weather palette) so colour and contrast
 * judgements made here transfer to the real game. Open
 * `/theme-scene-preview.html?theme=paris` and pass `&hour=` (0-24, drives the
 * whole day cycle), `&weather=`, `&zoom=`, `&target=x,z` to inspect other
 * states; `&daylight=` still forces the brightness term on its own.
 *
 * Art-direction overrides — `&fogNear=`/`&fogFar=`, `&sunColor=`/`&hemiSky=`/
 * `&hemiGround=`/`&skyColor=`/`&sunFloor=`, `&sunElev=`/`&sunAzim=` — let
 * candidate values be judged against a real scene before they are written into a
 * palette or the renderer.
 *
 * `&facilities=jet-ski,seaplane` 把设施放进场景并让它们一直运行，用来在真实地形上
 * 审模型与动作（水上设施的码头朝向、航道、飞行路线都取决于摆放位置，画廊里看不出来）。
 * 每个设施从 `&near=x,z`（缺省为镜头焦点）由近到远找第一个合法位置，走的是游戏同一套
 * 放置校验与 `PlacedFacilityRenderer`。
 */
const params = new URLSearchParams(window.location.search)
const themeId = params.get('theme') ?? 'paris'
// 草稿主题（在建、未注册）也要能预览，见 `drafts.ts`。
const theme = (listThemesForTools(themeRegistry.list()).find(({ id }) => id === themeId) ??
  themeRegistry.get(themeId)) as ThemePack
const weather = (params.get('weather') ?? 'sunny') as 'sunny' | 'cloudy' | 'rain' | 'fog'
const palette = theme.weatherPalette

/** Mirrors `WeatherSystem.computeDayFraction`/`computeDaylight`. */
const hour = Number(params.get('hour') ?? 12)
const dayFraction = (((hour / 24) % 1) + 1) % 1
const daylight = params.has('daylight')
  ? Number(params.get('daylight'))
  : Math.min(1, Math.max(0, Math.sin(((hour - 5) / 14) * Math.PI)))
const phase = computePhaseWeights(daylight, dayFraction)

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
// Without this the renderer defaults to `NoToneMapping`, which compiles the
// tone-mapping function out of every shader entirely — `toneMappingExposure`
// was being written every frame and silently ignored. Neutral (the Khronos
// PBR neutral curve) rolls off highlights without the saturation loss ACES
// brings, which matters when warm dusk light pushes lit faces toward clipping.
// `&tone=none` reverts to the pre-day-cycle behaviour, for isolating how much
// of a look change comes from tone mapping versus from the lighting itself.
renderer.toneMapping =
  params.get('tone') === 'none' ? THREE.NoToneMapping : THREE.NeutralToneMapping
renderer.toneMappingExposure = 0.72 + daylight * 0.28
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
document.body.appendChild(renderer.domElement)

/** Mirrors `EnvironmentRenderer.update`'s sky solve, twilight stop included. */
function resolveSky(): THREE.Color {
  if (params.has('skyColor')) {
    return new THREE.Color(Number.parseInt(params.get('skyColor') as string, 16))
  }
  const base = new THREE.Color(palette.sky[weather].night).lerp(
    new THREE.Color(palette.sky[weather].day),
    daylight,
  )
  const twilight = phase.dawn + phase.dusk
  if (twilight > 0) {
    const tint = new THREE.Color(palette.twilightSky.dusk).lerp(
      new THREE.Color(palette.twilightSky.dawn),
      phase.dawn / twilight,
    )
    base.lerp(tint, twilight * 0.72)
  }
  return base
}

const sky = resolveSky()

const scene = new THREE.Scene()
scene.background = sky
// near/far are solved once the camera below exists — see `resolveFogView`.
scene.fog = new THREE.Fog(sky.getHex(), 1, 2)

/** Mirrors `EnvironmentRenderer`'s weighted blend of the four phase colours. */
function blendPhase(channel: 'sun' | 'hemisphereSky' | 'hemisphereGround'): THREE.Color {
  const out = new THREE.Color(0, 0, 0)
  for (const key of DAY_PHASES) {
    const weight = phase[key]
    if (weight <= 0) continue
    const source = new THREE.Color(
      (palette.lighting?.phases?.[key] ?? DAY_CYCLE_LIGHTS[key])[channel],
    )
    out.r += source.r * weight
    out.g += source.g * weight
    out.b += source.b * weight
  }
  return out
}

/** `&sunColor=`/`&hemiSky=`/`&hemiGround=`/`&skyColor=` (hex, no `#`) override the
 * solved day-cycle colours, so candidate palettes can be judged against a real
 * scene before they are written into `DAY_CYCLE_LIGHTS`. `&sunFloor=` overrides
 * the moonlight floor. */
function colorParam(name: string, fallback: THREE.Color): THREE.Color {
  const raw = params.get(name)
  return raw === null ? fallback : new THREE.Color(Number.parseInt(raw, 16))
}

const hemisphere = new THREE.HemisphereLight(undefined, undefined, 1 + daylight * 1.3)
hemisphere.color.copy(colorParam('hemiSky', blendPhase('hemisphereSky')))
hemisphere.groundColor.copy(colorParam('hemiGround', blendPhase('hemisphereGround')))

const sunBasis = palette.sunIntensity[weather]
const sun = new THREE.DirectionalLight(
  undefined,
  Math.max(
    Number(params.get('sunFloor') ?? sunBasis * MOONLIGHT_FRACTION * phase.night),
    sunBasis * daylight,
  ),
)
sun.color.copy(colorParam('sunColor', blendPhase('sun')))

/** `&sunElev=`/`&sunAzim=` (degrees) override the solved sun direction. */
if (params.has('sunElev') || params.has('sunAzim')) {
  const elev = THREE.MathUtils.degToRad(Number(params.get('sunElev') ?? 52))
  const azim = THREE.MathUtils.degToRad(Number(params.get('sunAzim') ?? 145))
  sun.position.set(
    Math.cos(elev) * Math.sin(azim) * 69.5,
    Math.sin(elev) * 69.5,
    Math.cos(elev) * Math.cos(azim) * 69.5,
  )
} else {
  const direction = computeSunDirection(daylight, dayFraction)
  sun.position.set(direction.x * 69.5, direction.y * 69.5, direction.z * 69.5)
}
sun.shadow.normalBias = 0.03
sun.shadow.radius = theme.world.environment.shadowRadius ?? 1
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.camera.left = -90
sun.shadow.camera.right = 90
sun.shadow.camera.top = 90
sun.shadow.camera.bottom = -90
sun.shadow.camera.near = 1
sun.shadow.camera.far = 220
scene.add(hemisphere, sun, sun.target)
// Match SceneManager: centre the shadow volume on the live view target.
// A world-origin light left northern mountain scenes outside the shadow map.
const previewSunOffset = sun.position.clone()

// Theme atmosphere uses the same production renderer, including optional gradient sky.
const environment = new EnvironmentRenderer(scene, renderer, hemisphere, sun, palette)
const backdrop = new HorizonBackdrop(scene, theme.world.environment)

const world = theme.createWorld(theme.world)
scene.add(world.root)
/** `&whale=wake`：鲸屿——时间 0 就叫醒鲸，配合 `&time=秒&freeze=1` 停在演出的任意一刻。 */
const previewWhale = getWhaleController(world.root)
if (previewWhale && params.get('whale') === 'wake') {
  previewWhale.wake(0)
  // `&grow=0..3`：露出几片滩地；`&growing=1`：停在升起的途中（配合 `&time=`）。
  // `&route=warm|fog|star|bloom`、`&memory=主题id`、`&calf=1`：航线、旧乐园、小鲸。
  // `&fly=秒`：从那一刻起飞（`FLIGHT` 的节拍从它算起）。
  const grow = Number(params.get('grow') ?? 0)
  if (grow) previewWhale.grow(grow, !params.has('growing'))
  previewWhale.setRoute((params.get('route') ?? 'none') as WhaleRoute)
  previewWhale.setMemory(params.get('memory'))
  previewWhale.setMood({ joyful: params.has('calf'), lean: Number(params.get('lean') ?? 0) })
  if (params.has('fly')) previewWhale.fly(Number(params.get('fly')))
  // 慢慢变的量（花瓣、水光、小鲸、路过的岛）要走过一段时间才到位：先按秒推一遍。
  const until = Number(params.get('time') ?? 0)
  for (let t = Math.max(0, until - 200); t < until; t += 0.25) world.update(t)
}

/**
 * `&fishing=windup|wait|reel|catch`：带钓鱼玩法的主题（`attachBoatFishing`），把小艇停到
 * 离它最近的钓点旁，按脚本模拟玩家抛竿——`windup` 停在蓄力（力度条往返），`wait` 停在
 * 等鱼，`reel` 等到咬钩后一直半收半放，`catch` 像会玩的玩家那样看张力收线、鱼冲时
 * 往反方向拉，钓上来后停在举鱼。只为截图审画面（钓鱼人、鱼线、浮标）；手感要在游戏里试。
 */
const fishingScript = params.get('fishing')
const previewFishing = fishingScript ? getBoatFishing(world.root) : undefined
const previewBoat = fishingScript ? getBoatNavigation(world.root) : undefined
let fishingFrame = 0,
  previewReelHeld = false
// `&boat=x,z` 把小艇停在这里（截图脚本按钓点位置算出来）。
const boatParam = params.get('boat')?.split(',').map(Number)
if (previewBoat && boatParam?.length === 2 && boatParam.every(Number.isFinite)) {
  Object.assign(previewBoat.pose, { x: boatParam[0], z: boatParam[1], speed: 0 })
}
/**
 * `&sail=x1,z1,x2,z2,t0,t1`：开船的主题里，小艇在 t0～t1 秒之间从 (x1,z1) 匀速开到 (x2,z2)，
 * 按「玩家在开船」处理——鸟群、鱼群、海龟会被它惊动。位置只由时间决定，
 * 配合 `&freeze=1` 和 seek 事件能逐帧录出可复现的生态短片。
 */
const sail = params.get('sail')?.split(',').map(Number)
const sailBoat =
  sail?.length === 6 && sail.every(Number.isFinite) ? getBoatNavigation(world.root) : undefined
const driveSail = (time: number) => {
  if (!sailBoat || !sail) return
  const [x1, z1, x2, z2, t0, t1] = sail as [number, number, number, number, number, number]
  const u = THREE.MathUtils.clamp((time - t0) / Math.max(0.01, t1 - t0), 0, 1)
  sailBoat.active = true
  sailBoat.setInput({ stop: true })
  Object.assign(sailBoat.pose, {
    x: THREE.MathUtils.lerp(x1, x2, u),
    z: THREE.MathUtils.lerp(z1, z2, u),
    heading: Math.atan2(x2 - x1, z2 - z1),
    speed: 0,
  })
}
/**
 * `&discover=all`：钓鱼主题里，把漂流瓶线上的东西都当成已经找到（宝物、海图碎片、到过的钓场），
 * 钓场因此全部开放——用来审沉船礁、发光湾的布景和水下的鱼群（`&hour=` 选白天或夜里，
 * `&target=x,z` 看向钓场）。每帧推进一下钓鱼会话，钓场里才有钓点和围着钓点的鱼群。
 */
const discoverFishing = params.get('discover') === 'all' ? getBoatFishing(world.root) : undefined
discoverFishing?.setTreasureProgress?.(
  99,
  [discoverFishing.catalog.extras, discoverFishing.catalog.charts].flatMap(
    (page) => page?.entries.map((entry) => entry.id) ?? [],
  ),
)
const idleFishingPose = { x: 0, z: 0, heading: 0, speed: 0 }
const driveFishing = () => {
  if (discoverFishing && !previewFishing)
    discoverFishing.update(1 / 60, idleFishingPose, {
      action: false,
      actionPressed: false,
      cancelPressed: false,
    })
  if (!previewFishing || !previewBoat) return
  previewBoat.active = true
  previewBoat.setInput({ stop: true })
  const snap = previewFishing.snapshot()
  // 截图脚本据此等到「钓上来了」再拍。
  document.body.dataset.fishing =
    snap?.phase === 'result' ? `result:${snap.outcome}` : (snap?.phase ?? '')
  fishingFrame++
  const press = (snap === null || snap.phase === 'ready') && fishingFrame > 2
  const cast = snap?.phase === 'casting' && fishingScript !== 'windup' && fishingFrame % 50 === 0
  const fighting = fishingScript === 'reel' || fishingScript === 'catch'
  const strike = fighting && snap?.phase === 'waiting' && snap.biting
  if (snap?.phase === 'reeling' && fishingScript === 'catch') {
    if (snap.tension > 0.7) previewReelHeld = false
    if (snap.tension < 0.3) previewReelHeld = true
  } else previewReelHeld = snap?.phase === 'reeling' && fishingFrame % 40 < 18
  previewFishing.update(1 / 60, previewBoat.pose, {
    action: previewReelHeld,
    // 钓上来以后不再抛：停在举鱼。
    actionPressed: (press && snap?.phase !== 'result') || cast || strike,
    cancelPressed: false,
    steer: fishingScript === 'catch' && snap?.phase === 'reeling' ? (-snap.run as -1 | 0 | 1) : 0,
  })
}

/**
 * 动物群也要能在这个页面里审核。
 *
 * 没有这一段的话，`animal-population` 扩展里的物种（羊、奶牛、萤火虫、寄居蟹、海鸟）
 * 在预览页上**完全不出现**——它们不是世界文件建的，而是 `AnimalPopulationRenderer`
 * 按栖息地铺的，而那套只在 `Game` 里跑。M12 批次 C 一次加三个物种时才发现这个盲区：
 * 加完了没有任何地方能看见它们。
 *
 * 这里复刻 `Game.ts` 的接线（同一个 System、同一个 Renderer、同一份锚点解析），
 * 所以预览页看到的就是游戏里看到的。
 */
const animalExtensions = (theme.extensions ?? []).filter(
  (extension): extension is Extract<typeof extension, { kind: 'animal-population' }> =>
    extension.kind === 'animal-population',
)
const animalGrid = new MapGrid(theme.world.mapGrid)
const animalSystem = new AnimalPopulationSystem(animalExtensions)
const animalAnchors = resolveSceneElementAnchors(theme.scene, theme.world, animalGrid)
const animalHabitats = new Map<string, AnimalHabitatRuntime>()
for (const extension of animalExtensions) {
  const anchor = animalAnchors[extension.habitatElementId]
  // 解析不出锚点就跳过——环境元素要显式 `interactionAnchor`，缺了是主题的配置问题，
  // 在这里静默跳过和在游戏里的表现一致（都是"这群动物不出现"）
  if (anchor) animalHabitats.set(extension.id, { anchor, movementRadius: extension.movementRadius })
}
const animalRenderer = new AnimalPopulationRenderer(
  scene,
  animalGrid,
  theme.world.environment.groundSurfaceY,
  animalSystem,
  animalExtensions,
  theme.world.environment.waterLevel,
)

/** `&facilities=`：在合法位置放下设施并保持运行，渲染走游戏同一个 `PlacedFacilityRenderer`。 */
const facilityIds = (params.get('facilities') ?? '').split(',').filter(Boolean)
// `&preset=1`：把主题 `initialState` 里的预置设施按原位放进来、保持运行（金峰镜湖的小火车与索道）。
const presetFacilities = params.has('preset') ? theme.initialState.facilities : []
const facilityRenderer =
  facilityIds.length || presetFacilities.length
    ? new PlacedFacilityRenderer(
        scene,
        animalGrid,
        theme.facilities.definitions,
        theme.world.environment.groundSurfaceY,
        {},
        theme.world.environment.waterLevel,
        false,
        theme.world.waterMarkers,
        theme.world.terrainHeightAt,
      )
    : null
const placedFacilities: FacilityInstance[] = []
if (facilityRenderer) {
  const occupancy = new MapOccupancy(animalGrid)
  const nearParam = params.get('near')?.split(',').map(Number)
  const near = {
    x: nearParam?.[0] ?? theme.world.camera.initialTarget[0],
    z: nearParam?.[1] ?? theme.world.camera.initialTarget[2],
  }
  const anchors: { x: number; y: number; distance: number }[] = []
  for (let y = 0; y < animalGrid.height; y++)
    for (let x = 0; x < animalGrid.width; x++) {
      const world = animalGrid.gridToWorld({ x, y })
      anchors.push({ x, y, distance: Math.hypot(world.x - near.x, world.z - near.z) })
    }
  anchors.sort((a, b) => a.distance - b.distance)
  for (const preset of presetFacilities) {
    const definition = theme.facilities.definitions[preset.definitionId]
    if (!definition) continue
    const instance = createFacilityInstance(
      preset.id,
      definition,
      preset.gridPosition,
      preset.rotation,
    )
    occupancy.occupyFacility(instance, definition)
    placedFacilities.push({ ...instance, status: 'running', entranceNodeId: 'preview' })
  }
  for (const [index, id] of facilityIds.entries()) {
    const definition = theme.facilities.definitions[id]
    if (!definition) continue
    search: for (const anchor of anchors)
      for (const rotation of [0, 90, 180, 270] as FacilityRotation[]) {
        const instance = createFacilityInstance(`preview-${index}`, definition, anchor, rotation)
        if (!occupancy.checkFacilityPlacement(instance, definition).valid) continue
        occupancy.occupyFacility(instance, definition)
        placedFacilities.push({ ...instance, status: 'running', entranceNodeId: 'preview' })
        break search
      }
  }
  facilityRenderer.sync(placedFacilities)
  // `&time=` 同样推进设施动画，截图能直接落在"飞机在空中""伞已放出"这些时刻。
  const startTime = Number(params.get('time') ?? 0)
  if (startTime > 0) facilityRenderer.update(startTime)
  document.title = `${document.title} · ${placedFacilities.map((f) => `${f.definitionId}@${f.gridPosition.x},${f.gridPosition.y},${f.rotation}`).join(' ')}`
}

const { camera: cameraConfig } = theme.world
const aspect = window.innerWidth / window.innerHeight
const halfHeight = cameraConfig.viewHeight / 2
/**
 * 远裁剪面**按主题画幅推导**，不能写死。
 *
 * 原本硬编码 400。此前所有主题的 `viewHeight` 都 ≤ 200，机位离场景不远，从没碰到上限；
 * 翡翠孤峰首次接入时 `viewHeight` 是 355、礁环半径 148、地形裙边铺到 ±860，机位到原点就有 450——
 * **连岛心都在远裁剪面之外**，画面被从中间切断，看着像一条地平线，很容易误判成雾或者
 * 地形边界（本轮就误判过两次）。
 *
 * 取 `max(400, viewHeight * 4)`：没有任何主题的远裁剪面会因此变小。
 */
const far = Math.max(400, cameraConfig.viewHeight * 4)
const camera = new THREE.OrthographicCamera(
  -halfHeight * aspect,
  halfHeight * aspect,
  halfHeight,
  -halfHeight,
  0.1,
  far,
)
const positionParam = params.get('pos')?.split(',').map(Number)
camera.position.set(
  positionParam?.[0] ?? cameraConfig.initialPosition[0],
  positionParam?.[1] ?? cameraConfig.initialPosition[1],
  positionParam?.[2] ?? cameraConfig.initialPosition[2],
)
camera.zoom = Number(params.get('zoom') ?? cameraConfig.initialZoom ?? 1)
camera.updateProjectionMatrix()

const controls = new OrbitControls(camera, renderer.domElement)
const targetParam = params.get('target')?.split(',').map(Number)
// ⚠ 这三行原本把下标 1/2 写反了（`target=x,y,z` 被当成 `(x, z, y)`），于是
// `&target=` 一用就把镜头对到一个抬高了 z 个单位的空中点上，画面看着"偏了"却查不出
// 原因。2026-09-02 修正。
controls.target.set(
  targetParam?.[0] ?? cameraConfig.initialTarget[0],
  targetParam?.[1] ?? cameraConfig.initialTarget[1],
  targetParam?.[2] ?? cameraConfig.initialTarget[2],
)
controls.enableDamping = true
controls.update()

/** Mirrors `EnvironmentRenderer`: fog is anchored to the live camera, so it
 * has to be re-solved after every zoom, orbit and resize. */
/** `&fogNear=`/`&fogFar=` override the palette so fog strength can be dialled
 * in against a live scene before the numbers are written back to the theme. */
const fogOverride = {
  near: params.has('fogNear') ? Number(params.get('fogNear')) : null,
  far: params.has('fogFar') ? Number(params.get('fogFar')) : null,
}

function solveFog(): void {
  environment.update(
    {
      baseWeather: weather,
      previousWeather: weather,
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
  backdrop.update(controls.target)
  // Keep this harness's explicit art-direction overrides available.
  sun.color.copy(colorParam('sunColor', sun.color))
  hemisphere.color.copy(colorParam('hemiSky', hemisphere.color))
  hemisphere.groundColor.copy(colorParam('hemiGround', hemisphere.groundColor))
  if (params.has('sunFloor'))
    sun.intensity = Math.max(sun.intensity, Number(params.get('sunFloor')))
  if (params.has('skyColor')) {
    scene.background = sky
    ;(scene.fog as THREE.Fog).color.copy(sky)
  }
  const view = resolveFogView(camera, controls.target)
  const paletteRange = palette.fogRange[weather]
  const range = {
    near: fogOverride.near ?? paletteRange.near,
    far: fogOverride.far ?? paletteRange.far,
  }
  const fog = scene.fog as THREE.Fog
  fog.near = Math.max(0, view.depth + range.near * view.span)
  fog.far = Math.max(fog.near + 1, view.depth + range.far * view.span)
}
solveFog()

let elapsed = Number(params.get('time') ?? 0)
const frozen = params.get('freeze') === '1'
// Deterministic art-review sequences, available only in the explicit freeze mode.
const seekPreview = (event: Event) => {
  if (!frozen || !(event instanceof CustomEvent)) return
  if (typeof event.detail === 'number' && Number.isFinite(event.detail) && event.detail >= 0)
    elapsed = event.detail
}
window.addEventListener('theme-preview-seek', seekPreview)
renderer.setAnimationLoop(() => {
  const delta = frozen ? 0 : 1 / 60
  elapsed += delta
  if (theme.id === 'coral-cove') world.root.userData.coveDaylight = daylight
  // 与 SceneManager 同一条接缝；预览页用 `&fog=` 强制雾天气，方便单独看晨雾。
  world.root.userData.worldAmbient = {
    dayFraction,
    daylight,
    fog: Number(params.get('fog') ?? 0),
    rain: 0,
  }
  // 鲸屿苏醒：镜头从渔村拉远到整头鲸，演完交还给手动操作。
  if (
    params.get('whale') === 'wake' &&
    !params.has('zoom') &&
    (frozen || elapsed < BEATS.headTop + 1.5)
  ) {
    const k = wakePullBack(elapsed)
    const target = new THREE.Vector3(...cameraConfig.initialTarget).lerp(
      new THREE.Vector3(...WAKE_VIEW.target),
      k,
    )
    camera.position.add(target.clone().sub(controls.target))
    controls.target.copy(target)
    camera.zoom =
      cameraConfig.initialZoom! * Math.pow(WAKE_VIEW.zoom / cameraConfig.initialZoom!, k)
    camera.updateProjectionMatrix()
  }
  driveFishing()
  driveSail(elapsed)
  world.update(elapsed)
  animalSystem.update(delta)
  animalRenderer.update(elapsed, daylight, animalHabitats)
  facilityRenderer?.update(delta, daylight, dayFraction)
  controls.update()
  sun.target.position.copy(controls.target)
  sun.position.copy(controls.target).add(previewSunOffset)
  solveFog()
  renderer.render(scene, camera)
  if (frozen) renderer.domElement.dataset.previewTime = String(elapsed)
})

// `&bench=N`：在当前画面上连续渲染 N 帧、每帧读回一个像素逼 GPU 画完（Metal 上
// `gl.finish()` 不阻塞），平均耗时与
// `renderer.info` 写到 canvas 的 dataset 上，给性能脚本读。只是开发工具，正式游戏不走这里。
// `&hide=浪,草丛`：按名字片段隐藏世界里的物体，性能排查时逐项关掉看谁贵。
for (const fragment of params.get('hide')?.split(',').filter(Boolean) ?? [])
  world.root.traverse((object) => {
    if (object.name.includes(fragment)) object.visible = false
  })

if (params.has('bench')) {
  const frames = Math.max(1, Number(params.get('bench')) || 60)
  const gl = renderer.getContext()
  const pixel = new Uint8Array(4)
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  window.setTimeout(() => {
    renderer.setAnimationLoop(null)
    world.update(elapsed)
    for (let i = 0; i < 5; i++) renderer.render(scene, camera)
    sync()
    const start = performance.now()
    for (let i = 0; i < frames; i++) {
      world.update(elapsed + i / 60)
      renderer.render(scene, camera)
      sync()
    }
    const ms = (performance.now() - start) / frames
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    Object.assign(renderer.domElement.dataset, {
      benchMs: ms.toFixed(3),
      benchCalls: String(renderer.info.render.calls),
      benchTriangles: String(renderer.info.render.triangles),
      benchGpu: debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : 'unknown',
    })
  }, 1500)
}

window.addEventListener('resize', () => {
  const nextAspect = window.innerWidth / window.innerHeight
  camera.left = -halfHeight * nextAspect
  camera.right = halfHeight * nextAspect
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})

window.addEventListener(
  'pagehide',
  () => {
    window.removeEventListener('theme-preview-seek', seekPreview)
    environment.dispose()
    backdrop.dispose()
  },
  { once: true },
)
