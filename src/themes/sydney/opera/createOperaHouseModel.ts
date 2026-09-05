import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export interface OperaHouseModel {
  readonly group: THREE.Group
  /** Release every GPU resource owned by this model, once. */
  dispose(): void
}

export interface OperaHouseModelOptions {
  /** World-space footprint scale; 1 keeps the 50-unit-wide preview size. */
  readonly scale?: number
}

interface ShellSpec {
  /** The two halls run along X; Z separates their paired roof vaults. */
  x: number
  z: number
  length: number
  width: number
  height: number
  direction: 1 | -1
}

// Silhouette approximation of the paired spherical roof segments, not a survey
// model. Each hall grows towards its tall harbour mouth, then turns back with
// a lower opposing shell. Keep daylight between the two parallel hall groups.
const SHELLS: readonly ShellSpec[] = [
  { x: -16, z: 5, length: 6.5, width: 8.4, height: 7, direction: 1 },
  { x: -12, z: 5, length: 9, width: 9, height: 11, direction: 1 },
  { x: -6.5, z: 5, length: 11, width: 9.6, height: 16, direction: 1 },
  { x: 10, z: 5, length: 9, width: 9.6, height: 10.4, direction: -1 },
  { x: -14, z: -5, length: 5.5, width: 6.8, height: 5.8, direction: 1 },
  { x: -10.5, z: -5, length: 7.8, width: 7.4, height: 8.8, direction: 1 },
  { x: -5.5, z: -5, length: 9.4, width: 8, height: 12.6, direction: 1 },
  { x: 9, z: -5, length: 8, width: 8, height: 8.2, direction: -1 },
  // Small, separate Bennelong group at the landward end.
  { x: 14, z: -4.2, length: 4.6, width: 5.4, height: 5.2, direction: 1 },
  { x: 20, z: -4.2, length: 3, width: 5.4, height: 3.6, direction: -1 },
]

const ROOF_BASE = 3.5
const LENGTH_SEGMENTS = 7
const ARCH_SEGMENTS = 8

type Point = readonly [number, number, number]

/** A curved triangular half-shell on either side of a sharp central ridge.
 * The shared foot is a single vertex, avoiding collapsed quads at the tip.
 * Across the vault, a pointed arch gives both the ridge and low springing feet;
 * along it, a quarter-circle gives the characteristic swept sail profile.
 */
function roofPoint(s: ShellSpec, t: number, u: number): Point {
  const angle = t * Math.PI * 0.5
  const spread = Math.sin(angle)
  const arch = Math.cos(Math.abs(u) * Math.PI * 0.5) * (1 - 0.16 * Math.abs(u))
  return [
    s.x + s.direction * s.length * (1 - Math.cos(angle)) * (1 - 0.28 * Math.abs(u)),
    ROOF_BASE + s.height * spread * arch,
    s.z + s.width * 0.5 * spread * u,
  ]
}

function geometry(positions: number[]): THREE.BufferGeometry {
  const result = new THREE.BufferGeometry()
  result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  result.computeVertexNormals()
  return result
}

function buildRoof(s: ShellSpec, roof: number[], glass: number[]): void {
  const triangle = (a: Point, b: Point, c: Point): void => {
    // Outward normals on both directions of vault, no transparent sorting.
    if (s.direction === 1) roof.push(...a, ...b, ...c)
    else roof.push(...a, ...c, ...b)
  }
  for (let i = 0; i < LENGTH_SEGMENTS; i++) {
    for (let j = 0; j < ARCH_SEGMENTS; j++) {
      const u = -1 + (2 * j) / ARCH_SEGMENTS
      const v = -1 + (2 * (j + 1)) / ARCH_SEGMENTS
      const a = roofPoint(s, i / LENGTH_SEGMENTS, u)
      const b = roofPoint(s, (i + 1) / LENGTH_SEGMENTS, u)
      const c = roofPoint(s, (i + 1) / LENGTH_SEGMENTS, v)
      const d = roofPoint(s, i / LENGTH_SEGMENTS, v)
      triangle(a, c, b)
      if (i > 0) triangle(a, d, c)
    }
  }
  // A recessed, opaque bronze curtain wall closes every arch. These eight
  // triangles replace cylinders, mullions, transparency and hidden roof skins.
  const inset = (p: Point): Point => [p[0] - s.direction * 0.16, p[1], p[2]]
  const centre: Point = [s.x + s.direction * (s.length * 0.72 - 0.16), ROOF_BASE, s.z]
  for (let j = 0; j < ARCH_SEGMENTS; j++) {
    const a = inset(roofPoint(s, 1, -1 + (2 * j) / ARCH_SEGMENTS))
    const b = inset(roofPoint(s, 1, -1 + (2 * (j + 1)) / ARCH_SEGMENTS))
    if (s.direction === 1) glass.push(...centre, ...b, ...a)
    else glass.push(...centre, ...a, ...b)
  }
}

export function createOperaHouseModel(options: OperaHouseModelOptions = {}): OperaHouseModel {
  const group = new THREE.Group()
  group.name = 'Sydney Opera House'
  const roof: number[] = []
  const windows: number[] = []
  SHELLS.forEach((shell) => buildRoof(shell, roof, windows))

  // Three merged material batches for the complete prop; no maps or line meshes.
  const shellMaterial = new THREE.MeshStandardMaterial({
    color: 0xf5f0df,
    roughness: 0.72,
    side: THREE.DoubleSide,
  })
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x394b4c,
    roughness: 0.38,
    metalness: 0.25,
    emissive: 0x394b4c,
    emissiveIntensity: 0.2,
    side: THREE.DoubleSide,
  })
  const stoneMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.95,
  })
  const blocks: THREE.BufferGeometry[] = []
  const block = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: number,
  ): void => {
    const indexedBox = new THREE.BoxGeometry(w, h, d)
    const box = indexedBox.toNonIndexed()
    indexedBox.dispose()
    box.deleteAttribute('uv')
    box.translate(x, y, z)
    const tint = new THREE.Color(color)
    const colors: number[] = []
    for (let i = 0; i < box.getAttribute('position').count; i++) colors.push(tint.r, tint.g, tint.b)
    box.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    blocks.push(box)
  }
  block(50, 1, 32, 1, 0.5, 0, 0xb79b76)
  block(43, 1.2, 23, 0.5, 1.6, 0, 0xc5aa84)
  block(39, 1.3, 20, 0, 2.85, 0, 0xcdb28c)
  // Broad landward steps stay within the original esplanade footprint.
  for (let i = 0; i < 5; i++) {
    block(29, 0.5, 1.1, 0, 3.25 - i * 0.5, 10.55 + i * 1.1, 0xcdb28c)
  }
  const podiumGeometry = mergeGeometries(blocks)!
  blocks.forEach((part) => part.dispose())
  const podium = new THREE.Mesh(podiumGeometry, stoneMaterial)
  const shells = new THREE.Mesh(geometry(roof), shellMaterial)
  const glass = new THREE.Mesh(geometry(windows), glassMaterial)
  podium.name = 'Opera Podium'
  shells.name = 'Opera Shells'
  glass.name = 'Opera Glass Walls'
  for (const mesh of [podium, shells, glass]) {
    mesh.castShadow = true
    // Thin, coarse roof panels self-shadow poorly at the game shadow-map scale.
    // Their facet normals provide shading; only the podium receives shadows.
    mesh.receiveShadow = mesh === podium
    group.add(mesh)
  }
  group.scale.setScalar(options.scale ?? 1)
  group.userData.sculptRuntime = {
    nodes: { podium, shells, glass },
    materials: { glass: glassMaterial },
  }

  let disposed = false
  return {
    group,
    dispose() {
      if (disposed) return
      disposed = true
      for (const mesh of [podium, shells, glass]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      group.removeFromParent()
      group.clear()
    },
  }
}
