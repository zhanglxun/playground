import * as THREE from 'three'

import { computeWeatherIntensity } from '../domain/weather/Weather'
import type { WeatherPalette, WeatherState } from '../domain/weather/Weather'
import type { MapGrid } from '../domain/world/MapGrid'
import type { WorldDefinition, WorldFactory, WorldRuntime } from '../themes/types'
import { EnvironmentRenderer } from './environment/EnvironmentRenderer'
import { FireworksBurst } from './environment/FireworksBurst'
import { RainbowEffect } from './environment/RainbowEffect'
import { RainParticles } from './environment/RainParticles'
import { SeasonTintController } from './environment/SeasonTintController'
import { SnowParticles } from './environment/SnowParticles'
import { StreetlightGlowController } from './environment/StreetlightGlowController'
import { WindSwayController } from './environment/WindSwayController'
import { GridOverlay } from './GridOverlay'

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
    this.sun.position.set(-35, 55, 24)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.camera.left = -70
    this.sun.shadow.camera.right = 70
    this.sun.shadow.camera.top = 70
    this.sun.shadow.camera.bottom = -70
    this.sun.shadow.camera.near = 1
    this.sun.shadow.camera.far = 150

    this.scene.add(this.hemisphere, this.sun, this.world.root, this.gridOverlay.root)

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
    this.seasonTintController = new SeasonTintController(this.world.seasonalMaterials ?? [], weatherPalette)
  }

  update(
    elapsedGameSeconds: number,
    deltaSeconds: number,
    weatherState: WeatherState,
    dayLengthSeconds: number,
  ): void {
    this.world.update(elapsedGameSeconds)
    this.environmentRenderer.update(weatherState)
    this.streetlightGlowController.update(weatherState.daylight)
    this.rainParticles.update(
      deltaSeconds,
      computeWeatherIntensity(weatherState, 'rain'),
      weatherState.windLevel,
    )
    this.snowParticles.update(deltaSeconds, weatherState.season === 'winter', weatherState.windLevel)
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
