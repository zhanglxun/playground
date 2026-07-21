import * as THREE from 'three'

import type { WeatherPalette, WeatherState } from '../../domain/weather/Weather'

export class EnvironmentRenderer {
  private readonly currentSky = new THREE.Color()
  private readonly fromSky = new THREE.Color()
  private readonly toSky = new THREE.Color()
  private readonly backgroundColor = new THREE.Color()

  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly hemisphere: THREE.HemisphereLight,
    private readonly sun: THREE.DirectionalLight,
    private readonly palette: WeatherPalette,
  ) {
    this.scene.fog = new THREE.FogExp2(0xffffff, this.palette.fogDensity.sunny)
  }

  update(state: WeatherState): void {
    const progress = clamp01(state.transitionProgress)

    const fromEntry = this.palette.sky[state.previousWeather]
    const toEntry = this.palette.sky[state.baseWeather]
    this.fromSky.set(lerpHex(fromEntry.night, fromEntry.day, state.daylight))
    this.toSky.set(lerpHex(toEntry.night, toEntry.day, state.daylight))
    this.currentSky.copy(this.fromSky).lerp(this.toSky, progress)
    this.backgroundColor.copy(this.currentSky)
    this.scene.background = this.backgroundColor

    const fog = this.scene.fog as THREE.FogExp2
    fog.color.copy(this.currentSky)
    fog.density = lerp(
      this.palette.fogDensity[state.previousWeather],
      this.palette.fogDensity[state.baseWeather],
      progress,
    )

    const sunIntensity = lerp(
      this.palette.sunIntensity[state.previousWeather],
      this.palette.sunIntensity[state.baseWeather],
      progress,
    )
    this.sun.intensity = sunIntensity * state.daylight
    this.hemisphere.intensity = 0.6 + state.daylight * 1.5
    this.renderer.toneMappingExposure = 0.72 + state.daylight * 0.28
  }
}

function lerpHex(fromHex: number, toHex: number, t: number): number {
  return new THREE.Color(fromHex).lerp(new THREE.Color(toHex), clamp01(t)).getHex()
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t)
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}
