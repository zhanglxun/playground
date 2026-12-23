import * as THREE from 'three'

import { computeSunDirection } from '../domain/weather/dayCycle'
import { computeWeatherIntensity } from '../domain/weather/Weather'
import type { WeatherPalette, WeatherState } from '../domain/weather/Weather'
import type { MapGrid } from '../domain/world/MapGrid'
import type { WorldDefinition, WorldFactory, WorldRuntime } from '../themes/types'
import { EnvironmentRenderer, resolveFogView } from './environment/EnvironmentRenderer'
import { FireworksBurst } from './environment/FireworksBurst'
import { RainbowEffect } from './environment/RainbowEffect'
import { RainParticles } from './environment/RainParticles'
import { SeasonTintController } from './environment/SeasonTintController'
import { SnowParticles } from './environment/SnowParticles'
import { StreetlightGlowController } from './environment/StreetlightGlowController'
import { WindSwayController } from './environment/WindSwayController'
import { HorizonBackdrop } from './environment/HorizonBackdrop'
import { GlowComposer } from './GlowComposer'
import { GridOverlay } from './GridOverlay'
import {
  MIN_SHADOW_CASTER_SIZE,
  SHADOW_EXTENT,
  SHADOW_MAP_SIZE,
  pruneSubTexelShadowCasters,
} from './shadowBudget'

/**
 * How far the sun sits from the view target.
 *
 * Matches the length of the fixed `(-35, 55, 24)` offset this replaced, so the
 * shadow camera's near/far window is unchanged. Only the *direction* is now
 * time-driven (`computeSunDirection`); the "position = view target + direction x
 * distance" form is what preserves the shadow recentering described on
 * `SHADOW_EXTENT` — swapping in an absolute world-space sun would throw that
 * away.
 */
const SUN_DISTANCE = 69.5

/** Scratch vector for the per-frame sun placement; avoids a frame-rate allocation. */
const sunDirection = new THREE.Vector3()

export class SceneManager {
  readonly scene = new THREE.Scene()
  readonly renderer: THREE.WebGLRenderer
  private readonly world: WorldRuntime
  private gridOverlay: GridOverlay
  private readonly hemisphere: THREE.HemisphereLight
  private readonly sun: THREE.DirectionalLight
  private readonly environmentRenderer: EnvironmentRenderer
  private readonly streetlightGlowController: StreetlightGlowController
  private readonly rainParticles: RainParticles
  private readonly snowParticles: SnowParticles
  private readonly windSwayController: WindSwayController
  private readonly rainbowEffect: RainbowEffect
  private readonly fireworksBurst: FireworksBurst
  private readonly seasonTintController: SeasonTintController
  private readonly horizonBackdrop: HorizonBackdrop
  /** 只有声明了 `world.glow` 的主题才有（首帧懒建，那时画布尺寸已定）。 */
  private glowComposer: GlowComposer | null = null
  private canvasSize: { width: number; height: number; pixelRatio: number } | null = null
  /** 只用于挡住 `world.ready` 在 `dispose()` 之后才兑现的回调。 */
  private disposed = false

  constructor(
    canvas: HTMLCanvasElement,
    mapGrid: MapGrid,
    worldDefinition: Readonly<WorldDefinition>,
    createWorld: WorldFactory,
    weatherPalette: WeatherPalette,
  ) {
    const { environment } = worldDefinition
    this.world = createWorld(worldDefinition)
    // 世界布景只建一次，裁剪也只跑一次。设施与装饰各自在自己的渲染器里裁（它们会反复重建）。
    pruneSubTexelShadowCasters(this.world.root, MIN_SHADOW_CASTER_SIZE)
    // 网格异步加载的主题（崖岛要塞）在 `ready` 之后才长齐，补裁一次；`castShadow` 只会被
    // 摘掉不会被加回来，所以重复跑是幂等的。
    void this.world.ready?.then(() => {
      if (!this.disposed) pruneSubTexelShadowCasters(this.world.root, MIN_SHADOW_CASTER_SIZE)
    })
    this.scene.background = new THREE.Color(environment.backgroundColor)

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    // Without this the renderer defaults to `NoToneMapping`, which compiles the
    // tone-mapping function out of every shader entirely — `toneMappingExposure`
    // was being written every frame and silently ignored. Neutral (the Khronos
    // PBR neutral curve) rolls off highlights without the saturation loss ACES
    // brings, which matters when warm dusk light pushes lit faces toward clipping.
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.gridOverlay = new GridOverlay(mapGrid, environment.groundSurfaceY)

    this.hemisphere = new THREE.HemisphereLight(0xdaf4ff, 0x557044, 2.1)
    this.sun = new THREE.DirectionalLight(0xfff1cd, 3.2)
    this.sun.position.set(-35, 55, 24)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE)
    // Low-elevation sun rakes across surfaces at dawn and dusk, which is exactly
    // the geometry that produces shadow acne. `normalBias` offsets the lookup
    // along the surface normal and is the standard fix; the depth-only `bias`
    // would have to be cranked far enough to detach shadows from their casters.
    this.sun.shadow.normalBias = 0.03
    this.sun.shadow.radius = environment.shadowRadius ?? 1
    this.sun.shadow.camera.left = -SHADOW_EXTENT
    this.sun.shadow.camera.right = SHADOW_EXTENT
    this.sun.shadow.camera.top = SHADOW_EXTENT
    this.sun.shadow.camera.bottom = -SHADOW_EXTENT
    this.sun.shadow.camera.near = 1
    // Sun distance 69.5 + SHADOW_EXTENT 70 = 139.5 at the far corner; the old
    // 150 left almost no margin once the sun swings low.
    this.sun.shadow.camera.far = 200

    this.scene.add(
      this.hemisphere,
      this.sun,
      this.sun.target,
      this.world.root,
      this.gridOverlay.root,
    )

    this.environmentRenderer = new EnvironmentRenderer(
      this.scene,
      this.renderer,
      this.hemisphere,
      this.sun,
      weatherPalette,
    )
    this.horizonBackdrop = new HorizonBackdrop(this.scene, environment)
    this.streetlightGlowController = new StreetlightGlowController(this.scene)
    this.rainParticles = new RainParticles(this.scene, environment.groundSurfaceY)
    this.snowParticles = new SnowParticles(this.scene, environment.groundSurfaceY)
    this.windSwayController = new WindSwayController(this.scene)
    this.rainbowEffect = new RainbowEffect(this.scene, environment.groundSurfaceY)
    this.fireworksBurst = new FireworksBurst(this.scene)
    this.seasonTintController = new SeasonTintController(
      this.world.seasonalMaterials ?? [],
      weatherPalette,
    )
  }

  update(
    elapsedGameSeconds: number,
    deltaSeconds: number,
    weatherState: WeatherState,
    dayLengthSeconds: number,
    viewTarget: THREE.Vector3,
    camera: THREE.OrthographicCamera,
  ): void {
    this.sun.target.position.copy(viewTarget)
    const direction = computeSunDirection(weatherState.daylight, weatherState.dayFraction)
    sunDirection.set(direction.x, direction.y, direction.z)
    this.sun.position.copy(viewTarget).addScaledVector(sunDirection, SUN_DISTANCE)
    this.horizonBackdrop.update(viewTarget)
    this.rainParticles.setCenter(viewTarget.x, viewTarget.z)
    this.snowParticles.setCenter(viewTarget.x, viewTarget.z)

    this.world.root.userData.coveDaylight = weatherState.daylight
    // 世界不认识天气系统；需要按时段/天气变化的主题（翡翠孤峰的晨雾）从这里读。复用同一个对象免得逐帧分配。
    const ambient = (this.world.root.userData.worldAmbient ??= {
      dayFraction: 0,
      daylight: 0,
      fog: 0,
      rain: 0,
    }) as { dayFraction: number; daylight: number; fog: number; rain: number }
    ambient.dayFraction = weatherState.dayFraction
    ambient.daylight = weatherState.daylight
    ambient.fog = computeWeatherIntensity(weatherState, 'fog')
    ambient.rain = computeWeatherIntensity(weatherState, 'rain')
    this.world.update(elapsedGameSeconds)
    this.environmentRenderer.update(weatherState, resolveFogView(camera, viewTarget))
    this.streetlightGlowController.update(weatherState.daylight)
    this.rainParticles.update(
      deltaSeconds,
      computeWeatherIntensity(weatherState, 'rain'),
      weatherState.windLevel,
    )
    this.snowParticles.update(
      deltaSeconds,
      weatherState.season === 'winter',
      weatherState.windLevel,
    )
    this.windSwayController.update(deltaSeconds, weatherState.windLevel)
    this.rainbowEffect.update(weatherState.rainbowActive, weatherState.rainbowRemainingSeconds, 40)
    const dayIndex = Math.floor(elapsedGameSeconds / dayLengthSeconds)
    this.fireworksBurst.observe(weatherState.daylight, dayIndex, viewTarget, camera)
    this.seasonTintController.update(weatherState.season)
  }

  /**
   * 按显示帧、墙钟时间推进的纯观感效果（目前只有烟花）。
   * 不放进 `update`：那里跟 20Hz 固定步长走，暂停时不跑、倍速时连跑多次。
   */
  advanceRealtimeEffects(realDeltaSeconds: number): void {
    this.fireworksBurst.advance(realDeltaSeconds)
  }

  render(camera: THREE.Camera): void {
    const glow = this.world.glow
    if (!glow) {
      this.renderer.render(this.scene, camera)
      return
    }
    if (!this.glowComposer) {
      this.glowComposer = new GlowComposer(this.renderer, this.scene, camera)
      if (this.canvasSize) {
        const { width, height, pixelRatio } = this.canvasSize
        this.glowComposer.resize(width, height, pixelRatio)
      }
    }
    this.glowComposer.render(camera, glow)
  }

  /**
   * 刚渲染完的那一帧的真实提交成本，以及当前驻留的 GPU 资源数。
   *
   * `renderer.info.render` 的 `autoReset` 默认为真——每次 `render()` 开头清零，所以
   * 这里读到的是**最近一帧**的数字，必须在 `render()` 之后调用才有意义。
   *
   * `memory` 那两项不会每帧清零，是累计驻留量。它们是**资源泄漏的探针**：拆掉设施或
   * 切换主题之后如果 geometries / textures 不回落，就说明 `dispose()` 漏了东西
   * （`建模视觉升级实施计划` §8.2 的第一条要求）。
   *
   * 与 `sceneCost.ts` 的关系：那边是场景图静态推算，能进 CI 但不含驱动层的实际剔除；
   * 这里是地面真相，只在浏览器里有。两边对不上时以这里为准，并回头校准那边的口径。
   */
  getRenderStats(): {
    drawCalls: number
    triangles: number
    geometries: number
    textures: number
    programs: number
  } {
    const { render, memory, programs } = this.renderer.info
    return {
      drawCalls: render.calls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures,
      programs: programs?.length ?? 0,
    }
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height, false)
    this.canvasSize = { width, height, pixelRatio }
    this.glowComposer?.resize(width, height, pixelRatio)
  }

  /** 可建造范围变了（主题中途放开了新地）：重画网格线。 */
  rebuildGrid(mapGrid: MapGrid, groundSurfaceY: number): void {
    const visible = this.gridOverlay.root.visible
    this.gridOverlay.root.removeFromParent()
    this.gridOverlay.dispose()
    this.gridOverlay = new GridOverlay(mapGrid, groundSurfaceY)
    this.gridOverlay.setVisible(visible)
    this.scene.add(this.gridOverlay.root)
  }

  setGridVisible(visible: boolean): void {
    this.gridOverlay.setVisible(visible)
  }

  dispose(): void {
    this.disposed = true
    this.environmentRenderer.dispose()
    this.horizonBackdrop.dispose()
    this.streetlightGlowController.dispose()
    this.seasonTintController.dispose()
    this.gridOverlay.dispose()
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.geometry.dispose()
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach((material) => material.dispose())
    })
    this.rainParticles.dispose()
    this.snowParticles.dispose()
    this.rainbowEffect.dispose()
    this.fireworksBurst.dispose()
    this.world.dispose()
    this.glowComposer?.dispose()
    this.renderer.dispose()
  }
}
