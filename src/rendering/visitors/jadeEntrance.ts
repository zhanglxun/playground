import * as THREE from 'three'
import { LowPolyModelContext, type Vec3 } from '../../themes/shared/lowPolyModelContext'

/** A taller island portal; its feet stay within the original entrance cell. */
export function buildJadeEntrance(root: THREE.Group): LowPolyModelContext {
  const ctx = new LowPolyModelContext(() => 0)
  const box = (color: number, p: Vec3, s: Vec3, r: Vec3 = [0, 0, 0]) =>
    ctx.add(root, ctx.box, color, p, s, r)
  const wood = 0xb18b58,
    dark = 0x6d583e,
    stone = 0xcfcdb3
  for (const side of [-1, 1]) {
    const x = side * 0.86
    box(stone, [x, 0.24, 0], [0.28, 0.48, 0.48])
    box(wood, [x, 1.78, 0], [0.26, 2.66, 0.3])
    box(dark, [x, 0.56, 0], [0.28, 0.13, 0.34])
    box(dark, [x, 2.76, 0], [0.28, 0.13, 0.34])
    ctx.beam(root, [x, 2.44, 0], [side * 0.37, 3.0, 0], 0.07, wood)
    // Fine longitudinal timber strips and pegged joints remain legible nearby.
    for (const offset of [-0.065, 0.045])
      box(0xc5a473, [x + offset, 1.75, 0.154], [0.018, 2.12, 0.012])
    box(dark, [x, 2.9, 0.19], [0.085, 0.085, 0.04])
  }
  box(dark, [0, 3.01, 0], [2.95, 0.22, 0.47])
  box(wood, [0, 3.16, 0], [3.2, 0.12, 0.64])
  // Long eaves, green shingles and a peak-shaped ridge echo the island.
  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      const z = side * (0.1 + row * 0.2)
      for (let tile = 0; tile < 12; tile++)
        box(
          [0x527e69, 0x638e77, 0x759883][(tile + row) % 3]!,
          [-1.54 + tile * 0.28, 3.52 - row * 0.12, z],
          [0.3, 0.075, 0.27],
          [side * 0.5, 0, 0],
        )
    }
    box(0xc6ab75, [0, 3.24, side * 0.56], [3.5, 0.11, 0.13])
  }
  box(0xd0b77d, [0, 3.58, 0], [3.5, 0.11, 0.15])
  for (const side of [-1, 1]) box(0x365f52, [0, 2.82, side * 0.31], [1.25, 0.5, 0.1])
  // Cream mountain inlay on both faces: recognisable from either approach.
  const peak = ctx.geometry(new THREE.ConeGeometry(0.22, 0.32, 3))
  for (const side of [-1, 1]) {
    ctx.add(root, peak, 0xe9d9aa, [-0.09, 2.9, side * 0.38], [1, 1, 0.18])
    ctx.add(root, peak, 0xd0b77d, [0.17, 2.84, side * 0.38], [0.65, 0.65, 0.18])
  }
  root.name = 'Park Visitor Entrance · 翡翠山海门'
  ctx.flush()
  return ctx
}
