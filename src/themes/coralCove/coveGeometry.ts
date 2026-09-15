import * as THREE from 'three'

export const random = (seed: number): number => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

export function shoreRadius(angle: number): number {
  return 9.2 + 0.7 * Math.sin(angle * 3 + 0.5) + 0.4 * Math.cos(angle * 5 - 1)
}

export function islandHeight(x: number, z: number): number {
  const r = Math.hypot(x, z / 0.88)
  const edge = shoreRadius(Math.atan2(z / 0.88, x))
  const d = r - edge
  if (d < -3) return 1.35
  if (d < 0) return 1.35 * Math.sin(((-d / 3) * Math.PI) / 2)
  return -Math.min(5.8, d * 0.28 + d * d * 0.012)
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

type Placement = { matrix: THREE.Matrix4; color: THREE.Color }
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
  readonly leaf = this.geometry(leafGeometry())
  readonly shrubLeaf = this.geometry(leafGeometry(6, false))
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
      }
    this.batches.clear()
  }
  dispose(): void {
    this.geometries.forEach((g) => g.dispose())
    this.materials.forEach((m) => m.dispose())
    this.textures.forEach((t) => t.dispose())
    this.batches.clear()
  }
}
