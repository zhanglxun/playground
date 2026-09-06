import * as THREE from 'three'
import type { WeatherPalette } from '../../domain/weather/Weather'
import type { PhaseWeights } from '../../domain/weather/dayCycle'

/** Optional screen-space sky for orthographic views; no sphere geometry or extra pass.
 * Clouds are sparse, elongated wisps. The lower stop also supplies the fog hue.
 */
export class GradientSky {
  readonly texture: THREE.DataTexture
  readonly horizon = new THREE.Color()
  private readonly data = new Uint8Array(256 * 128 * 4)
  private key = ''
  constructor(private readonly stops: NonNullable<WeatherPalette['skyGradient']>) {
    this.texture = new THREE.DataTexture(this.data, 256, 128)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter
  }
  update(zenith: THREE.Color, daylight: number, phase: PhaseWeights, clear: number): void {
    this.horizon.setHex(this.stops.night).lerp(new THREE.Color(this.stops.day), daylight)
    this.horizon.lerp(new THREE.Color(this.stops.dawn), phase.dawn * 0.8)
    this.horizon.lerp(new THREE.Color(this.stops.dusk), phase.dusk * 0.85)
    this.horizon.lerp(zenith, 1 - clear)
    const key = [
      Math.round(zenith.r * 80),
      Math.round(zenith.g * 80),
      Math.round(zenith.b * 80),
      Math.round(this.horizon.r * 80),
      Math.round(this.horizon.g * 80),
      Math.round(this.horizon.b * 80),
      Math.round(daylight * 40),
      Math.round(clear * 20),
    ].join(':')
    if (this.key === key) return
    this.key = key
    const top = zenith.clone().convertLinearToSRGB(),
      bottom = this.horizon.clone().convertLinearToSRGB()
    const cloud = new THREE.Color(0xeff1f3)
      .lerp(new THREE.Color(0xcda6b3), phase.dusk * 0.55)
      .convertLinearToSRGB()
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 256; x++) {
        const v = y / 127,
          u = x / 255
        const t = Math.pow(v, 0.7)
        const stripe =
          Math.exp(-Math.pow((v - 0.69 - 0.012 * Math.sin(u * 19)) / 0.014, 2)) +
          0.5 * Math.exp(-Math.pow((v - 0.79 - 0.018 * Math.sin(u * 11 + 2)) / 0.009, 2))
        const gaps = Math.pow(Math.max(0, Math.sin(u * 15 + Math.sin(u * 27))), 2)
        const alpha = Math.min(0.28, stripe * gaps * 0.22) * daylight * clear
        const offset = (x + y * 256) * 4
        for (let c = 0; c < 3; c++) {
          const channel = c === 0 ? 'r' : c === 1 ? 'g' : 'b'
          const base = bottom[channel] + (top[channel] - bottom[channel]) * t
          this.data[offset + c] = Math.round(255 * (base + (cloud[channel] - base) * alpha))
        }
        this.data[offset + 3] = 255
      }
    this.texture.needsUpdate = true
  }
  dispose(): void {
    this.texture.dispose()
  }
}
