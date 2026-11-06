import * as THREE from 'three'
import { MeshKit, type V3 } from './meshKit'
import type { DinoKind, ToyPalette } from './toyCatalog'

// 玩具始终 +z 朝前、y 朝上；身体与附肢有重叠连接，图鉴旋转时没有悬空零件。
const DARK = '#293538'
const CREAM = '#f6edcf'
const SHELL = '#f5eddc'
const shade = (color: string, amount: number) => `#${new THREE.Color(color).lerp(new THREE.Color(amount > 0 ? '#ffffff' : '#26352e'), Math.abs(amount)).getHexString()}`

function blob(k: MeshKit, center: V3, radius: V3, color: string, rotation: V3 = [0, 0, 0]) {
  const size = Math.max(...radius)
  const [rings, segments] = size < 0.04 ? [3, 6] : size < 0.1 ? [4, 8] : [6, 12]
  k.sphere(center, radius, color, rings, segments, rotation)
}
function eyes(k: MeshKit, x: number, y: number, z: number, r = 0.025) {
  for (const s of [-1, 1]) {
    blob(k, [s * x, y, z], [r, r, r * 0.9], CREAM)
    blob(k, [s * (x + r * 0.64), y, z + r * 0.2], [r * 0.48, r * 0.62, r * 0.5], DARK)
    k.sphere([s * (x + r * 1.03), y + r * 0.23, z + r * 0.4], [r * 0.16, r * 0.18, r * 0.13], '#ffffff', 3, 6)
  }
}
function tail(k: MeshKit, z: number, y: number, length: number, root: number, color: string) {
  // 沿 -z 渐细，尾根伸入身体。
  k.cylinder([0, y, z], root, 0.009, length, 10, color, { axis: 'z', cap: null })
}
function leg(k: MeshKit, x: number, z: number, height: number, thick: number, color: string, toeColor = CREAM) {
  blob(k, [x, height * 0.72, z], [thick * 0.64, height * 0.37, thick * 0.67], color)
  k.cylinder([x, height * 0.31, z], thick * 0.48, thick * 0.43, height * 0.57, 8, color, { cap: null })
  blob(k, [x, 0.045, z + thick * 0.35], [thick * 0.58, 0.045, thick * 0.9], color)
  for (const offset of [-0.35, 0, 0.35])
    blob(k, [x + thick * offset, 0.024, z + thick * 1.08], [0.012, 0.016, 0.025], toeColor)
}
function legs(k: MeshKit, spread: number, front: number, rear: number, height: number, thick: number, color: string) {
  for (const s of [-1, 1]) for (const z of [front, rear]) leg(k, s * spread, z, height, thick, color)
}
function pattern(k: MeshKit, p: ToyPalette, z: readonly number[], x: number, y: number, size = 0.025) {
  for (const side of [-1, 1]) for (const dz of z)
    blob(k, [side * x, y, dz], [size * 0.36, size, size * 1.35], shade(p.secondary, 0.1))
}
function snout(k: MeshKit, x: number, y: number, z: number, size: V3, p: ToyPalette) {
  blob(k, [x, y, z], size, p.primary)
  blob(k, [x, y - size[1] * 0.58, z + size[2] * 0.12], [size[0] * 0.9, size[1] * 0.37, size[2] * 0.88], p.secondary)
  for (const side of [-1, 1]) blob(k, [side * size[0] * 0.8, y + size[1] * 0.17, z + size[2] * 0.56], [0.009, 0.009, 0.009], DARK)
}
function theropodLegs(k: MeshKit, spread: number, z: number, height: number, color: string) {
  for (const s of [-1, 1]) {
    blob(k, [s * spread, height * 0.82, z - 0.035], [0.085, 0.12, 0.105], color)
    leg(k, s * spread, z + 0.015, height, 0.1, color)
  }
}
function teeth(k: MeshKit, width: number, y: number, zs: readonly number[]) {
  for (const side of [-1, 1]) for (const z of zs)
    k.cylinder([side * width, y, z], 0.012, 0, 0.035, 5, CREAM, { cap: null })
}

const BUILDERS: Record<DinoKind, (k: MeshKit, p: ToyPalette) => void> = {
  trex(k, p) {
    blob(k, [0, 0.39, -0.03], [0.17, 0.19, 0.28], p.primary, [-0.16, 0, 0])
    blob(k, [0, 0.37, 0.1], [0.135, 0.13, 0.18], p.secondary)
    blob(k, [0, 0.51, 0.17], [0.11, 0.14, 0.16], p.primary)
    snout(k, 0, 0.62, 0.34, [0.13, 0.105, 0.205], p)
    eyes(k, 0.11, 0.68, 0.3)
    teeth(k, 0.115, 0.574, [0.31, 0.38, 0.45])
    tail(k, -0.38, 0.4, 0.42, 0.12, p.primary)
    theropodLegs(k, 0.115, -0.04, 0.28, p.primary)
    for (const s of [-1, 1]) {
      blob(k, [s * 0.15, 0.45, 0.16], [0.035, 0.04, 0.075], p.primary)
      blob(k, [s * 0.16, 0.42, 0.22], [0.026, 0.025, 0.045], p.primary)
      for (const x of [-0.012, 0.012]) blob(k, [s * 0.16 + x, 0.41, 0.26], [0.009, 0.012, 0.022], CREAM)
    }
    pattern(k, p, [-0.18, -0.08, 0.02], 0.153, 0.46, 0.022)
  },
  triceratops(k, p) {
    blob(k, [0, 0.3, -0.06], [0.21, 0.16, 0.3], p.primary)
    legs(k, 0.13, 0.12, -0.2, 0.2, 0.11, p.primary)
    tail(k, -0.38, 0.3, 0.26, 0.075, p.primary)
    // 颈盾与头部相交，侧面有一圈凸起；两根眉角和鼻角朝前。
    blob(k, [0, 0.4, 0.22], [0.22, 0.2, 0.055], p.secondary)
    for (const x of [-0.16, -0.08, 0, 0.08, 0.16]) blob(k, [x, 0.555 - Math.abs(x) * 0.4, 0.24], [0.025, 0.025, 0.025], p.accent)
    snout(k, 0, 0.32, 0.35, [0.135, 0.105, 0.15], p)
    eyes(k, 0.12, 0.38, 0.32, 0.019)
    for (const x of [-0.08, 0.08]) k.cylinder([x, 0.44, 0.41], 0, 0.026, 0.16, 8, p.accent, { axis: 'z', cap: null })
    k.cylinder([0, 0.33, 0.51], 0, 0.021, 0.1, 8, p.accent, { axis: 'z', cap: null })
    pattern(k, p, [-0.18, 0, 0.14], 0.183, 0.33, 0.02)
  },
  stegosaurus(k, p) {
    blob(k, [0, 0.32, -0.03], [0.18, 0.16, 0.31], p.primary)
    legs(k, 0.115, 0.14, -0.18, 0.2, 0.095, p.primary)
    tail(k, -0.39, 0.3, 0.3, 0.075, p.primary)
    snout(k, 0, 0.27, 0.36, [0.075, 0.06, 0.12], p)
    eyes(k, 0.07, 0.3, 0.36, 0.016)
    for (let i = 0; i < 7; i++) {
      const z = -0.27 + i * 0.095, h = 0.09 + Math.sin((i / 6) * Math.PI) * 0.07
      k.prism([i % 2 ? 0.028 : -0.028, 0.45, z], [[-0.045, 0], [0.045, 0], [0.025, h * 0.7], [0, h], [-0.03, h * 0.7]], 0.035, p.secondary, [0, Math.PI / 2, 0])
    }
    for (const s of [-1, 1]) for (const z of [-0.47, -0.54]) k.group([s * 0.045, 0.32, z], [0, 0, s * -0.5], () => k.cylinder([0, 0.06, 0], 0, 0.022, 0.12, 6, p.accent, { cap: null }))
  },
  brachiosaurus(k, p) {
    blob(k, [0, 0.34, -0.06], [0.175, 0.16, 0.28], p.primary)
    legs(k, 0.105, 0.1, -0.19, 0.25, 0.1, p.primary)
    tail(k, -0.38, 0.31, 0.3, 0.065, p.primary)
    // 倾斜的颈部连接躯干与小头，避免垂直圆柱和悬空头部。
    k.group([0, 0.64, 0.2], [0.22, 0, 0], () => k.cylinder([0, 0, 0], 0.05, 0.095, 0.5, 10, p.primary, { cap: null }))
    snout(k, 0, 0.9, 0.31, [0.075, 0.065, 0.115], p)
    eyes(k, 0.068, 0.93, 0.31, 0.017)
    pattern(k, p, [-0.19, -0.08, 0.03], 0.155, 0.38, 0.027)
  },
  pterosaur(k, p) {
    blob(k, [0, 0.25, 0], [0.075, 0.075, 0.17], p.primary)
    snout(k, 0, 0.29, 0.22, [0.055, 0.05, 0.09], p)
    k.cylinder([0, 0.29, 0.34], 0, 0.035, 0.18, 8, p.accent, { axis: 'z', cap: null })
    k.prism([0, 0.35, 0.14], [[-0.04, 0], [0.07, 0], [-0.045, 0.15]], 0.025, p.secondary, [0, Math.PI / 2, 0])
    eyes(k, 0.052, 0.315, 0.23, 0.014)
    for (const s of [-1, 1]) {
      const a: V3 = [s * 0.055, 0.27, 0.1], b: V3 = [s * 0.49, 0.3, -0.04], c: V3 = [s * 0.24, 0.22, -0.28], d: V3 = [s * 0.045, 0.22, -0.18]
      k.tri(a, b, c, p.secondary); k.tri(a, c, d, p.secondary)
      k.tri(c, b, a, p.secondary); k.tri(d, c, a, p.secondary)
      k.group([s * 0.25, 0.285, 0.035], [0, s * 0.27, s * 0.07], () => k.cylinder([0, 0, 0], 0.014, 0.022, 0.4, 6, p.primary, { axis: 'x', cap: null }))
      leg(k, s * 0.05, -0.05, 0.18, 0.045, p.primary)
    }
  },
  raptor(k, p) {
    blob(k, [0, 0.38, -0.04], [0.115, 0.13, 0.24], p.primary, [-0.15, 0, 0])
    blob(k, [0, 0.46, 0.16], [0.075, 0.11, 0.13], p.primary)
    snout(k, 0, 0.52, 0.29, [0.075, 0.06, 0.16], p)
    eyes(k, 0.07, 0.55, 0.27, 0.017)
    tail(k, -0.34, 0.39, 0.42, 0.075, p.primary)
    theropodLegs(k, 0.075, -0.02, 0.26, p.primary)
    for (const s of [-1, 1]) {
      blob(k, [s * 0.1, 0.39, 0.17], [0.025, 0.03, 0.075], p.primary)
      k.cylinder([s * 0.075, 0.04, 0.1], 0, 0.016, 0.08, 6, p.accent, { cap: null })
    }
    pattern(k, p, [-0.17, -0.08, 0.02, 0.1], 0.105, 0.42, 0.025)
  },
  ankylosaurus(k, p) {
    blob(k, [0, 0.26, -0.03], [0.23, 0.145, 0.3], p.primary)
    legs(k, 0.145, 0.14, -0.18, 0.22, 0.095, p.primary)
    tail(k, -0.39, 0.24, 0.28, 0.065, p.primary)
    blob(k, [0, 0.24, -0.56], [0.085, 0.065, 0.075], p.secondary)
    snout(k, 0, 0.24, 0.33, [0.12, 0.08, 0.12], p)
    eyes(k, 0.115, 0.27, 0.34, 0.016)
    for (const z of [-0.2, -0.1, 0, 0.1, 0.2]) for (const x of [-0.13, 0, 0.13])
      blob(k, [x, 0.37 - Math.abs(x) * 0.3, z], [0.045, 0.035, 0.046], p.secondary)
    for (const s of [-1, 1]) for (const z of [-0.17, 0, 0.17]) blob(k, [s * 0.205, 0.28, z], [0.045, 0.035, 0.05], p.secondary)
  },
  spinosaurus(k, p) {
    blob(k, [0, 0.39, -0.03], [0.15, 0.17, 0.29], p.primary, [-0.12, 0, 0])
    theropodLegs(k, 0.09, -0.04, 0.27, p.primary)
    tail(k, -0.4, 0.39, 0.4, 0.09, p.primary)
    k.prism([0, 0.5, -0.02], [[-0.25, 0], [0.24, 0], [0.14, 0.17], [0.04, 0.25], [-0.15, 0.2]], 0.04, p.secondary, [0, Math.PI / 2, 0])
    blob(k, [0, 0.5, 0.17], [0.07, 0.1, 0.13], p.primary)
    snout(k, 0, 0.55, 0.34, [0.075, 0.06, 0.21], p)
    eyes(k, 0.07, 0.59, 0.29, 0.017)
    teeth(k, 0.068, 0.52, [0.35, 0.42, 0.48])
    for (const s of [-1, 1]) blob(k, [s * 0.1, 0.38, 0.16], [0.03, 0.03, 0.08], p.primary)
  },
  parasaurolophus(k, p) {
    blob(k, [0, 0.37, -0.03], [0.15, 0.16, 0.28], p.primary, [-0.12, 0, 0])
    legs(k, 0.09, 0.13, -0.15, 0.24, 0.075, p.primary)
    tail(k, -0.38, 0.37, 0.34, 0.085, p.primary)
    blob(k, [0, 0.49, 0.19], [0.075, 0.12, 0.12], p.primary)
    snout(k, 0, 0.58, 0.31, [0.075, 0.07, 0.13], p)
    // 长冠从头顶向后弯，连接头部。
    k.group([0, 0.69, 0.19], [0.6, 0, 0], () => k.cylinder([0, 0, 0], 0.018, 0.04, 0.3, 8, p.secondary, { cap: null }))
    eyes(k, 0.07, 0.62, 0.32, 0.017)
    pattern(k, p, [-0.18, -0.07, 0.04], 0.135, 0.42, 0.022)
  },
  baby(k, p) {
    blob(k, [0, 0.14, 0], [0.23, 0.14, 0.23], SHELL)
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI * 2 / 10
      k.prism([Math.sin(a) * 0.19, 0.25, Math.cos(a) * 0.19], [[-0.045, 0], [0.045, 0], [0, 0.075]], 0.025, SHELL, [0, a, 0])
    }
    blob(k, [0, 0.36, 0], [0.13, 0.14, 0.12], p.primary)
    blob(k, [0, 0.54, 0.06], [0.13, 0.12, 0.13], p.primary)
    blob(k, [0, 0.5, 0.16], [0.085, 0.05, 0.07], p.secondary)
    eyes(k, 0.1, 0.57, 0.13, 0.026)
    for (const s of [-1, 1]) blob(k, [s * 0.12, 0.35, 0.08], [0.05, 0.045, 0.065], p.primary)
  },
}

export function buildDinosaur(kit: MeshKit, kind: DinoKind, palette: ToyPalette): void {
  BUILDERS[kind](kit, palette)
}
