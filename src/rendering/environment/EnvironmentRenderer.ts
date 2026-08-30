import * as THREE from 'three'

import type { WeatherPalette, WeatherState } from '../../domain/weather/Weather'

/**
 * The camera metrics the fog solve needs, resolved from the live orthographic
 * camera each frame.
 *
 * `depth` is a constant per theme (OrbitControls only changes `zoom` on an
 * orthographic camera, never the position), but it is read live rather than
 * cached so that `resetCamera`, follow mode and any future camera work stay
 * correct without a second place to update.
 */
export interface FogView {
  /** View-space depth of the point the camera is looking at. */
  depth: number
  /** World units the screen covers vertically at the current zoom. */
  span: number
}

/**
 * Below this the camera has not been laid out yet and its span is meaningless.
 *
 * `ParkCameraController` constructs its camera 2 world units tall and only
 * sizes it to `viewHeight` on the first `resize`. Solving fog against that
 * would clamp near/far onto the camera and paint the whole scene sky-coloured
 * for a frame. The tightest legitimate span is `viewHeight / maxZoom` — 16.9
 * for Sydney, 21.3 for New Zealand — so this sits well clear of both ends.
 */
const MIN_LAID_OUT_SPAN = 8

/** Floor on `far - near`, so the smoothstep never divides by ~0. */
const MIN_FOG_DEPTH = 1

export function resolveFogView(
  camera: THREE.OrthographicCamera,
  viewTarget: THREE.Vector3,
): FogView {
  return {
    depth: camera.position.distanceTo(viewTarget),
    span: (camera.top - camera.bottom) / Math.max(camera.zoom, 1e-6),
  }
}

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
    // Linear fog, not FogExp2 — see the `FogRange` doc comment in
    // domain/weather/Weather.ts for why the exponential form is unusable under
    // this game's orthographic camera. near/far are placeholders; `update`
    // solves them from the live camera on the first frame.
    this.scene.fog = new THREE.Fog(0xffffff, 1, 2)
  }

  update(state: WeatherState, view: FogView): void {
    const progress = clamp01(state.transitionProgress)

    const fromEntry = this.palette.sky[state.previousWeather]
    const toEntry = this.palette.sky[state.baseWeather]
    this.fromSky.set(lerpHex(fromEntry.night, fromEntry.day, state.daylight))
    this.toSky.set(lerpHex(toEntry.night, toEntry.day, state.daylight))
    this.currentSky.copy(this.fromSky).lerp(this.toSky, progress)
    this.backgroundColor.copy(this.currentSky)
    this.scene.background = this.backgroundColor

    const fog = this.scene.fog as THREE.Fog
    fog.color.copy(this.currentSky)
    if (view.span >= MIN_LAID_OUT_SPAN) {
      const fromRange = this.palette.fogRange[state.previousWeather]
      const toRange = this.palette.fogRange[state.baseWeather]
      const near = view.depth + lerp(fromRange.near, toRange.near, progress) * view.span
      const far = view.depth + lerp(fromRange.far, toRange.far, progress) * view.span
      fog.near = Math.max(0, near)
      // three.js divides by (far - near) in the smoothstep; a degenerate or
      // inverted range would make the whole scene flip to solid sky colour.
      fog.far = Math.max(fog.near + MIN_FOG_DEPTH, far)
    }

    const sunIntensity = lerp(
      this.palette.sunIntensity[state.previousWeather],
      this.palette.sunIntensity[state.baseWeather],
      progress,
    )
    this.sun.intensity = sunIntensity * state.daylight
    this.hemisphere.intensity = 1 + state.daylight * 1.3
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
