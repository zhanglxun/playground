import * as THREE from 'three'

const GLOW_COLOR = 0xffc46b
const GLOW_SCALE = 4.8
const GLOW_OPACITY = 0.9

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
  private glowPoints: THREE.Points | null = null

  constructor(private readonly scene: THREE.Scene) {
    // Additive glow sprites (not real THREE.PointLights) — a per-pixel
    // dynamic light for every lamp tanked framerate (~28fps -> ~5fps with
    // 20+ lamps), since every standard-material fragment in the scene has to
    // iterate all active lights. A billboarded glow costs one blended quad.
    //
    // A separate Sprite per lamp still costs one draw call each (transparent
    // objects can't batch), which adds up across a whole promenade of lamps.
    // Every lamp shares the same opacity every frame, so all of them fit in
    // a single THREE.Points draw call instead.
    const positions: number[] = []
    const instanceMatrix = new THREE.Matrix4()
    const worldPosition = new THREE.Vector3()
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
          worldPosition.setFromMatrixPosition(instanceMatrix)
          positions.push(worldPosition.x, worldPosition.y, worldPosition.z)
        }
        return
      }

      object.getWorldPosition(worldPosition)
      positions.push(worldPosition.x, worldPosition.y, worldPosition.z)
    })

    if (positions.length > 0) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      const material = new THREE.PointsMaterial({
        map: getGlowTexture(),
        color: GLOW_COLOR,
        size: GLOW_SCALE,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      this.glowPoints = new THREE.Points(geometry, material)
      scene.add(this.glowPoints)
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
    if (this.glowPoints) {
      ;(this.glowPoints.material as THREE.PointsMaterial).opacity = glow * GLOW_OPACITY
    }
  }

  dispose(): void {
    for (const tracked of this.glowMaterials) {
      tracked.material.emissiveIntensity = tracked.nightIntensity
    }
    if (this.glowPoints) {
      this.scene.remove(this.glowPoints)
      this.glowPoints.geometry.dispose()
      ;(this.glowPoints.material as THREE.PointsMaterial).dispose()
      this.glowPoints = null
    }
    this.glowMaterials.length = 0
  }
}
