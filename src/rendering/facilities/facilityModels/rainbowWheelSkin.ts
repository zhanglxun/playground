import * as THREE from 'three'
import type { FacilityModelParts } from './facilityModelTypes'

/** Replace the existing bulb band with six colored instance batches on the moving wheel. */
export function addRainbowWheelSkin(parts: FacilityModelParts, worldWidth: number): void {
  const wheel = parts.group.getObjectByName('Ferris Wheel Animated Root')
  const oldBand = wheel?.getObjectByName('Ferris Wheel Rim Light Band')
  if (!wheel || !oldBand) throw new Error('彩虹夜光需要标准摩天轮灯带挂点')
  oldBand.visible = false
  const radius = worldWidth * 0.375
  const geometry = new THREE.SphereGeometry(radius * 0.035, 6, 4)
  parts.geometries.push(geometry)
  parts.instancedMeshes ??= []
  parts.emissiveAccents ??= []
  for (const [index, color] of [
    0xef7c78, 0xffcc5c, 0x65c7a1, 0x52b9cf, 0xbda3df, 0xf47f9b,
  ].entries()) {
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.06,
      roughness: 0.45,
    })
    parts.materials.push(material)
    parts.emissiveAccents.push({ material, color, day: 0.06, night: 1.8 })
    const batch = new THREE.InstancedMesh(geometry, material, 6)
    batch.name = `Rainbow wheel light band ${index}`
    for (let i = 0; i < 6; i++) {
      const angle = ((index * 3 + (i % 3)) * Math.PI * 2) / 18
      batch.setMatrixAt(
        i,
        new THREE.Matrix4().makeTranslation(
          Math.sin(angle) * radius,
          Math.cos(angle) * radius,
          (i < 3 ? 1 : -1) * radius * 0.065,
        ),
      )
    }
    batch.computeBoundingBox()
    batch.computeBoundingSphere()
    batch.castShadow = false
    wheel.add(batch)
    parts.instancedMeshes.push(batch)
  }
}
