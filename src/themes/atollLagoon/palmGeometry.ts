import * as THREE from 'three'

/**
 * Low-poly coconut trunk in local unit space.  Its base and crown sit at
 * y=-0.5 and y=0.5, so callers can place it around a palm's midpoint before
 * applying the desired height scale.
 */
export function createPalmTrunkGeometry(): THREE.BufferGeometry {
  const sides = 6
  const profile = [
    { y: -0.5, x: 0, radius: 0.38 },
    { y: -0.25, x: 0.012, radius: 0.33 },
    { y: 0, x: 0.035, radius: 0.28 },
    { y: 0.25, x: 0.07, radius: 0.24 },
    { y: 0.5, x: 0.1, radius: 0.19 },
  ]
  const positions: number[] = []
  const indices: number[] = []

  for (const ring of profile) {
    for (let side = 0; side < sides; side += 1) {
      const angle = (side / sides) * Math.PI * 2
      positions.push(ring.x + Math.cos(angle) * ring.radius, ring.y, Math.sin(angle) * ring.radius)
    }
  }

  for (let ring = 0; ring < profile.length - 1; ring += 1) {
    for (let side = 0; side < sides; side += 1) {
      const next = (side + 1) % sides
      const a = ring * sides + side
      const b = ring * sides + next
      const c = (ring + 1) * sides + next
      const d = (ring + 1) * sides + side
      indices.push(a, d, b, b, d, c)
    }
  }

  const bottomCenter = positions.length / 3
  positions.push(profile[0]!.x, -0.5, 0)
  const topCenter = positions.length / 3
  positions.push(profile[profile.length - 1]!.x, 0.5, 0)
  const topRing = (profile.length - 1) * sides
  for (let side = 0; side < sides; side += 1) {
    const next = (side + 1) % sides
    indices.push(bottomCenter, side, next, topCenter, topRing + next, topRing + side)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/**
 * A single folded coconut frond in local unit space.  It starts at the origin
 * and grows along +X; the raised midrib gives it a readable feather-like fold
 * from above.  The surface is intended for a DoubleSide material.
 */
export function createPalmFrondGeometry(): THREE.BufferGeometry {
  const stations = [
    { x: 0, y: 0, left: 0.025, right: 0.025 },
    { x: 0.18, y: 0.13, left: 0.15, right: 0.13 },
    { x: 0.38, y: 0.22, left: 0.22, right: 0.25 },
    { x: 0.56, y: 0.21, left: 0.2, right: 0.17 },
    { x: 0.8, y: 0.04, left: 0.16, right: 0.14 },
    { x: 1, y: -0.21, left: 0, right: 0 },
  ]
  const positions: number[] = []
  const indices: number[] = []

  // Each station has a raised centre vein and two lower edges.  The uneven
  // edge widths are deliberate: they make small bites in the silhouette
  // without spending triangles on individual leaflets.
  for (const station of stations) {
    positions.push(
      station.x,
      station.y,
      0,
      station.x,
      station.y - 0.018,
      -station.left,
      station.x,
      station.y - 0.018,
      station.right,
    )
  }

  for (let segment = 0; segment < stations.length - 2; segment += 1) {
    const start = segment * 3
    const end = (segment + 1) * 3
    const center = start
    const left = start + 1
    const right = start + 2
    const nextCenter = end
    const nextLeft = end + 1
    const nextRight = end + 2
    indices.push(
      center,
      nextLeft,
      left,
      center,
      nextCenter,
      nextLeft,
      center,
      right,
      nextRight,
      center,
      nextRight,
      nextCenter,
    )
  }

  // Finish in a point: two triangles keep the taper clean and avoid degenerate
  // quads at the drooping tip.
  const finalStart = (stations.length - 2) * 3
  const tip = (stations.length - 1) * 3
  indices.push(finalStart, tip, finalStart + 1, finalStart, finalStart + 2, tip)

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
