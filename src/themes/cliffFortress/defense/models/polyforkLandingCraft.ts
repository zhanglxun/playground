import * as THREE from 'three'
import source from './polyfork/optimized/infantry-landing-craft-3a45c5.json'
import { bakedGeometry } from './polyfork/geometry'
import { barrel, pole } from './legacy'
import { merge } from './towers'
import type { BoatModel } from './contract'

/** Landing craft with its bow ramp; +Z source converted to the game's +X. */
export function createPolyforkLandingCraft(): BoatModel {
  const parts = Object.values(source.meshes).map((mesh) =>
    bakedGeometry(mesh, source)
      .rotateY(Math.PI / 2)
      .scale(0.54, 0.54, 0.54),
  )
  const bounds = new THREE.Box3()
  for (const part of parts) {
    part.computeBoundingBox()
    bounds.union(part.boundingBox!)
  }
  const center = bounds.getCenter(new THREE.Vector3())
  const lift = -bounds.min.y - 0.22
  for (const part of parts) part.translate(-center.x, lift, -center.z)
  parts.push(
    pole(0.1, 0.14, 0.45, -1.8, 0.75, 0, 0x49564d),
    barrel(0.07, 0.11, 0.6, -1.5, 1.05, 0, 0x303a37),
  )
  const geometry = merge(parts)
  geometry.userData.asset = {
    credit: source.credit,
    license: source.license,
    sourceUrl: source.sourceUrl,
    sha256: source.sha256,
  }
  geometry.computeBoundingBox()
  const b = geometry.boundingBox!
  return {
    geometry,
    length: 2 * Math.max(Math.abs(b.min.x), Math.abs(b.max.x)),
    width: 2 * Math.max(Math.abs(b.min.z), Math.abs(b.max.z)),
    mast: [0, b.max.y + 0.1, 0],
    wakeAnchor: [b.min.x, 0, 0],
    guns: [[-1.2, 1.05, 0]],
  }
}
