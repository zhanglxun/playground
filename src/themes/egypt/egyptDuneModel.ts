import * as THREE from 'three'

export interface DuneProfile {
  windAngle?: number
  elongation?: number
  crestMeander?: number
}

/**
 * A single-valued XZ height field for a broad desert ridge.
 *
 * Earlier versions built offset polar rings. The lee-side offset could fold a
 * high ring across a lower ring, producing black needles even with smooth
 * normals. This regular indexed grid cannot self-intersect: every XZ coordinate
 * owns exactly one height. Squared edge envelopes bring both height and slope
 * to zero, so adjacent ridges can overlap without a visible foot seam.
 */
export function createEgyptDuneGeometry(
  length: number,
  width: number,
  height: number,
  seed = 1,
  options: DuneProfile = {},
): THREE.BufferGeometry {
  const columns = 20
  const rows = 10
  const angle = options.windAngle ?? 0
  const elongation = options.elongation ?? 1
  const meander = options.crestMeander ?? 0.08
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let row = 0; row <= rows; row += 1) {
    const v = row / rows
    const across = v * 2 - 1
    for (let column = 0; column <= columns; column += 1) {
      const u = column / columns
      const along = u * 2 - 1
      const endFade = Math.sin(Math.PI * u) ** 2
      const wanderingCrest = meander * Math.sin(along * Math.PI * 1.35 + seed * 0.73)
      const signedDistance = across - wanderingCrest
      const shoulderWidth = signedDistance < 0 ? 0.72 : 0.46
      const ridge = Math.exp(-((signedDistance / shoulderWidth) ** 2) * 1.45)
      const sideFade = Math.max(0, 1 - across * across) ** 2
      const smallDrift = 1 + 0.035 * Math.sin(along * 5.1 + seed) * sideFade
      const normalizedHeight = Math.min(1, endFade * ridge * sideFade * smallDrift)

      const localX = along * length * elongation
      const localZ = across * width
      const x = localX * Math.cos(angle) - localZ * Math.sin(angle)
      const z = localX * Math.sin(angle) + localZ * Math.cos(angle)
      positions.push(x, normalizedHeight * height, z)
      uvs.push(x / 18, z / 18)
    }
  }

  const stride = columns + 1
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const a = row * stride + column
      const b = a + 1
      const c = a + stride
      const d = c + 1
      indices.push(a, c, d, a, d, b)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
