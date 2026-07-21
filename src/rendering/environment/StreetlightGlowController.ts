import * as THREE from 'three'

interface TrackedBulb {
  material: THREE.MeshStandardMaterial
  nightIntensity: number
}

export class StreetlightGlowController {
  private readonly bulbs: TrackedBulb[] = []

  constructor(scene: THREE.Scene) {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      if (!object.userData.isLampBulb) return
      const material = object.material as THREE.MeshStandardMaterial
      if (this.bulbs.some((bulb) => bulb.material === material)) return
      this.bulbs.push({ material, nightIntensity: material.emissiveIntensity })
    })
  }

  update(daylight: number): void {
    const glow = 1 - Math.min(1, Math.max(0, daylight))
    for (const bulb of this.bulbs) {
      bulb.material.emissiveIntensity = bulb.nightIntensity * glow
    }
  }

  dispose(): void {
    for (const bulb of this.bulbs) {
      bulb.material.emissiveIntensity = bulb.nightIntensity
    }
    this.bulbs.length = 0
  }
}
