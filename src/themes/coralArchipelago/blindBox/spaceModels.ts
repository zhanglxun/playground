import { MeshKit } from './meshKit'
import type { SpaceKind, ToyPalette } from './toyCatalog'

/**
 * 航天系列玩具的参数化模型（规划 1.16.0 R4）：长约 1、y 朝上、底面贴 y = 0。
 * 和别的玩具一样是 `MeshKit` 拼的顶点色低模，几十到一两百面。
 */
const DARK = '#2a2d33'
const WHITE = '#f4f1e6'
const SOLAR = '#2c4f9a'
const METAL = '#b8c0c8'

function rocket(k: MeshKit, p: ToyPalette) {
  k.cylinder([0, 0.43, 0], 0.085, 0.085, 0.7, 10, p.primary)
  k.cylinder([0, 0.3, 0], 0.088, 0.088, 0.12, 10, p.secondary)
  k.cylinder([0, 0.92, 0], 0.01, 0.085, 0.24, 10, p.accent)
  k.cylinder([0, 0.04, 0], 0.07, 0.09, 0.08, 10, DARK)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    k.group([Math.sin(a) * 0.09, 0.17, Math.cos(a) * 0.09], [0, a, 0], () =>
      k.prism([0, 0, 0], [[0, 0], [0.12, -0.02], [0, 0.22]], 0.02, p.trim, [0, Math.PI / 2, 0]),
    )
  }
  k.sphere([0, 0.6, 0.082], [0.03, 0.03, 0.012], '#9bd4df', 3, 6)
}

function heavy(k: MeshKit, p: ToyPalette) {
  k.group([0, 0, 0], [0, 0, 0], () => rocket(k, p), [1.05, 1.05, 1.05])
  for (const s of [-1, 1]) {
    k.cylinder([s * 0.16, 0.28, 0], 0.05, 0.05, 0.5, 8, p.secondary)
    k.cylinder([s * 0.16, 0.57, 0], 0.01, 0.05, 0.1, 8, p.accent)
    k.cylinder([s * 0.16, 0.03, 0], 0.04, 0.05, 0.06, 8, DARK)
  }
}

function satellite(k: MeshKit, p: ToyPalette) {
  k.box([0, 0.45, 0], [0.22, 0.22, 0.22], p.primary)
  k.box([0, 0.45, 0], [0.24, 0.05, 0.24], p.secondary)
  for (const s of [-1, 1]) {
    k.box([s * 0.28, 0.45, 0], [0.34, 0.012, 0.2], SOLAR)
    k.box([s * 0.28, 0.45, 0], [0.34, 0.014, 0.012], METAL)
    k.box([s * 0.135, 0.45, 0], [0.05, 0.015, 0.015], METAL)
  }
  k.cylinder([0, 0.64, 0], 0.07, 0.01, 0.06, 10, WHITE)
  k.cylinder([0, 0.7, 0], 0.006, 0.006, 0.12, 6, METAL)
  k.box([0, 0.28, 0], [0.1, 0.1, 0.1], p.trim)
  k.cylinder([0, 0.04, 0], 0.07, 0.09, 0.08, 10, DARK)
}

function astronaut(k: MeshKit, p: ToyPalette) {
  k.box([0, 0.38, 0], [0.22, 0.26, 0.14], WHITE)
  k.box([0, 0.38, 0.075], [0.08, 0.1, 0.012], p.accent)
  k.box([0, 0.4, -0.1], [0.2, 0.28, 0.08], p.secondary)
  k.sphere([0, 0.62, 0], [0.12, 0.12, 0.12], WHITE, 4, 10)
  k.sphere([0, 0.62, 0.07], [0.085, 0.075, 0.05], '#243b55', 3, 8)
  for (const s of [-1, 1]) {
    k.box([s * 0.15, 0.4, 0], [0.07, 0.24, 0.08], WHITE)
    k.box([s * 0.15, 0.27, 0], [0.075, 0.05, 0.085], p.trim)
    k.box([s * 0.06, 0.15, 0], [0.09, 0.22, 0.1], WHITE)
    k.box([s * 0.06, 0.03, 0.02], [0.1, 0.06, 0.16], DARK)
  }
  k.box([0.1, 0.5, 0.085], [0.05, 0.05, 0.012], p.primary)
}

function rover(k: MeshKit, p: ToyPalette) {
  k.box([0, 0.2, 0], [0.34, 0.1, 0.6], p.primary)
  k.box([0, 0.28, -0.1], [0.28, 0.08, 0.26], p.secondary)
  k.box([0, 0.34, 0.12], [0.2, 0.05, 0.12], '#243b55')
  for (const x of [-0.19, 0.19])
    for (const z of [-0.22, 0, 0.22]) k.cylinder([x, 0.09, z], 0.09, 0.09, 0.07, 10, DARK, { axis: 'x', cap: DARK, bottomCap: true })
  k.cylinder([0.08, 0.5, -0.22], 0.006, 0.006, 0.3, 6, METAL)
  k.cylinder([0.08, 0.66, -0.22], 0.05, 0.01, 0.04, 8, p.accent)
  k.box([-0.08, 0.36, -0.18], [0.12, 0.012, 0.16], SOLAR)
}

function station(k: MeshKit, p: ToyPalette) {
  k.cylinder([0, 0.4, 0], 0.07, 0.07, 0.6, 10, p.primary, { axis: 'x' })
  k.cylinder([0, 0.4, 0], 0.09, 0.09, 0.14, 10, p.secondary, { axis: 'x' })
  k.cylinder([0, 0.4, 0], 0.07, 0.07, 0.5, 10, p.accent, { axis: 'z' })
  k.sphere([0, 0.4, 0], [0.11, 0.11, 0.11], WHITE, 4, 10)
  for (const s of [-1, 1]) {
    k.box([s * 0.4, 0.4, 0], [0.012, 0.3, 0.2], SOLAR)
    k.box([s * 0.4, 0.4, 0.2], [0.012, 0.3, 0.2], SOLAR)
    k.box([s * 0.4, 0.4, -0.2], [0.012, 0.3, 0.2], SOLAR)
    k.cylinder([s * 0.23, 0.4, 0], 0.012, 0.012, 0.12, 6, METAL, { axis: 'x' })
  }
  k.cylinder([0, 0.4, 0.3], 0.06, 0.06, 0.04, 8, p.trim, { axis: 'z' })
  k.cylinder([0, 0.06, 0], 0.08, 0.1, 0.1, 10, DARK)
}

function lander(k: MeshKit, p: ToyPalette) {
  k.cylinder([0, 0.4, 0], 0.17, 0.2, 0.28, 8, p.primary)
  k.cylinder([0, 0.58, 0], 0.12, 0.17, 0.1, 8, p.secondary)
  k.sphere([0, 0.68, 0], [0.1, 0.07, 0.1], WHITE, 3, 8)
  k.sphere([0, 0.45, 0.17], [0.05, 0.05, 0.02], '#9bd4df', 3, 6)
  k.cylinder([0, 0.22, 0], 0.09, 0.07, 0.06, 8, DARK)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    k.group([Math.sin(a) * 0.18, 0.28, Math.cos(a) * 0.18], [0, a, 0], () => {
      k.box([0, -0.12, 0.05], [0.025, 0.28, 0.025], METAL, { rotation: [0.4, 0, 0] })
      k.box([0, -0.25, 0.1], [0.1, 0.02, 0.1], p.accent)
    })
  }
  k.cylinder([0.1, 0.8, -0.06], 0.006, 0.006, 0.14, 6, METAL)
}

const BUILDERS: Record<SpaceKind, (kit: MeshKit, palette: ToyPalette) => void> = {
  rocket,
  heavy,
  satellite,
  astronaut,
  rover,
  station,
  lander,
}

export function buildSpace(kit: MeshKit, kind: SpaceKind, palette: ToyPalette): void {
  BUILDERS[kind](kit, palette)
}
