import * as THREE from 'three'
import reduced from './polyfork/optimized/hanga-roa-fishing-boat-f09534.json'
import { barrel, box, pole } from './legacy'
import { merge } from './towers'
import { skullFlag } from './shipGeometry'
import { bakedGeometry } from './polyfork/geometry'
import source from './polyfork/fishing.json'
import type { BoatModel } from './contract'

/** Hanga Roa Fishing Boat by Polyfork, CC BY 4.0, simplified and armed. */
export function createPolyforkEscort(): BoatModel {
  const flagX = -2,
    flagY = 4.5
  const flag = skullFlag(0.7).translate(flagX, flagY, 0)
  // Re-adapt from the original named meshes, rather than the previous
  // combined low-resolution fishing hull that showed detached bow faces.
  const transform = new THREE.Matrix4().makeTranslation(0, -0.3, 0)
    .multiply(new THREE.Matrix4().makeScale(11.5 / 8.109550952911377, 1.2, 3.4 / 2.3986499309539795))
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))
  const simplifiedParts = Object.values(reduced.meshes).map(mesh => bakedGeometry(mesh, reduced).applyMatrix4(transform))
  const geometry = merge([
    ...simplifiedParts,
    // Keep the fishing-boat silhouette; the bow gun and radar identify its conversion.
    pole(0.055, 0.055, 1.95, flagX, 3.525, 0, 0x515d5b),
    box(0.1, 0.1, 1.4, flagX, 4.15, 0, 0xb2b9ae),
    pole(0.22, 0.28, 0.55, 3.35, 0.9, 0, 0x586859),
    barrel(0.09, 0.14, 1.05, 3.85, 1.27, 0, 0x303a37),
    box(0.25, 0.25, 0.7, 1.5, 0.8, -1.2, 0x303a37),
    box(0.25, 0.25, 0.7, 1.5, 0.8, 1.2, 0x303a37),
    flag,
  ])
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
    guns: [[1.5, 0.8, -1.5], [1.5, 0.8, 1.5]],
    length: 2 * Math.max(Math.abs(b.min.x), Math.abs(b.max.x)),
    width: 2 * Math.max(Math.abs(b.min.z), Math.abs(b.max.z)),
    mast: [flagX, b.max.y + 0.2, 0],
    wakeAnchor: [b.min.x, 0, 0],
  }
}
