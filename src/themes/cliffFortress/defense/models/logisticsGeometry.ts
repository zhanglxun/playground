import * as THREE from 'three'
import { box, paint } from './legacy'
import { merge } from './towers'
import type { UnitModel } from './contract'

export function crate(x: number, y: number, z: number, size = 0.6, color = 0xb68a4d) {
  return merge([
    box(size, size, size, x, y + size / 2, z, color),
    box(size + 0.025, 0.07, size + 0.025, x, y + size * 0.2, z, 0x675337),
    box(size + 0.025, 0.07, size + 0.025, x, y + size * 0.8, z, 0x675337),
  ])
}

/** Ridge runs along x; two substantial sloping roof panels, no texture. */
export function roof(
  length: number,
  width: number,
  x: number,
  y: number,
  z: number,
  color: number,
) {
  const angle = 0.35,
    slope = width / 2 / Math.cos(angle)
  return merge(
    [-1, 1].map((side) =>
      paint(
        new THREE.BoxGeometry(length, 0.12, slope)
          .rotateX(side * angle)
          .translate(x, y - (Math.tan(angle) * width) / 4, z + (side * width) / 4),
        color,
      ),
    ),
  )
}

export function gables(
  length: number,
  width: number,
  x: number,
  baseY: number,
  peakY: number,
  color: number,
) {
  const positions: number[] = []
  for (const side of [-1, 1]) {
    const end = x + (side * length) / 2
    positions.push(end, baseY, (-side * width) / 2, end, peakY, 0, end, baseY, (side * width) / 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return paint(g, color)
}

export function unit(geometry: THREE.BufferGeometry): UnitModel {
  geometry.computeBoundingBox()
  const size = geometry.boundingBox!.getSize(new THREE.Vector3())
  return { geometry, length: size.x, width: size.z, height: size.y }
}

export function radius(
  geometry: THREE.BufferGeometry,
  count = geometry.getAttribute('position').count,
) {
  const p = geometry.getAttribute('position')
  let result = 0
  for (let i = 0; i < count; i++) result = Math.max(result, Math.hypot(p.getX(i), p.getZ(i)))
  return Math.ceil((result - 1e-7) * 1000) / 1000
}
