import * as THREE from 'three'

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
import { GridOverlay } from './GridOverlay'

/** Fixed light-to-target offset; preserved as the sun recenters each frame. */
const SUN_OFFSET = new THREE.Vector3(-35, 55, 24)

/**
 * Half-width of the sun's shadow frustum and the rain/snow spawn radius, in
 * world units.
 *
 * Kept small on purpose and recentred on the camera's view target every frame
 * (see `update`) rather than sized to fit a whole map. A frustum wide enough to
 * cover New Zealand's full extent in one static box — as the four smaller
 * cities' maps allowed — would spread the same 1024x1024 shadow map over a much
 * larger area and blur every shadow the player is actually looking at. Value
 * matches the box the four original cities fit inside untouched, so their
 * shadow sharpness is unchanged; only maps bigger than that now benefit from
 * the recentering.
 */
const SHADOW_EXTENT = 70

export class SceneManager {
  readonly scene = new THREE.Scene()
  readonly renderer: THREE.WebGLRenderer
  private readonly world: WorldRuntime
  private readonly gridOverlay: GridOverlay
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

  constructor(
    canvas: HTMLCanvasElement,
    mapGrid: MapGrid,
    worldDefinition: Readonly<WorldDefinition>,
    createWorld: WorldFactory,
    weatherPalette: WeatherPalette,
  ) {
    const { environment } = worldDefinition
    this.world = createWorld(worldDefinition)
    this.scene.background = new THREE.Color(environment.backgroundColor)

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.gridOverlay = new GridOverlay(mapGrid, environment.groundSurfaceY)

    this.hemisphere = new THREE.HemisphereLight(0xdaf4ff, 0x557044, 2.1)
    this.sun = new THREE.DirectionalLight(0xfff1cd, 3.2)
    this.sun.position.copy(SUN_OFFSET)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.camera.left = -SHADOW_EXTENT
    this.sun.shadow.camera.right = SHADOW_EXTENT
    this.sun.shadow.camera.top = SHADOW_EXTENT
    this.sun.shadow.camera.bottom = -SHADOW_EXTENT
    this.sun.shadow.camera.near = 1
    this.sun.shadow.camera.far = 150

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
    this.streetlightGlowController = new StreetlightGlowController(this.scene)
    this.rainParticles = new RainParticles(this.scene, environment.groundSurfaceY)
    this.snowParticles = new SnowParticles(this.scene, environment.groundSurfaceY)
    this.windSwayController = new WindSwayController(this.scene)
    this.rainbowEffect = new RainbowEffect(this.scene, environment.groundSurfaceY)
    this.fireworksBurst = new FireworksBurst(this.scene, environment.groundSurfaceY)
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
    this.sun.position.copy(viewTarget).add(SUN_OFFSET)
    this.rainParticles.setCenter(viewTarget.x, viewTarget.z)
    this.snowParticles.setCenter(viewTarget.x, viewTarget.z)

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
    this.fireworksBurst.update(deltaSeconds, weatherState.daylight, dayIndex)
    this.seasonTintController.update(weatherState.season)
  }

  render(camera: THREE.Camera): void {
    this.renderer.render(this.scene, camera)
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height, false)
  }

  setGridVisible(visible: boolean): void {
    this.gridOverlay.setVisible(visible)
  }

  dispose(): void {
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
    this.renderer.dispose()
  }
}
