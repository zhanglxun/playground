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
      if (!object.userData.isLampBulb) return
      const material = object.material as THREE.MeshStandardMaterial
      if (!this.bulbs.some((bulb) => bulb.material === material)) {
        this.bulbs.push({ material, nightIntensity: material.emissiveIntensity })
      }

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
    const glow = 1 - Math.min(1, Math.max(0, daylight))
    for (const bulb of this.bulbs) {
      bulb.material.emissiveIntensity = bulb.nightIntensity * glow
    }
    if (this.glowPoints) {
      ;(this.glowPoints.material as THREE.PointsMaterial).opacity = glow * 0.85
    }
  }

  dispose(): void {
    for (const bulb of this.bulbs) {
      bulb.material.emissiveIntensity = bulb.nightIntensity
    }
    if (this.glowPoints) {
      this.scene.remove(this.glowPoints)
      this.glowPoints.geometry.dispose()
      ;(this.glowPoints.material as THREE.PointsMaterial).dispose()
      this.glowPoints = null
    }
    this.bulbs.length = 0
  }
}
