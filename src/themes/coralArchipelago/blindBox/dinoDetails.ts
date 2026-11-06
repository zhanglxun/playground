import { MeshKit } from './meshKit'
import type { DinoKind, ToyPalette } from './toyCatalog'

const INK = '#252b31'
const IVORY = '#fff5d8'
function eyes(kit: MeshKit, x: number, y: number, z: number, size = 0.022) {
  for (const s of [-1, 1]) {
    kit.sphere([s * x, y, z], [size, size * 1.1, size], IVORY, 4, 8)
    kit.sphere([s * (x + size * 0.6), y, z + size * 0.32], [size * 0.5, size * 0.65, size * 0.5], INK, 4, 8)
  }
}
function toes(kit: MeshKit, spread: number, z: readonly number[], color: string) {
  for (const x of [-spread, spread]) for (const dz of z) for (const offset of [-0.028, 0, 0.028])
    kit.box([x + offset, 0.025, dz + 0.055], [0.022, 0.035, 0.06], color)
}
export function detailDino(kit: MeshKit, kind: DinoKind, p: ToyPalette): void {
  switch (kind) {
    case 'trex':
      eyes(kit, 0.103, 0.7, 0.36)
      for (const x of [-0.075, 0.075]) for (const z of [0.33, 0.39, 0.45]) kit.cylinder([x, 0.565, z], 0, 0.012, 0.045, 5, IVORY)
      toes(kit, 0.1, [-0.04], IVORY)
      break
    case 'triceratops':
      eyes(kit, 0.095, 0.37, 0.34)
      toes(kit, 0.13, [-0.18, 0.12], IVORY)
      for (const x of [-0.14, -0.07, 0, 0.07, 0.14]) kit.sphere([x, 0.52, 0.265], [0.025, 0.025, 0.018], p.accent, 3, 6)
      break
    case 'stegosaurus':
      eyes(kit, 0.052, 0.29, 0.42, 0.017)
      toes(kit, 0.11, [-0.16, 0.14], IVORY)
      for (const x of [-0.07, 0.07]) for (const z of [-0.44, -0.51]) kit.cylinder([x, 0.33, z], 0, 0.025, 0.13, 6, p.accent)
      break
    case 'brachiosaurus':
      eyes(kit, 0.052, 0.95, 0.3, 0.017)
      toes(kit, 0.11, [-0.16, 0.1], IVORY)
      for (const z of [-0.18, -0.05, 0.08]) kit.sphere([0.14, 0.42, z], [0.035, 0.025, 0.045], p.secondary, 3, 6)
      break
    case 'pterosaur':
      eyes(kit, 0.04, 0.32, 0.23, 0.015)
      for (const s of [-1, 1]) kit.box([s * 0.23, 0.29, -0.03], [0.32, 0.012, 0.018], p.accent, { rotation: [0, s * 0.35, s * 0.1] })
      break
    case 'raptor':
      eyes(kit, 0.06, 0.58, 0.3, 0.016)
      toes(kit, 0.07, [-0.02], IVORY)
      for (const s of [-1, 1]) kit.cylinder([s * 0.075, 0.08, 0.08], 0, 0.018, 0.1, 5, IVORY)
      break
    case 'ankylosaurus':
      eyes(kit, 0.085, 0.27, 0.39, 0.016)
      toes(kit, 0.14, [-0.16, 0.16], IVORY)
      for (const s of [-1, 1]) for (const z of [-0.2, 0, 0.2]) kit.sphere([s * 0.22, 0.3, z], [0.045, 0.035, 0.04], p.secondary, 3, 6)
      break
    case 'spinosaurus':
      eyes(kit, 0.062, 0.64, 0.36, 0.016)
      toes(kit, 0.09, [-0.04], IVORY)
      for (const z of [-0.18, -0.07, 0.04, 0.15]) kit.box([0, 0.65, z], [0.026, 0.15, 0.025], p.accent)
      break
    case 'parasaurolophus':
      eyes(kit, 0.065, 0.65, 0.35, 0.017)
      toes(kit, 0.1, [-0.04, 0.18], IVORY)
      break
    case 'baby':
      for (const s of [-1, 1]) kit.sphere([s * 0.055, 0.61, 0.197], [0.009, 0.011, 0.006], IVORY, 3, 6)
      for (const s of [-1, 1]) kit.sphere([s * 0.13, 0.33, 0.05], [0.055, 0.07, 0.045], p.primary, 4, 8)
  }
}
