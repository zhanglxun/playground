import * as THREE from 'three'

const GLOW_COLOR = 0xffc46b
/**
 * World-space sprite size, not a raw pixel count.
 *
 * The previous implementation batched every lamp into one `THREE.Points`
 * field and relied on `sizeAttenuation` to scale it — which silently does
 * nothing here: three.js's points vertex shader only applies the
 * attenuation term when `isPerspectiveMatrix(projectionMatrix)` is true, and
 * this game's camera is a `THREE.OrthographicCamera` (see
 * `ParkCameraController`). Every glow was rendering as a fixed handful of
 * raw framebuffer pixels no matter how large the size constant got, which is
 * why it stayed invisible in play through more than one attempt to just make
 * the number bigger. `THREE.Sprite.scale` is a real world-space size that
 * three.js resolves correctly under both camera types, so this value reads
 * as "about this many world units across" at any zoom level.
 */
const GLOW_WORLD_SIZE = 3.2
const GLOW_OPACITY = 0.55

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

interface TrackedGlowMaterial {
  material: THREE.MeshStandardMaterial
  nightIntensity: number
}

export class StreetlightGlowController {
  private readonly glowMaterials: TrackedGlowMaterial[] = []
  private readonly glowSprites: THREE.Sprite[] = []
  private readonly glowMaterial: THREE.SpriteMaterial

  constructor(private readonly scene: THREE.Scene) {
    // Real PointLights per lamp tanked framerate (~28fps -> ~5fps with 20+
    // lamps), since every standard-material fragment in the scene has to
    // iterate all active lights. These billboarded glow sprites are cheap by
    // comparison — a small additive-blended quad each, with no effect on the
    // rest of the scene's lighting — and every theme's lamp count so far
    // tops out in the dozens, not the hundreds, so one draw call per glow is
    // an acceptable trade for `Sprite.scale` actually working under this
    // game's orthographic camera (see the note on `GLOW_WORLD_SIZE`).
    //
    // Individual sprites also handle elevated lights correctly (e.g. Paris's
    // tricolour beacon rings partway up the tower mast) — they sit at the
    // light's own world position, not projected onto the ground the way a
    // shared decal field would have to be.
    // `getGlowTexture()` returns null under Vitest's node test environment
    // (no `document`); `map: null` is a valid, harmless SpriteMaterial config
    // there, so sprite creation below never needs to be gated on it.
    this.glowMaterial = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: GLOW_COLOR,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })

    const glowPositions: THREE.Vector3[] = []
    const instanceMatrix = new THREE.Matrix4()
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const isBulb = object.userData.isLampBulb === true
      const isGlowSurface = object.userData.isStreetlightGlowSurface === true
      if (!isBulb && !isGlowSurface) return
      const material = object.material as THREE.MeshStandardMaterial
      if (!this.glowMaterials.some((tracked) => tracked.material === material)) {
        this.glowMaterials.push({ material, nightIntensity: material.emissiveIntensity })
      }

      // The reflector makes the lamp head legible, but only bulbs contribute
      // billboarded halos. Otherwise every small emissive surface would create
      // a duplicate glow at the same streetlight.
      if (!isBulb) return

      // Batched lamp fields (a whole promenade of torches or festoon bulbs in
      // one InstancedMesh) must contribute one glow per instance — taking the
      // object's world position would collapse them all onto the batch origin.
      if (object instanceof THREE.InstancedMesh) {
        object.updateWorldMatrix(true, false)
        for (let index = 0; index < object.count; index += 1) {
          object.getMatrixAt(index, instanceMatrix)
          instanceMatrix.premultiply(object.matrixWorld)
          glowPositions.push(new THREE.Vector3().setFromMatrixPosition(instanceMatrix))
        }
        return
      }

      glowPositions.push(object.getWorldPosition(new THREE.Vector3()))
    })

    for (const position of glowPositions) {
      const sprite = new THREE.Sprite(this.glowMaterial)
      sprite.position.copy(position)
      sprite.scale.set(GLOW_WORLD_SIZE, GLOW_WORLD_SIZE, 1)
      scene.add(sprite)
      this.glowSprites.push(sprite)
    }
  }

  update(daylight: number): void {
    const clampedDaylight = Math.min(1, Math.max(0, daylight))
    // Hold a convincing warm glow through twilight, then fade it gently as the
    // sky reaches full daylight. This keeps the promenade from appearing to
    // blink on/off during weather-driven daylight transitions.
    const glow = 1 - THREE.MathUtils.smoothstep(clampedDaylight, 0.18, 0.82)
    for (const tracked of this.glowMaterials) {
      tracked.material.emissiveIntensity = tracked.nightIntensity * glow
    }
    this.glowMaterial.opacity = glow * GLOW_OPACITY
  }

  dispose(): void {
    for (const tracked of this.glowMaterials) {
      tracked.material.emissiveIntensity = tracked.nightIntensity
    }
    for (const sprite of this.glowSprites) {
      this.scene.remove(sprite)
    }
    this.glowSprites.length = 0
    this.glowMaterial.dispose()
    this.glowMaterials.length = 0
  }
}
