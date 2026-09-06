import { GradientSky } from './GradientSky'
import * as THREE from 'three'

import {
  DAY_CYCLE_LIGHTS,
  DAY_PHASES,
  MOONLIGHT_FRACTION,
  computePhaseWeights,
} from '../../domain/weather/dayCycle'
import type { DayPhase } from '../../domain/weather/dayCycle'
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

/**
 * How far the sky/fog colour is allowed to travel toward the twilight hue.
 *
 * Held below 1 on purpose. Fog is a real distance gradient now, so the far half
 * of the world takes this colour almost completely — and the far half is made of
 * hard-edged ground plates, not a smooth sky. At full strength a saturated
 * sunset hue reads as a flat pink wedge stuck to a distant plate rather than as
 * light; leaving the theme's own sky showing through keeps it atmospheric.
 */
const TWILIGHT_SKY_STRENGTH = 0.45

/**
 * Extra hemisphere intensity at full night, on top of the `daylight` ramp.
 *
 * Keyed to the night weight rather than folded into the ramp, so it is exactly
 * zero any time there is real daylight — dawn, day and dusk keep the brightness
 * curve they were accepted with, and only the small hours lift.
 */
const NIGHT_AMBIENT_LIFT = 0.45

export function resolveFogView(
  camera: THREE.OrthographicCamera,
  viewTarget: THREE.Vector3,
): FogView {
  return {
    depth: camera.position.distanceTo(viewTarget),
    span: (camera.top - camera.bottom) / Math.max(camera.zoom, 1e-6),
  }
}

type PhaseColors = Record<DayPhase, { sun: THREE.Color; sky: THREE.Color; ground: THREE.Color }>

export class EnvironmentRenderer {
  private readonly gradient: GradientSky | null
  private readonly phaseColors: PhaseColors
  private readonly currentSky = new THREE.Color()
  private readonly fromSky = new THREE.Color()
  private readonly toSky = new THREE.Color()
  private readonly backgroundColor = new THREE.Color()
  private readonly twilightTint = new THREE.Color()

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
    this.gradient = palette.skyGradient ? new GradientSky(palette.skyGradient) : null
    this.phaseColors = Object.fromEntries(
      DAY_PHASES.map((phase) => {
        const entry = palette.lighting?.phases?.[phase] ?? DAY_CYCLE_LIGHTS[phase]
        return [
          phase,
          {
            sun: new THREE.Color(entry.sun),
            sky: new THREE.Color(entry.hemisphereSky),
            ground: new THREE.Color(entry.hemisphereGround),
          },
        ]
      }),
    ) as PhaseColors
  }

  update(state: WeatherState, view: FogView): void {
    const progress = clamp01(state.transitionProgress)

    const fromEntry = this.palette.sky[state.previousWeather]
    const toEntry = this.palette.sky[state.baseWeather]
    this.fromSky.set(lerpHex(fromEntry.night, fromEntry.day, state.daylight))
    this.toSky.set(lerpHex(toEntry.night, toEntry.day, state.daylight))
    this.currentSky.copy(this.fromSky).lerp(this.toSky, progress)

    // `sky` only has day/night stops, so interpolating it alone gives "daytime
    // blue, dimmed" at dusk — never orange or violet. The third stop supplies
    // the hue the two-stop ramp structurally cannot reach.
    const phase = computePhaseWeights(state.daylight, state.dayFraction)
    const twilight = phase.dawn + phase.dusk
    if (twilight > 0) {
      const { dawn, dusk } = this.palette.twilightSky
      this.twilightTint.set(lerpHex(dusk, dawn, phase.dawn / twilight))
      this.currentSky.lerp(this.twilightTint, twilight * TWILIGHT_SKY_STRENGTH)
    }

    this.backgroundColor.copy(this.currentSky)
    this.scene.background = this.backgroundColor

    const fog = this.scene.fog as THREE.Fog
    fog.color.copy(this.currentSky)
    if (this.gradient) {
      const clear = lerp(
        state.previousWeather === 'sunny' ? 1 : 0.25,
        state.baseWeather === 'sunny' ? 1 : 0.25,
        progress,
      )
      this.gradient.update(this.currentSky, state.daylight, phase, clear)
      this.scene.background = this.gradient.texture
      fog.color.copy(this.gradient.horizon)
    }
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
    // The moonlight floor is what gives night any form at all: without it the
    // directional light is flat zero from 19:00 to 05:00 and the scene is lit
    // only by uniform hemisphere ambient, with no shading and no shadows.
    this.sun.intensity = Math.max(
      sunIntensity *
        Math.max(state.daylight, (this.palette.lighting?.twilightSunFraction ?? 0) * twilight),
      sunIntensity * MOONLIGHT_FRACTION * phase.night,
    )
    this.hemisphere.intensity = 1 + state.daylight * 1.3 + NIGHT_AMBIENT_LIFT * phase.night
    this.renderer.toneMappingExposure = 0.72 + state.daylight * 0.28

    this.hemisphere.intensity += twilight * (this.palette.lighting?.twilightAmbientLift ?? 0)
    this.renderer.toneMappingExposure +=
      twilight * (this.palette.lighting?.twilightExposureLift ?? 0)

    blendPhases(phase, 'sun', this.sun.color, this.phaseColors)
    blendPhases(phase, 'sky', this.hemisphere.color, this.phaseColors)
    blendPhases(phase, 'ground', this.hemisphere.groundColor, this.phaseColors)
  }
  dispose(): void {
    this.gradient?.dispose()
  }
}

/**
 * Weighted sum of the four phase colours into `target`.
 *
 * Components are summed in three.js's working (linear) space rather than in
 * sRGB, so a 50/50 dusk-to-night blend darkens the way light does instead of
 * washing through a lighter midpoint.
 */
function blendPhases(
  weights: Record<DayPhase, number>,
  channel: 'sun' | 'sky' | 'ground',
  target: THREE.Color,
  phaseColors: PhaseColors,
): void {
  target.setRGB(0, 0, 0)
  for (const phase of DAY_PHASES) {
    const weight = weights[phase]
    if (weight <= 0) continue
    const source = phaseColors[phase][channel]
    target.r += source.r * weight
    target.g += source.g * weight
    target.b += source.b * weight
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
