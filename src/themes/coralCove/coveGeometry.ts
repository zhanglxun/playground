import * as THREE from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'

export const random = (seed: number): number => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

export function shoreRadius(angle: number): number {
  return 9.2 + 0.7 * Math.sin(angle * 3 + 0.5) + 0.4 * Math.cos(angle * 5 - 1)
}

export const COVE_ISLANDS = [
  { id: 'main', center: [0, 0], scale: Math.sqrt(1.3), rotation: 0 },
  { id: 'secondary', center: [-34, -25], scale: Math.sqrt(1.04), rotation: 0.65 },
] as const
export type CoveIsland = (typeof COVE_ISLANDS)[number]

export function shorePoint(angle: number, island: CoveIsland, offset = 0): [number, number] {
  const radius = shoreRadius(angle) * island.scale + offset
  const x = Math.cos(angle) * radius
  const z = Math.sin(angle) * radius * 0.88
  return [
    island.center[0] + x * Math.cos(island.rotation) - z * Math.sin(island.rotation),
    island.center[1] + x * Math.sin(island.rotation) + z * Math.cos(island.rotation),
  ]
}

export function islandSurfaceHeight(x: number, z: number, island: CoveIsland): number {
  const dx = x - island.center[0],
    dz = z - island.center[1]
  x = (dx * Math.cos(island.rotation) + dz * Math.sin(island.rotation)) / island.scale
  z = (-dx * Math.sin(island.rotation) + dz * Math.cos(island.rotation)) / island.scale
  const r = Math.hypot(x, z / 0.88)
  const edge = shoreRadius(Math.atan2(z / 0.88, x))
  const d = r - edge
  if (d < -3) return 1.35
  if (d < 0) return 1.35 * Math.sin(((-d / 3) * Math.PI) / 2)
  return -Math.min(5.8, d * 0.28 + d * d * 0.012)
}

export function islandHeight(x: number, z: number): number {
  const raw = Math.max(...COVE_ISLANDS.map((island) => islandSurfaceHeight(x, z, island)))
  if (raw >= -0.7) return raw
  // A shared irregular lagoon shelf joins the islands underwater, without moving either shore.
  const t = THREE.MathUtils.clamp((x * -34 + z * -25) / (34 * 34 + 25 * 25), 0, 1)
  const lateral = Math.hypot(x + 34 * t, z + 25 * t)
  const shelf =
    -2.1 -
    3.7 * THREE.MathUtils.smoothstep(lateral, 4, 24) +
    0.18 * Math.sin(x * 0.19 + z * 0.11) * Math.cos(z * 0.23)
  const blended = Math.max(raw, shelf)
  return THREE.MathUtils.lerp(raw, blended, THREE.MathUtils.smoothstep(-raw, 0.7, 1.6))
}

function bushLeafGeometry(): THREE.BufferGeometry {
  const g = leafGeometry(6, false),
    p = g.attributes.position!
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i),
      ridge = i % 3 === 1 ? 0.045 : 0
    p.setY(i, Math.sin(t * Math.PI) * 0.36 - t * t * 0.06 + ridge)
  }
  g.computeVertexNormals()
  return g
}

export function leafGeometry(n = 20, notched = true): THREE.BufferGeometry {
  const p: number[] = [],
    indices: number[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const width = Math.sin(Math.PI * t) * 0.14 * (notched && i % 2 ? 0.73 : 1)
    const y = Math.sin(t * Math.PI) * 0.18 - t * t * 0.28
    p.push(t, y - 0.03, -width, t, y, 0, t, y - 0.03, width)
    if (i < n) {
      const a = i * 3
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

type Placement = {
  matrix: THREE.Matrix4
  color: THREE.Color
  anchor?: readonly [number, number, number]
}
export type Vec3 = readonly [number, number, number]

/** Batches remain inside each editable landmark. All resources belong to this world. */
export class CoveModelContext {
  readonly geometries = new Set<THREE.BufferGeometry>()
  readonly materials = new Set<THREE.Material>()
  readonly textures = new Set<THREE.Texture>()
  readonly box = this.geometry(new THREE.BoxGeometry(1, 1, 1))
  readonly sphere = this.geometry(new THREE.IcosahedronGeometry(1, 1))
  readonly round = this.geometry(new THREE.SphereGeometry(1, 8, 6))
  readonly cylinder = this.geometry(new THREE.CylinderGeometry(0.8, 1, 1, 8))
  readonly tube = this.geometry(new THREE.CylinderGeometry(0.72, 1, 1, 12, 1, true))
  readonly ring = this.geometry(new THREE.TorusGeometry(1, 0.12, 5, 16))
  readonly leaf = this.geometry(leafGeometry(14))
  readonly shrubLeaf = this.geometry(leafGeometry(6, false))
  readonly reefLobe = this.geometry(new THREE.SphereGeometry(1, 5, 4))
  readonly reefRim = this.geometry(new THREE.TorusGeometry(1, 0.1, 4, 12))
  readonly gardenLeaf = this.geometry(bushLeafGeometry())
  readonly rock = this.geometry(
    new ConvexGeometry(
      [
        [-0.8, -0.6, -0.6],
        [0.6, -0.6, -0.8],
        [0.95, -0.5, 0.35],
        [0.4, -0.55, 0.85],
        [-0.7, -0.55, 0.7],
        [-1, -0.1, 0],
        [-0.65, 0.5, -0.5],
        [0.35, 0.85, -0.55],
        [0.72, 0.5, 0.25],
        [0.2, 0.65, 0.6],
        [-0.6, 0.35, 0.5],
      ].map((p) => new THREE.Vector3(...(p as [number, number, number]))),
    ),
  )
  readonly solid = this.material(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.87 }),
  )
  readonly foliage = this.material(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide }),
  )
  readonly glow = this.material(
    new THREE.MeshStandardMaterial({
      color: 0xffe4ae,
      emissive: 0xffbb67,
      emissiveIntensity: 0.75,
      roughness: 0.8,
    }),
  )
  private batches = new Map<
    THREE.Object3D,
    Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; entries: Placement[] }>
  >()
  private groundAnchor: readonly [number, number, number] | undefined
  private groundedBatches: {
    root: THREE.Object3D
    mesh: THREE.InstancedMesh
    entries: Placement[]
    signature: string
  }[] = []

  constructor() {
    this.sphere.computeVertexNormals()
  }

  /** Generate invariant local geometry; projection is identical live and after a layout reload. */
  onGround(x: number, z: number, build: () => void, maximumHeight = Infinity): void {
    const previous = this.groundAnchor
    this.groundAnchor = [x, z, maximumHeight]
    try {
      build()
    } finally {
      this.groundAnchor = previous
    }
  }

  updateGrounding(): void {
    const anchor = new THREE.Vector3(),
      inverse = new THREE.Matrix4(),
      matrix = new THREE.Matrix4()
    for (const batch of this.groundedBatches) {
      batch.root.updateWorldMatrix(true, false)
      const signature = batch.root.matrixWorld.elements.join(',')
      if (signature === batch.signature) continue
      batch.signature = signature
      inverse.copy(batch.root.matrixWorld).invert()
      batch.entries.forEach((entry, i) => {
        matrix.copy(entry.matrix)
        if (entry.anchor) {
          anchor.set(entry.anchor[0], 0, entry.anchor[1]).applyMatrix4(batch.root.matrixWorld)
          const height = islandHeight(anchor.x, anchor.z)
          anchor.y = height + batch.root.position.y
          anchor.applyMatrix4(inverse)
          // Shallow reef patches shrink as a whole around their anchor, instead
          // of coral tips protruding through the water or being sunk into sand.
          const verticalScale = Math.hypot(...batch.root.matrixWorld.elements.slice(4, 7))
          const depthScale = Number.isFinite(entry.anchor[2])
            ? THREE.MathUtils.clamp((-height - 0.12) / (1.5 * verticalScale), 0, 1)
            : 1
          matrix.scale(new THREE.Vector3(depthScale, depthScale, depthScale))
          matrix.elements[12] =
            entry.anchor[0] + (entry.matrix.elements[12]! - entry.anchor[0]) * depthScale
          matrix.elements[13] = entry.matrix.elements[13]! * depthScale + anchor.y
          matrix.elements[14] =
            entry.anchor[1] + (entry.matrix.elements[14]! - entry.anchor[1]) * depthScale
          if (height > entry.anchor[2]) matrix.scale(new THREE.Vector3(0, 0, 0))
        }
        batch.mesh.setMatrixAt(i, matrix)
      })
      batch.mesh.instanceMatrix.needsUpdate = true
      batch.mesh.computeBoundingSphere()
    }
  }

  geometry<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.add(g)
    return g
  }
  material<T extends THREE.Material>(m: T): T {
    this.materials.add(m)
    return m
  }
  add(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    color: number,
    position: Vec3,
    scale: Vec3 = [1, 1, 1],
    rotation: Vec3 = [0, 0, 0],
    material: THREE.Material = this.solid,
  ): void {
    let batches = this.batches.get(parent)
    if (!batches) {
      batches = new Map()
      this.batches.set(parent, batches)
    }
    const key = `${geometry.uuid}:${material.uuid}`
    let batch = batches.get(key)
    if (!batch) {
      batch = { geometry, material, entries: [] }
      batches.set(key, batch)
    }
    batch.entries.push({
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(...position),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
        new THREE.Vector3(...scale),
      ),
      color: new THREE.Color(color),
      anchor: this.groundAnchor,
    })
  }
  beam(parent: THREE.Object3D, start: Vec3, end: Vec3, radius: number, color: number): void {
    const a = new THREE.Vector3(...start),
      b = new THREE.Vector3(...end)
    const d = b.clone().sub(a)
    const e = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()),
    )
    this.add(
      parent,
      this.cylinder,
      color,
      a.add(b).multiplyScalar(0.5).toArray(),
      [radius, d.length(), radius],
      [e.x, e.y, e.z],
    )
  }
  flush(): void {
    for (const [parent, batches] of this.batches)
      for (const batch of batches.values()) {
        const mesh = new THREE.InstancedMesh(batch.geometry, batch.material, batch.entries.length)
        batch.entries.forEach((entry, i) => {
          mesh.setMatrixAt(i, entry.matrix)
          mesh.setColorAt(i, entry.color)
        })
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.computeBoundingSphere()
        parent.add(mesh)
        if (batch.entries.some((entry) => entry.anchor))
          this.groundedBatches.push({ root: parent, mesh, entries: batch.entries, signature: '' })
      }
    this.batches.clear()
    this.updateGrounding()
  }
  dispose(): void {
    this.geometries.forEach((g) => g.dispose())
    this.materials.forEach((m) => m.dispose())
    this.textures.forEach((t) => t.dispose())
    this.batches.clear()
    this.groundedBatches.length = 0
  }
}
