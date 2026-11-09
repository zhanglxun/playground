import * as THREE from 'three'
import { box, paint, pole } from './legacy'
import { merge } from './towers'
import type { Point, TierModel } from './contract'

export { box, paint, pole, merge }
export const IRON = 0x35413d
export const STONE = 0x918675
export const CONCRETE = 0x8a9486
export const WOOD = 0x775233
export const BRASS = 0xb39757

/** A five-sided strut, kept here so Cb has no dependency on the separate ship delivery. */
export function beam(a: Point, b: Point, radius: number, colour: number): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a),
    to = new THREE.Vector3(...b),
    direction = to.clone().sub(from)
  const geom = new THREE.CylinderGeometry(radius, radius, direction.length(), 5)
  geom.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()),
  )
  geom.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
  return paint(geom, colour)
}

export function drum(radius: number, height: number, y: number, hex: number, top = radius) {
  return paint(new THREE.CylinderGeometry(top, radius, height, 12).translate(0, y, 0), hex)
}

/** One stepped octagonal emplacement family for the heavy and anti-air chains. */
export function emplacement(
  stage: number,
  air = false,
): { base: THREE.BufferGeometry; headY: number } {
  const radius = 1.52 + stage * 0.17,
    headY = 0.8 + stage * 0.27
  const color = air ? 0x73816b : stage < 2 ? STONE : CONCRETE
  const parts = [
    drum(radius, 0.24, 0.12, color),
    drum(radius - 0.18, 0.12, 0.3, stage < 2 && !air ? WOOD : IRON),
    box(1.7 + stage * 0.15, headY - 0.42, 1.55 + stage * 0.13, 0, (headY + 0.3) / 2, 0, color),
    drum(0.85 + stage * 0.07, 0.13, headY - 0.035, IRON),
  ]
  for (const side of [-1, 1]) {
    parts.push(box(0.28, 0.16, 1.2, side * 1.08, 0.43, 0, stage < 2 && !air ? BRASS : 0xb2b8a5))
    parts.push(beam([side * 1.12, 0.35, -0.62], [side * 0.76, headY - 0.18, -0.62], 0.13, IRON))
  }
  return { base: merge(parts), headY }
}

/** A real hollow muzzle with an annular lip and a recessed black bore, pointing +x. */
export function gunTube(
  length: number,
  radius: number,
  back: number,
  center: Point,
  elevation: number,
  hex: number,
) {
  const axis = new THREE.Vector3(Math.cos(elevation), Math.sin(elevation), 0)
  const shell = new THREE.CylinderGeometry(radius, back, length, 12, 1, true).rotateZ(-Math.PI / 2)
  const lip = new THREE.RingGeometry(radius * 0.67, radius, 12)
    .rotateY(Math.PI / 2)
    .translate(length / 2, 0, 0)
  const bore = new THREE.CircleGeometry(radius * 0.67, 12)
    .rotateY(Math.PI / 2)
    .translate(length / 2 - 0.055, 0, 0)
  const rear = new THREE.CircleGeometry(back, 12).rotateY(-Math.PI / 2).translate(-length / 2, 0, 0)
  const geometry = merge([
    paint(shell, hex),
    paint(lip, hex),
    paint(bore, 0x171e1c),
    paint(rear, hex),
  ])
  geometry.rotateZ(elevation).translate(...center)
  const muzzle = new THREE.Vector3(...center).addScaledVector(axis, length / 2).toArray() as [
    number,
    number,
    number,
  ]
  return { geometry, muzzle, axis: axis.toArray() as [number, number, number] }
}

/** Box launch canisters and projecting missile noses; no modern weapons in ancient tiers. */
export function missileRack(elevation: number, air: boolean) {
  const parts = [drum(0.85, 0.16, 0.08, IRON), box(1.3, 0.45, 1.7, 0, 0.37, 0, 0x566951)]
  const axis = new THREE.Vector3(Math.cos(elevation), Math.sin(elevation), 0)
  const length = air ? 3.8 : 3.2
  const rows = air ? [1.8] : [0.9, 1.5]
  let muzzle: Point = [0, 0, 0]
  for (const y of rows)
    for (const z of [-0.58, 0.58]) {
      const center = new THREE.Vector3(0.18, y, z)
      const canister = box(length, 0.5, 0.5, 0, 0, 0, air ? 0x7c9176 : 0x667a60)
        .rotateZ(elevation)
        .translate(...center.toArray())
      parts.push(canister)
      const opening = box(0.025, 0.4, 0.4, length / 2 + 0.01, 0, 0, 0x242e29)
        .rotateZ(elevation)
        .translate(...center.toArray())
      parts.push(opening)
      const nose = paint(new THREE.ConeGeometry(0.16, 0.42, 8).rotateZ(-Math.PI / 2), 0xd9d8b7)
      nose.rotateZ(elevation).translate(
        ...center
          .clone()
          .addScaledVector(axis, length / 2 + 0.18)
          .toArray(),
      )
      parts.push(nose)
      muzzle = center
        .clone()
        .addScaledVector(axis, length / 2 + 0.39)
        .toArray() as [number, number, number]
      parts.push(beam([-0.5, 0.45, z], [0.05, y, z], 0.13, IRON))
    }
  return { head: merge(parts), muzzle, axis: axis.toArray() }
}

/** Base radius comes from geometry, including braces and corners, rather than a nominal label. */
export function complete(
  base: THREE.BufferGeometry,
  head: THREE.BufferGeometry | null = null,
  headY = 0,
  muzzle: Point | null = null,
): TierModel {
  const positions = base.getAttribute('position')
  let radius = 0
  for (let i = 0; i < positions.count; i++)
    radius = Math.max(radius, Math.hypot(positions.getX(i), positions.getZ(i)))
  return { base, head, headY, muzzle, footprint: Math.ceil((radius - 1e-7) * 1000) / 1000 }
}

export function signalPlinth(radius: number, material: number) {
  return [
    drum(radius, 0.3, 0.15, STONE),
    drum(radius - 0.16, 0.12, 0.36, material),
    drum(radius - 0.3, 0.12, 0.48, BRASS),
  ]
}
