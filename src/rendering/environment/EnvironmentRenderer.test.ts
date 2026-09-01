import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import type { WeatherPalette, WeatherState } from '../../domain/weather/Weather'
import { EnvironmentRenderer, resolveFogView } from './EnvironmentRenderer'

const palette: WeatherPalette = {
  sky: {
    sunny: { day: 0x9adcf7, night: 0x0d1a33 },
    cloudy: { day: 0xb9cdd6, night: 0x111c30 },
    rain: { day: 0x8a9aa6, night: 0x0c1420 },
    fog: { day: 0xcdd7dc, night: 0x141b26 },
  },
  // Mirrors the shipped Sydney palette, so these assertions track the values
  // actually accepted on screenshot review rather than a synthetic fixture.
  twilightSky: { dawn: 0xc3b0c6, dusk: 0xd49a94 },
  fogRange: {
    sunny: { near: 0.2, far: 2.6 },
    cloudy: { near: 0.0, far: 1.7 },
    rain: { near: -0.2, far: 1.15 },
    fog: { near: -0.6, far: 0.6 },
  },
  sunIntensity: { sunny: 3.2, cloudy: 2, rain: 1.2, fog: 0.85 },
  weatherWeights: { sunny: 0.55, cloudy: 0.25, rain: 0.12, fog: 0.08 },
}

function makeState(overrides: Partial<WeatherState> = {}): WeatherState {
  return {
    baseWeather: 'sunny',
    previousWeather: 'sunny',
    transitionProgress: 1,
    windLevel: 'calm',
    season: 'spring',
    daylight: 1,
    dayFraction: 0.5,
    clockDayFraction: 0.5,
    pinnedTimeOfDay: null,
    rainbowActive: false,
    rainbowRemainingSeconds: 0,
    ...overrides,
  }
}

/** Sydney's rig: viewHeight 76, camera (74,70,74) looking at the origin. */
function makeCamera(zoom = 1): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-50, 50, 38, -38, 0.1, 400)
  camera.position.set(74, 70, 74)
  camera.zoom = zoom
  return camera
}

function makeRenderer(): THREE.WebGLRenderer {
  return { toneMappingExposure: 1 } as THREE.WebGLRenderer
}

function build(): { renderer: EnvironmentRenderer; scene: THREE.Scene } {
  const scene = new THREE.Scene()
  const environmentRenderer = new EnvironmentRenderer(
    scene,
    makeRenderer(),
    new THREE.HemisphereLight(),
    new THREE.DirectionalLight(),
    palette,
  )
  return { renderer: environmentRenderer, scene }
}

/** three.js's linear fog is `smoothstep(near, far, depth)` — see `fog_fragment`. */
function fogCoverage(fog: THREE.Fog, depth: number): number {
  const t = Math.min(1, Math.max(0, (depth - fog.near) / (fog.far - fog.near)))
  return t * t * (3 - 2 * t)
}

describe('resolveFogView', () => {
  it('reports the camera-to-target depth and the zoomed screen span', () => {
    const view = resolveFogView(makeCamera(), new THREE.Vector3())
    expect(view.depth).toBeCloseTo(125.9, 1)
    expect(view.span).toBeCloseTo(76, 5)
  })

  it('widens the span as the orthographic camera zooms out', () => {
    // OrbitControls never dollies an orthographic camera, so depth must not move.
    const zoomedOut = resolveFogView(makeCamera(0.5), new THREE.Vector3())
    expect(zoomedOut.depth).toBeCloseTo(125.9, 1)
    expect(zoomedOut.span).toBeCloseTo(152, 5)
  })
})

describe('EnvironmentRenderer fog', () => {
  it('leaves the near half of the frame clear even in the heaviest weather', () => {
    const { renderer, scene } = build()
    renderer.update(makeState({ baseWeather: 'fog', previousWeather: 'fog' }), {
      depth: 125.9,
      span: 76,
    })
    const fog = scene.fog as THREE.Fog
    // The visible ground spans focal depth +/- ~0.7 spans at Sydney's 33.8
    // degree camera pitch. The old FogExp2 densities put 85% fog on the near
    // edge and 99.8% at centre screen, which is the whiteout this replaced.
    expect(fogCoverage(fog, 125.9 - 0.7 * 76)).toBeCloseTo(0, 5)
    expect(fogCoverage(fog, 125.9)).toBeLessThan(0.6)
    expect(fogCoverage(fog, 125.9 + 0.7 * 76)).toBeGreaterThan(0.9)
  })

  it('holds the same on-screen fog gradient when the camera zooms', () => {
    const { renderer, scene } = build()
    const state = makeState({ baseWeather: 'fog', previousWeather: 'fog' })
    const fog = scene.fog as THREE.Fog

    renderer.update(state, { depth: 125.9, span: 76 })
    const atDefaultZoom = fogCoverage(fog, 125.9 + 0.5 * 76)

    renderer.update(state, { depth: 125.9, span: 152 })
    const atZoomedOut = fogCoverage(fog, 125.9 + 0.5 * 152)

    expect(atZoomedOut).toBeCloseTo(atDefaultZoom, 5)
  })

  it('keeps rain visibly hazier than cloudy at the same depth', () => {
    const { renderer, scene } = build()
    const fog = scene.fog as THREE.Fog
    const probe = 125.9 + 0.5 * 76

    renderer.update(makeState({ baseWeather: 'cloudy', previousWeather: 'cloudy' }), {
      depth: 125.9,
      span: 76,
    })
    const cloudy = fogCoverage(fog, probe)

    renderer.update(makeState({ baseWeather: 'rain', previousWeather: 'rain' }), {
      depth: 125.9,
      span: 76,
    })
    const rain = fogCoverage(fog, probe)

    expect(rain).toBeGreaterThan(cloudy + 0.15)
    // Both have to stay well clear of saturation, or the rain particles and the
    // buildings behind them wash out into the sky colour.
    expect(rain).toBeLessThan(0.6)
  })

  it('never produces an inverted or degenerate range', () => {
    const { renderer, scene } = build()
    renderer.update(makeState({ previousWeather: 'fog', transitionProgress: 0.5 }), {
      depth: 1,
      span: 1000,
    })
    const fog = scene.fog as THREE.Fog
    expect(fog.near).toBeGreaterThanOrEqual(0)
    expect(fog.far).toBeGreaterThan(fog.near)
  })

  it('skips the fog solve before the camera has been laid out', () => {
    const { renderer, scene } = build()
    const fog = scene.fog as THREE.Fog
    const before = { near: fog.near, far: fog.far }
    // ParkCameraController constructs at 2 units tall and only sizes itself on
    // the first resize; a solve against that would clamp fog onto the camera.
    renderer.update(makeState(), { depth: 125.9, span: 2 })
    expect(fog.near).toBe(before.near)
    expect(fog.far).toBe(before.far)
  })
})
