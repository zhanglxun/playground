import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Platform dimensions, also used by navigation and the fishing ring. */
export const RIG_SPOT_RING = 13.5
export const RIG_HALF_X = 6
export const RIG_HALF_Z = 5
export const RIG_BOAT_CLEARANCE = 2.3

export function rigBlocks(site: { x: number; z: number }, x: number, z: number): boolean {
  return (
    Math.abs(x - site.x) < RIG_HALF_X + RIG_BOAT_CLEARANCE &&
    Math.abs(z - site.z) < RIG_HALF_Z + RIG_BOAT_CLEARANCE
  )
}

/** One vertex-coloured mesh: structure, weathering, shell clusters and waterline foam. */
export function rigGeometry(floor: number | ((x: number, z: number) => number)): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  function add(g: THREE.BufferGeometry, color: number) {
    const c = new THREE.Color(color)
    const colors = new Float32Array(g.getAttribute('position').count * 3)
    for (let i = 0; i < colors.length; i += 3) {
      colors[i] = c.r
      colors[i + 1] = c.g
      colors[i + 2] = c.b
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(g)
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    const g = new THREE.BoxGeometry(w, h, d)
    g.translate(x, y, z)
    add(g, color)
  }
  function beam(a: THREE.Vector3, b: THREE.Vector3, width: number, color: number) {
    const delta = b.clone().sub(a)
    const g = new THREE.BoxGeometry(width, delta.length(), width)
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()),
    )
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    add(g, color)
  }
  const steel = 0x765343,
    dark = 0x483d37,
    rust = 0xa45b39,
    moss = 0x52766b
  for (const x of [-RIG_HALF_X, RIG_HALF_X])
    for (const z of [-RIG_HALF_Z, RIG_HALF_Z]) {
      const bottom = Math.min(-3, (typeof floor === 'function' ? floor(x, z) : floor) - 0.3)
      const g = new THREE.CylinderGeometry(0.72, 0.82, 7.5 - bottom, 8)
      g.translate(x, (7.5 + bottom) / 2, z)
      add(g, steel)
      for (let i = 0; i < 15; i++) {
        const a = i * 2.4,
          y = -2.4 + (i % 6) * 0.48
        box(
          x + Math.cos(a) * 0.76,
          y,
          z + Math.sin(a) * 0.76,
          0.32,
          0.2,
          0.32,
          i % 3 ? 0xb4a891 : moss,
        )
      }
      const ring = new THREE.RingGeometry(0.9, 1.13, 12)
      ring.rotateX(-Math.PI / 2)
      ring.translate(x, 0.05, z)
      add(ring, 0xd8e4d7)
    }
  for (const z of [-RIG_HALF_Z, RIG_HALF_Z]) {
    beam(new THREE.Vector3(-6, -2, z), new THREE.Vector3(6, 6, z), 0.3, rust)
    beam(new THREE.Vector3(6, -2, z), new THREE.Vector3(-6, 6, z), 0.3, steel)
  }
  for (const x of [-RIG_HALF_X, RIG_HALF_X]) {
    beam(new THREE.Vector3(x, -2, -5), new THREE.Vector3(x, 6, 5), 0.3, steel)
    beam(new THREE.Vector3(x, -2, 5), new THREE.Vector3(x, 6, -5), 0.3, rust)
  }
  box(0, 7, 0, 15, 0.8, 13, steel)
  box(0, 7.45, 0, 14.6, 0.15, 12.6, 0x6c6d58)
  for (const x of [-7.2, 7.2])
    for (const z of [-6.2, -3, 0, 3, 6.2]) box(x, 8.1, z, 0.16, 1.3, 0.16, dark)
  for (const x of [-7.2, 7.2]) box(x, 8.75, 0, 0.14, 0.14, 12.5, rust)
  for (const z of [-6.2, 6.2]) box(0, 8.75, z, 14.5, 0.14, 0.14, rust)
  box(-2.8, 9, -1, 4.2, 3, 3.8, 0x8b8370)
  box(-2.8, 10.6, -1, 4.6, 0.25, 4.2, rust)
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      beam(
        new THREE.Vector3(x + 2, 7.5, z + 1),
        new THREE.Vector3(x * 0.45 + 2, 15, z * 0.45 + 1),
        0.28,
        steel,
      )
  for (let y = 9; y <= 15; y += 2) {
    box(2, y, 0.4, 2.3, 0.18, 0.18, rust)
    box(2, y, 1.6, 2.3, 0.18, 0.18, rust)
  }
  beam(new THREE.Vector3(2, 15, 1), new THREE.Vector3(10, 12, 1), 0.42, 0xb57836)
  beam(new THREE.Vector3(10, 12, 1), new THREE.Vector3(10, 8.5, 1), 0.1, dark)
  box(2, 16, 1, 0.45, 2, 0.45, rust)
  box(2, 17, 1, 0.7, 0.35, 0.7, 0xe04b3c)
  for (let i = 0; i < 4; i++) {
    const g = new THREE.CylinderGeometry(0.38, 0.38, 0.9, 8)
    g.translate(-5 + i * 0.9, 7.95, 4.5)
    add(g, i % 2 ? rust : 0x55716a)
  }
  const merged = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  if (!merged) throw new Error('rig geometry merge failed')
  return merged
}
