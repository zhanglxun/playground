import * as THREE from 'three'

const GLOW_COLOR = 0xffd9a0
const GLOW_SCALE = 3.6

let sharedGlowTexture: THREE.Texture | null = null

/** Returns null under Vitest's node test environment, where `document` isn't defined. */
function getGlowTexture(): THREE.Texture | null {
  if (sharedGlowTexture) return sharedGlowTexture
  if (typeof document === 'undefined') return null
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }
  sharedGlowTexture = new THREE.CanvasTexture(canvas)
  return sharedGlowTexture
}

interface TrackedBulb {
  material: THREE.MeshStandardMaterial
  nightIntensity: number
}

export class StreetlightGlowController {
  private readonly bulbs: TrackedBulb[] = []
  private readonly glowSprites: THREE.Sprite[] = []

  constructor(private readonly scene: THREE.Scene) {
    // Additive glow sprites (not real THREE.PointLights) — a per-pixel
    // dynamic light for every lamp tanked framerate (~28fps -> ~5fps with
    // 20+ lamps), since every standard-material fragment in the scene has to
    // iterate all active lights. A billboarded glow costs one blended quad.
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      if (!object.userData.isLampBulb) return
      const material = object.material as THREE.MeshStandardMaterial
      if (!this.bulbs.some((bulb) => bulb.material === material)) {
        this.bulbs.push({ material, nightIntensity: material.emissiveIntensity })
      }

      const spriteMaterial = new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: GLOW_COLOR,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const sprite = new THREE.Sprite(spriteMaterial)
      sprite.scale.setScalar(GLOW_SCALE)
      const worldPosition = new THREE.Vector3()
      object.getWorldPosition(worldPosition)
      sprite.position.copy(worldPosition)
      scene.add(sprite)
      this.glowSprites.push(sprite)
    })
  }

  update(daylight: number): void {
    const glow = 1 - Math.min(1, Math.max(0, daylight))
    for (const bulb of this.bulbs) {
      bulb.material.emissiveIntensity = bulb.nightIntensity * glow
    }
    for (const sprite of this.glowSprites) {
      ;(sprite.material as THREE.SpriteMaterial).opacity = glow * 0.85
    }
  }

  dispose(): void {
    for (const bulb of this.bulbs) {
      bulb.material.emissiveIntensity = bulb.nightIntensity
    }
    for (const sprite of this.glowSprites) {
      this.scene.remove(sprite)
      ;(sprite.material as THREE.SpriteMaterial).dispose()
    }
    this.bulbs.length = 0
    this.glowSprites.length = 0
  }
}
