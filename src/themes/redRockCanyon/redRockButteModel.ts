import * as THREE from 'three'

export interface ButteProfile {
  /** Upper footprint relative to the talus. */
  crownX?: number
  crownZ?: number
  offsetX?: number
  offsetZ?: number
  rotation?: number
  mesa?: boolean
}

/** Deterministic eroded sandstone: unequal beds, vertical flutes and a broken cap.
 * Elliptical footprints bound every ring; gameplay occupancy stays separate.
 */
export function createRedRockButteGeometry(
  radiusX: number,
  radiusZ: number,
  height: number,
  seed = 1,
  options: ButteProfile = {},
): THREE.BufferGeometry {
  const sides = 48
  const levels = [0, 0.045, 0.14, 0.25, 0.34, 0.4, 0.61, 0.82, 0.95, 1]
  const rings: THREE.Vector3[][] = []
  for (const elevation of levels) {
    const blend = Math.min(1, elevation / 0.4)
    const skirt = Math.pow(1 - blend, 1.6)
    const crownX = options.crownX ?? 0.48
    const crownZ = options.crownZ ?? 0.48
    const widthX = crownX + (1 - crownX) * skirt
    const widthZ = crownZ + (1 - crownZ) * skirt
    const angleOffset = (options.rotation ?? 0) * blend
    const ring: THREE.Vector3[] = []
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2
      const flute = 0.9 + 0.055 * Math.sin(angle * 11 + seed) + 0.035 * Math.sin(angle * 7 - seed)
      const shoulder = elevation > 0.4 ? 1 - (elevation - 0.4) * 0.12 : 1
      const crown =
        elevation > 0.82 ? (elevation - 0.82) * 0.03 * (1 + Math.sin(angle * 5 + seed)) : 0
      const x = Math.cos(angle) * radiusX * widthX * flute * shoulder
      const z = Math.sin(angle) * radiusZ * widthZ * flute * shoulder
      ring.push(
        new THREE.Vector3(
          x * Math.cos(angleOffset) - z * Math.sin(angleOffset) + (options.offsetX ?? 0) * blend,
          height * (elevation - crown),
          x * Math.sin(angleOffset) + z * Math.cos(angleOffset) + (options.offsetZ ?? 0) * blend,
        ),
      )
    }
    rings.push(ring)
  }
  const positions: number[] = [],
    colors: number[] = []
  const color = new THREE.Color()
  const palette = options.mesa
    ? [0x978b8d, 0x9e9292, 0xa49593, 0xac9d98, 0xaa9895, 0xb09e99, 0xb7a8a1, 0xc1b1aa, 0xcab9b1]
    : [0xbd856c, 0xc18b70, 0xc08265, 0xbf7354, 0xba6247, 0xc26c4e, 0xc77653, 0xcc7d59, 0xd18c67]
  function triangle(
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    band: number,
    sector: number,
  ) {
    color.setHex(palette[band]!)
    // Vertical mineral streaks remain coherent through multiple beds.
    color.multiplyScalar(0.94 + 0.065 * (0.5 + 0.5 * Math.sin(sector * 1.9 + seed)))
    for (const p of [a, b, c]) {
      positions.push(p.x, p.y, p.z)
      colors.push(color.r, color.g, color.b)
    }
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      const a = rings[r]![i]!,
        b = rings[r]![j]!,
        c = rings[r + 1]![j]!,
        d = rings[r + 1]![i]!
      triangle(a, d, c, r, i)
      triangle(a, c, b, r, i)
    }
  }
  const top = rings[rings.length - 1]!
  // Keep the crown as one quiet plane. Its broken outline carries the silhouette;
  // per-sector colour on the cap would read as an artificial radial star.
  top.forEach((point) => (point.y = height))
  const topY = top.reduce((sum, p) => sum + p.y, 0) / top.length
  const center = new THREE.Vector3(options.offsetX ?? 0, topY, options.offsetZ ?? 0)
  for (let i = 0; i < sides; i++) triangle(center, top[(i + 1) % sides]!, top[i]!, 8, 0)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
