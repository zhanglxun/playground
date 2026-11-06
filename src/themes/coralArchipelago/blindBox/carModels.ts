import { MeshKit } from './meshKit'
import type { CarBody, ToyPalette } from './toyCatalog'

// +z 是车头。每辆车保留玩具般的夸张比例，同时用独立轮圈、玻璃和灯具增强近景可读性。
const RUBBER = '#20252d'
const GLASS = '#456a7c'
const METAL = '#b5c3ca'
const RED = '#e94c42'

type Profile = readonly (readonly [number, number])[]
function sideProfile(kit: MeshKit, profile: Profile, width: number, color: string) {
  kit.prism([0, 0, 0], profile, width, color, [0, -Math.PI / 2, 0])
}
function wheels(kit: MeshKit, z: readonly number[], x: number, radius: number, width: number, hub: string) {
  for (const side of [-1, 1]) for (const axle of z) {
    // 两侧各自朝外，轮毂与轮胎表面略微错开，避免闪烁。
    const cx = side * x
    kit.cylinder([cx, radius, axle], radius, radius, width, 12, RUBBER, { axis: 'x', cap: RUBBER, bottomCap: true })
    kit.cylinder([cx + side * (width / 2 + 0.002), radius, axle], radius * 0.56, radius * 0.56, 0.008, 12, hub, { axis: 'x', cap: hub, bottomCap: true })
    kit.cylinder([cx + side * (width / 2 + 0.008), radius, axle], radius * 0.2, radius * 0.2, 0.008, 8, METAL, { axis: 'x', cap: METAL, bottomCap: true })
  }
}
function lamps(kit: MeshKit, y: number, front: number, back: number) {
  for (const x of [-0.16, 0.16]) {
    kit.box([x, y, front], [0.09, 0.045, 0.012], '#fff3c4')
    kit.box([x, y, back], [0.09, 0.04, 0.012], RED)
  }
}
function cabin(kit: MeshKit, y: number, rear: number, front: number, width: number, roof: string) {
  // 外轮廓和窗是不同大小的斜面，旋转时仍可看到前后挡风玻璃。
  sideProfile(kit, [[rear, y], [front, y], [front - 0.13, y + 0.17], [rear + 0.12, y + 0.17]], width, GLASS)
  kit.box([0, y + 0.175, (rear + front) / 2], [width * 0.95, 0.025, front - rear - 0.22], roof)
  for (const side of [-1, 1]) kit.box([side * (width / 2 + 0.004), y + 0.085, (rear + front) / 2], [0.012, 0.16, 0.025], roof)
}
function stripe(kit: MeshKit, y: number, length: number, color: string) {
  for (const x of [-0.055, 0.055]) kit.box([x, y, 0.2], [0.055, 0.008, length], color)
}
function wing(kit: MeshKit, y: number, color: string) {
  for (const x of [-0.16, 0.16]) kit.box([x, y - 0.06, -0.42], [0.025, 0.12, 0.035], RUBBER)
  kit.box([0, y, -0.42], [0.53, 0.035, 0.13], color)
}

export function buildCar(kit: MeshKit, body: CarBody, p: ToyPalette): void {
  switch (body) {
    case 'sports':
      sideProfile(kit, [[-0.5, 0.13], [0.49, 0.13], [0.47, 0.23], [0.28, 0.28], [-0.34, 0.29], [-0.5, 0.23]], 0.47, p.primary)
      cabin(kit, 0.28, -0.28, 0.2, 0.36, p.primary)
      stripe(kit, 0.286, 0.38, p.secondary)
      wing(kit, 0.4, p.secondary)
      lamps(kit, 0.205, 0.49, -0.5)
      wheels(kit, [-0.31, 0.31], 0.245, 0.12, 0.1, p.accent)
      break
    case 'rally':
      sideProfile(kit, [[-0.47, 0.15], [0.47, 0.15], [0.46, 0.29], [0.25, 0.33], [-0.4, 0.33], [-0.47, 0.27]], 0.47, p.primary)
      cabin(kit, 0.32, -0.3, 0.22, 0.38, p.primary)
      stripe(kit, 0.335, 0.34, p.secondary)
      wing(kit, 0.52, p.secondary)
      for (const x of [-0.15, -0.05, 0.05, 0.15]) kit.cylinder([x, 0.31, 0.46], 0.035, 0.035, 0.025, 8, '#fff3c4', { axis: 'z', cap: '#fff3c4' })
      lamps(kit, 0.22, 0.47, -0.47)
      wheels(kit, [-0.3, 0.3], 0.25, 0.13, 0.11, p.trim)
      break
    case 'offroad':
    case 'pickup': {
      const pickup = body === 'pickup', radius = pickup ? 0.22 : 0.18, base = pickup ? 0.4 : 0.31
      kit.box([0, base, 0], [0.48, 0.16, 0.9], p.primary)
      cabin(kit, base + 0.08, pickup ? -0.06 : -0.31, 0.28, 0.4, p.primary)
      if (pickup) {
        kit.box([0, base + 0.09, -0.3], [0.4, 0.025, 0.29], RUBBER)
        for (const x of [-0.22, 0.22]) kit.box([x, base + 0.15, -0.3], [0.04, 0.13, 0.3], p.primary)
      } else {
        for (const x of [-0.2, 0.2]) kit.box([x, base + 0.29, -0.03], [0.025, 0.025, 0.55], RUBBER)
        kit.box([0, base + 0.29, -0.27], [0.42, 0.025, 0.025], RUBBER)
      }
      for (const z of [-0.47, 0.47]) kit.box([0, base - 0.02, z], [0.52, 0.07, 0.06], p.secondary)
      lamps(kit, base + 0.025, 0.456, -0.456)
      wheels(kit, [-0.29, 0.3], 0.29, radius, pickup ? 0.18 : 0.14, p.secondary)
      break
    }
    case 'formula':
      sideProfile(kit, [[-0.46, 0.09], [0.54, 0.09], [0.55, 0.16], [0.15, 0.2], [-0.37, 0.24]], 0.2, p.primary)
      for (const x of [-0.16, 0.16]) kit.box([x, 0.17, -0.08], [0.13, 0.11, 0.33], p.secondary)
      kit.sphere([0, 0.27, -0.05], [0.075, 0.08, 0.09], p.trim, 5, 10)
      kit.box([0, 0.12, 0.57], [0.55, 0.025, 0.12], p.secondary)
      wing(kit, 0.39, p.secondary)
      wheels(kit, [-0.31, 0.33], 0.27, 0.12, 0.13, p.accent)
      break
    case 'hotrod':
      sideProfile(kit, [[-0.48, 0.16], [0.45, 0.16], [0.44, 0.28], [-0.43, 0.29]], 0.4, p.primary)
      cabin(kit, 0.28, -0.38, -0.01, 0.34, p.primary)
      kit.box([0, 0.35, 0.25], [0.22, 0.13, 0.2], METAL)
      for (const x of [-0.065, 0, 0.065]) kit.cylinder([x, 0.44, 0.25], 0.024, 0.024, 0.1, 8, p.trim, { cap: RUBBER })
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) kit.box([side * 0.204, 0.22 + i * 0.025, 0.12 + i * 0.045], [0.008, 0.018, 0.32 - i * 0.07], p.secondary)
      lamps(kit, 0.24, 0.45, -0.48)
      wheels(kit, [0.29], 0.24, 0.11, 0.09, p.accent)
      wheels(kit, [-0.3], 0.26, 0.17, 0.14, p.accent)
      break
    case 'buggy':
      kit.box([0, 0.25, 0], [0.38, 0.1, 0.8], p.primary)
      sideProfile(kit, [[0.13, 0.3], [0.43, 0.3], [0.36, 0.39], [0.18, 0.39]], 0.34, p.secondary)
      for (const x of [-0.17, 0.17]) {
        for (const z of [-0.25, 0.08]) kit.box([x, 0.48, z], [0.025, 0.37, 0.025], RUBBER)
        kit.box([x, 0.66, -0.085], [0.025, 0.025, 0.35], RUBBER)
      }
      for (const z of [-0.25, 0.08]) kit.box([0, 0.66, z], [0.36, 0.025, 0.025], RUBBER)
      for (const x of [-0.085, 0.085]) kit.box([x, 0.36, -0.1], [0.12, 0.13, 0.16], p.trim)
      lamps(kit, 0.31, 0.405, -0.405)
      wheels(kit, [-0.27, 0.29], 0.25, 0.16, 0.12, p.secondary)
  }
}
