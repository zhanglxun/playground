import * as THREE from 'three'
import type { Vec3 } from './coveGeometry'
import type { LowPolyModelContext } from '../shared/lowPolyModelContext'

export const LOOKOUT_LAMP: Vec3 = [1.28, 4.6, -0.7]

/** Slender timber lookout; local geometry stays inside its editable landmark. */
export function buildCoveLookout(ctx: LowPolyModelContext, root: THREE.Group) {
  const wood = 0xb77b40,
    trim = 0xe0af69,
    dark = 0x624632
  const box = (color: number, p: Vec3, s: Vec3) => ctx.add(root, ctx.box, color, p, s)
  const brace = (a: Vec3, b: Vec3, radius: number, color: number) => {
    const start = new THREE.Vector3(...a)
    const end = new THREE.Vector3(...b)
    const direction = end.clone().sub(start)
    const rotation = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction.clone().normalize(),
      ),
    )
    const center = start.add(end).multiplyScalar(0.5)
    ctx.add(
      root,
      ctx.box,
      color,
      center.toArray(),
      [radius * 2, direction.length(), radius * 2],
      [rotation.x, rotation.y, rotation.z],
    )
  }
  ctx.onGround(0, 0, () => {
    // Narrow elevated platform, stone footings and open braced stilts.
    for (const x of [-1.05, 1.05])
      for (const z of [-1.05, 1.05]) {
        box(0xb8b49e, [x, 0.18, z], [0.52, 0.36, 0.52])
        box(dark, [x, 1.45, z], [0.18, 2.6, 0.18])
        box(trim, [x, 3.16, z], [0.13, 1.12, 0.13])
      }
    for (let i = 0; i < 10; i++)
      box(i % 3 ? wood : trim, [-1.12 + i * 0.25, 2.64, 0], [0.23, 0.16, 2.48])
    for (const x of [-1.05, 1.05]) {
      brace([x, 0.4, -1], [x, 2.48, 1], 0.07, wood)
      brace([x, 0.4, 1], [x, 2.48, -1], 0.07, wood)
      for (const y of [2.98, 3.62]) box(trim, [x, y, 0], [0.12, 0.12, 2.2])
    }
    for (const y of [2.98, 3.62]) {
      box(trim, [0, y, -1.05], [2.2, 0.12, 0.12])
      for (const x of [-0.85, 0.85]) box(trim, [x, y, 1.05], [0.42, 0.12, 0.12])
    }
    // Steep but individually readable treads leave the landing open.
    for (let i = 0; i < 10; i++) {
      const y = (i + 1) * 0.26,
        z = 3.85 - i * 0.285
      box(0xd4c9ab, [0, y - 0.13, z], [1.18, 0.26, 0.31])
    }
    for (const x of [-0.72, 0.72]) {
      brace([x, 0.13, 3.95], [x, 2.57, 1.15], 0.085, dark)
      brace([x, 0.95, 3.95], [x, 3.39, 1.15], 0.06, trim)
      for (const [y, z] of [
        [0.65, 3.8],
        [1.7, 2.55],
        [2.8, 1.3],
      ])
        box(wood, [x, y!, z!], [0.1, 0.9, 0.1])
    }
    // Brass telescope and tripod, pointing out over the channel.
    for (const [x, z] of [
      [-0.52, 0.3],
      [0.52, 0.3],
      [0, -0.65],
    ])
      ctx.beam(root, [x!, 2.73, z!], [0, 3.75, -0.12], 0.045, dark)
    ctx.beam(root, [0, 3.86, -0.75], [0, 3.98, 0.6], 0.19, 0xd69d45)
    ctx.beam(root, [0, 3.98, 0.59], [0, 3.99, 0.69], 0.215, dark)
    ctx.beam(root, [0, 3.99, 0.695], [0, 4, 0.71], 0.155, 0x183d45)
    // Hanging lantern: exposed amber glass, black frame, short chain and bracket.
    box(wood, [0.9, 4.1, -0.7], [0.13, 3.0, 0.13])
    box(trim, [1.23, 5.48, -0.7], [0.86, 0.12, 0.12])
    ctx.beam(root, [0.9, 5.05, -0.7], [1.53, 5.48, -0.7], 0.035, dark)
    box(dark, [1.28, 5.13, -0.7], [0.035, 0.6, 0.035])
    for (const y of [4.31, 4.88]) box(dark, [1.28, y, -0.7], [0.43, 0.09, 0.43])
    for (const x of [1.1, 1.46])
      for (const z of [-0.88, -0.52]) box(dark, [x, 4.6, z], [0.045, 0.52, 0.045])
    ctx.add(root, ctx.box, 0xffdf97, LOOKOUT_LAMP, [0.29, 0.45, 0.29], [0, 0, 0], ctx.glow)
  })
}
