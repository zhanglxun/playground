import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Common envelope for future parade skins; independent of road width and gate footprint. */
export const PARADE_VEHICLE = { width: 3.6, length: 8, height: 5.2 } as const

/** Original flower-fairy stage, authored directly in world units, forward = +Z.
 * Vertex colour retains the flower palette without a material/draw for every colour. */
export function createFlowerFairyFloat() {
  const group = new THREE.Group()
  const surfaces: THREE.BufferGeometry[] = []
  const lights: THREE.BufferGeometry[] = []
  const ivory = 0xffedcd,
    coral = 0xef927f,
    pink = 0xf68bbb,
    green = 0x438c57,
    leaf = 0x83b868,
    blue = 0x83ced0,
    gold = 0xe8bd65,
    lilac = 0xc5a1dd
  const stamp = (
    geometry: THREE.BufferGeometry,
    color: number,
    p: number[],
    s = [1, 1, 1],
    rotation = [0, 0, 0],
    glow = false,
  ) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    geometry.dispose()
    g.deleteAttribute('uv')
    if (geometry.type === 'IcosahedronGeometry') {
      const pos = g.getAttribute('position'),
        normal = g.getAttribute('normal')
      for (let i = 0; i < pos.count; i++) {
        const n = new THREE.Vector3().fromBufferAttribute(pos, i).normalize()
        normal.setXYZ(i, n.x, n.y, n.z)
      }
    }
    const c = new THREE.Color(color)
    const count = g.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) c.toArray(colors, i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...p),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
        new THREE.Vector3(...s),
      ),
    )
    ;(glow ? lights : surfaces).push(g)
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: number) =>
    stamp(new THREE.BoxGeometry(w, h, d), c, [x, y, z])
  const oval = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    turn = 0,
  ) => stamp(new THREE.IcosahedronGeometry(1, 0), c, [x, y, z], [w, h, d], [0, turn, 0])
  const stem = (points: number[][], r: number, c: number) =>
    stamp(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
        12,
        r,
        4,
        false,
      ),
      c,
      [0, 0, 0],
    )
  // Petals are broad pointed leaves with real silhouette, not sphere piles.
  const flower = (x: number, y: number, z: number, r: number, c: number, facing = 0, yaw = 0) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(facing, yaw, 0))
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      const v = new THREE.Vector3(
        Math.cos(a) * r * 0.58,
        Math.sin(a) * r * 0.58,
        0,
      ).applyQuaternion(q)
      stamp(
        new THREE.IcosahedronGeometry(1, 0),
        c,
        [x + v.x, y + v.y, z + v.z],
        [r * 0.58, r * 0.32, r * 0.18],
        [facing, yaw, a],
      )
    }
    oval(x, y, z + 0.035, r * 0.26, r * 0.26, r * 0.19, gold)
  }
  // Hidden short wheelbase, full length planted skirt and a rounded forward stage.
  box(0, 0.33, 0, 1.5, 0.42, 1.05, 0x35483d)
  for (const x of [-0.73, 0.73])
    for (const z of [-0.3, 0.3])
      stamp(
        new THREE.CylinderGeometry(0.23, 0.23, 0.14, 10),
        0x35483d,
        [x, 0.24, z],
        [1, 1, 1],
        [0, 0, Math.PI / 2],
      )
  box(0, 0.52, -0.3, 3.1, 0.75, 6.4, green)
  stamp(new THREE.CylinderGeometry(1, 1, 0.28, 20), ivory, [0, 0.95, 2.5], [1.55, 1, 1.2])
  box(0, 0.98, -0.65, 3.12, 0.2, 5.65, gold)
  box(0, 1.11, -0.65, 3, 0.14, 5.55, ivory)
  // Rear salon and open middle arch support a flower-covered upper balcony.
  box(0, 2.15, -2.45, 2.5, 2.05, 1.6, ivory)
  box(0, 2.24, -1.61, 1.65, 1.7, 0.08, blue)
  for (const x of [-1.17, 1.17]) {
    for (const z of [-1.5, 0.55]) {
      box(x, 2.05, z, 0.22, 1.9, 0.25, coral)
      box(x, 1.3, z, 0.38, 0.25, 0.4, gold)
      stem(
        [
          [x, 1.32, z + 0.18],
          [x + 0.16, 1.85, z + 0.2],
          [x - 0.1, 2.5, z + 0.16],
          [x, 2.98, z],
        ],
        0.065,
        green,
      )
    }
    stem(
      Array.from({ length: 13 }, (_, i) => [
        x,
        2.68 + Math.sin((i / 12) * Math.PI) * 0.55,
        -1.5 + (i / 12) * 2.05,
      ]),
      0.12,
      ivory,
    )
  }
  box(0, 3.23, -1.5, 2.85, 0.2, 3.2, coral)
  box(0, 3.36, -1.5, 2.95, 0.1, 3.3, gold)
  // Rear raised roof gives a single high point; the front remains an open stage.
  box(0, 3.83, -2.3, 1.9, 0.88, 1.25, blue)
  for (const x of [-0.62, 0, 0.62]) box(x, 3.85, -1.655, 0.32, 0.58, 0.04, ivory)
  for (const side of [-1, 1])
    stamp(
      new THREE.BoxGeometry(1.25, 0.16, 1.7),
      coral,
      [side * 0.5, 4.47, -2.3],
      [1, 1, 1],
      [0, 0, side * -0.32],
    )
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) box(side * 1.24, 3.69, -2.9 + i * 0.52, 0.1, 0.6, 0.1, ivory)
    box(side * 1.24, 4.02, -1.55, 0.12, 0.1, 2.85, gold)
    stem(
      Array.from({ length: 13 }, (_, i) => [
        side * 1.29,
        3.72 - Math.sin((i / 12) * Math.PI * 2) * 0.2,
        -3 + (i / 12) * 2.9,
      ]),
      0.12,
      green,
    )
  }
  // Continuous foliage hides wheels and joins skirt, columns, balcony and roof.
  for (let i = 0; i < 68; i++) {
    const edge = Math.floor(i / 17),
      t = (i % 17) / 16
    const x = edge === 0 ? 1.52 : edge === 1 ? -1.52 : -1.52 + t * 3.04
    const z = edge === 2 ? 3.5 : edge === 3 ? -3.5 : -3.5 + t * 7
    const a = Math.atan2(z, x)
    oval(x, 0.51 + (i % 3) * 0.13, z, 0.26, 0.38, 0.29, i % 2 ? green : leaf, a)
    if (i % 2 === 0)
      flower(
        x * 0.96,
        0.95 + (i % 3) * 0.08,
        z,
        i % 8 === 0 ? 0.36 : 0.17,
        i % 3 ? pink : ivory,
        -0.8,
      )
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 24; i++) {
      const z = -3 + (i / 23) * 3.5,
        y = 3.33 + Math.sin(i * 1.6) * 0.13
      oval(side * 1.35, y, z, 0.22, 0.23, 0.26, i % 2 ? green : leaf)
      flower(
        side * 1.37,
        y + 0.16,
        z,
        i % 5 === 0 ? 0.3 : 0.2,
        i % 3 === 0 ? ivory : pink,
        -0.25,
        (side * Math.PI) / 2,
      )
    }
    for (let i = 0; i < 10; i++) {
      const y = 1.3 + i * 0.18,
        z = 0.5 + Math.sin(i) * 0.1
      oval(side * 1.2, y, z, 0.18, 0.19, 0.15, leaf)
      if (i % 2 === 0) flower(side * 1.21, y, z + 0.12, 0.16, lilac)
    }
  }
  // Front hero blossoms remain readable from the default game camera.
  for (const x of [-1.05, 0.95]) flower(x, 1.33, 3.25, 0.5, coral)
  flower(0, 4.73, -2.3, 0.47, pink)
  for (const x of [-1.15, 1.15])
    for (const z of [-2.9, 0.25])
      stamp(
        new THREE.IcosahedronGeometry(0.09, 0),
        0xffe2a2,
        [x, 4.05, z],
        [1, 1, 1],
        [0, 0, 0],
        true,
      )
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 })
  const glow = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: 0xffcf85,
    emissiveIntensity: 0.35,
  })
  const geometries = [mergeGeometries(surfaces)!, mergeGeometries(lights)!]
  surfaces.forEach((g) => g.dispose())
  lights.forEach((g) => g.dispose())
  geometries.forEach((g, i) => {
    const m = new THREE.Mesh(g, i ? glow : material)
    m.receiveShadow = true
    group.add(m)
  })
  group.userData.paradeChassisBounds = { min: [-0.8, 0.01, -0.53], max: [0.8, 0.54, 0.53] }
  const bounds = new THREE.Box3().setFromObject(group)
  group.userData.paradeCoachBounds = {
    min: [bounds.min.x, 0.15, bounds.min.z],
    max: bounds.max.toArray(),
  }
  return { group, geometries, materials: [material, glow], glow }
}
