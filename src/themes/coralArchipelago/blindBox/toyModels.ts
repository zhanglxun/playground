import type * as THREE from 'three'
import { MeshKit } from './meshKit'
import { buildCar } from './carModels'
import { buildRobotPart } from './robotModels'
import { CUSTOM_ROBOTS, CUSTOM_VEHICLES } from './robots'
import { buildDinosaur } from './dinosaurModels'
import { buildSpace } from './spaceModels'
import { detailVehicle } from './vehicleDetails'
import {
  type BoxEgg,
  type MechaRobot,
  type Toy,
  type ToyPalette,
  type VehicleForm,
} from './toyCatalog'

/**
 * 图鉴和开箱共用的参数化玩具模型。系列和收藏 id 保持稳定。
 *
 * 尺寸：长约 1（局部 +z 朝前、y 朝上、底面贴 y = 0）。世界里按画幅放大（`TOY_WORLD_SCALE`）。
 * 都是 `MeshKit` 拼的顶点色网格，几十到几百面。
 */

const DARK = '#2a2d33'
const TIRE = '#22252b'
const WHITE = '#f4f1e6'

function wheels(kit: MeshKit, xs: readonly number[], zs: readonly number[], radius: number, width: number, hub: string) {
  for (const x of xs)
    for (const z of zs) {
      kit.cylinder([x, radius, z], radius, radius, width, 10, TIRE, { axis: 'x', cap: TIRE, bottomCap: true })
      kit.cylinder([x + Math.sign(x) * (width / 2 + 0.003), radius, z], radius * 0.55, radius * 0.55, 0.008, 10, hub, { axis: 'x', cap: hub, bottomCap: true })
    }
}

// —— 机甲：零件和车形态 ——

/**
 * 变形形态的几何表：**每台机甲的车形态只从这里按 `vehicleForm` 取**，不允许把战机配成
 * 卡车（单测守着每台都有对应）。
 */
export const VEHICLE_FORM_BUILDERS: Record<VehicleForm, (kit: MeshKit, p: ToyPalette) => void> = {
  /** 重型卡车头：方方的车头、大格栅、两根排气管、双后轴。 */
  truck(kit, p) {
    kit.box([0, 0.36, 0.2], [0.5, 0.36, 0.42], p.primary, { skip: ['bottom'] })
    kit.box([0, 0.46, 0.415], [0.42, 0.14, 0.02], p.trim)
    kit.box([0, 0.24, 0.43], [0.36, 0.14, 0.03], p.accent)
    kit.box([0, 0.22, -0.2], [0.46, 0.12, 0.4], p.secondary)
    for (const x of [-0.24, 0.24]) kit.cylinder([x, 0.56, 0.0], 0.025, 0.025, 0.36, 6, p.accent)
    wheels(kit, [-0.26, 0.26], [0.28, -0.12, -0.32], 0.12, 0.1, p.accent)
  },
  /** 小轿车：圆圆的甲壳虫，黄车身、黑条纹。 */
  'compact-car'(kit, p) {
    kit.box([0, 0.2, 0], [0.46, 0.14, 0.84], p.primary, { skip: ['bottom'] })
    kit.sphere([0, 0.3, -0.04], [0.21, 0.17, 0.3], p.primary, 3, 8)
    kit.box([0, 0.36, 0.13], [0.3, 0.08, 0.02], p.trim)
    for (const x of [-0.07, 0.07]) kit.box([x, 0.4, -0.02], [0.05, 0.02, 0.6], p.secondary)
    wheels(kit, [-0.24, 0.24], [-0.27, 0.27], 0.11, 0.09, p.accent)
  },
  /** 急救车（ambulance）：白色方厢、红条、车顶警灯。 */
  ambulance(kit, p) {
    kit.box([0, 0.38, -0.08], [0.48, 0.42, 0.72], p.primary, { skip: ['bottom'] })
    kit.box([0, 0.27, 0.4], [0.46, 0.2, 0.24], p.primary, { skip: ['bottom'] })
    kit.box([0, 0.34, 0.525], [0.38, 0.08, 0.01], p.trim)
    kit.box([0, 0.36, -0.08], [0.49, 0.06, 0.72], p.secondary)
    for (const side of [-1, 1]) {
      kit.box([side * 0.245, 0.48, -0.1], [0.01, 0.14, 0.04], p.secondary)
      kit.box([side * 0.245, 0.48, -0.1], [0.01, 0.04, 0.14], p.secondary)
    }
    kit.box([0, 0.61, 0.1], [0.24, 0.05, 0.08], p.secondary)
    wheels(kit, [-0.24, 0.24], [-0.28, 0.3], 0.1, 0.09, p.accent)
  },
  /** 坦克：履带、车身、炮塔、长炮管。 */
  tank(kit, p) {
    for (const x of [-0.24, 0.24]) kit.box([x, 0.1, 0], [0.14, 0.2, 0.9], DARK)
    kit.box([0, 0.24, 0], [0.42, 0.16, 0.78], p.primary)
    kit.box([0, 0.38, -0.06], [0.3, 0.14, 0.34], p.secondary)
    kit.cylinder([0, 0.38, 0.38], 0.03, 0.03, 0.56, 6, p.accent, { axis: 'z' })
    for (const x of [-0.24, 0.24])
      for (let i = 0; i < 4; i++) kit.cylinder([x * 1.0, 0.1, -0.33 + i * 0.22], 0.07, 0.07, 0.15, 6, p.accent, { axis: 'x', cap: p.accent })
  },
  /** 喷气战斗机：机身、三角翼、双垂尾、座舱。 */
  jet(kit, p) {
    kit.cylinder([0, 0.2, 0.05], 0.05, 0.08, 0.9, 6, p.primary, { axis: 'z' })
    kit.cylinder([0, 0.2, 0.58], 0, 0.05, 0.18, 6, p.accent, { axis: 'z' })
    kit.sphere([0, 0.27, 0.24], [0.05, 0.04, 0.12], p.trim, 3, 6)
    for (const side of [-1, 1]) {
      kit.tri([side * 0.06, 0.19, 0.2], [side * 0.48, 0.18, -0.2], [side * 0.06, 0.19, -0.3], p.secondary)
      kit.tri([side * 0.06, 0.19, -0.3], [side * 0.48, 0.18, -0.2], [side * 0.06, 0.19, 0.2], p.secondary)
      kit.prism([side * 0.08, 0.28, -0.32], [[0, 0], [0.16, 0], [0.04, 0.18]], 0.02, p.accent, [0, -Math.PI / 2, 0])
    }
  },
  /** 录音机：一个方盒子、两个磁带轮、一排按键。 */
  cassette(kit, p) {
    kit.box([0, 0.22, 0], [0.7, 0.44, 0.16], p.primary)
    kit.box([0, 0.24, 0.085], [0.5, 0.24, 0.02], p.secondary)
    for (const x of [-0.13, 0.13]) kit.cylinder([x, 0.24, 0.1], 0.07, 0.07, 0.02, 8, p.accent, { axis: 'z', cap: DARK })
    for (let i = 0; i < 4; i++) kit.box([-0.18 + i * 0.12, 0.47, 0], [0.08, 0.05, 0.1], i === 0 ? p.trim : p.secondary)
  },
  ...(CUSTOM_VEHICLES as Record<
    Exclude<VehicleForm, 'truck' | 'compact-car' | 'ambulance' | 'tank' | 'jet' | 'cassette'>,
    (kit: MeshKit, p: ToyPalette) => void
  >),
}

// —— 空箱彩蛋 ——

const EGG_BUILDERS: Record<BoxEgg['kind'], (kit: MeshKit, color: string) => void> = {
  crab(kit, color) {
    kit.sphere([0, 0.14, 0], [0.2, 0.1, 0.16], color, 3, 8)
    for (const side of [-1, 1]) {
      // 螯臂接在甲壳侧面，避免旋转时两只钳子看起来漂浮。
      kit.box([side * 0.19, 0.15, 0.1], [0.16, 0.07, 0.09], color)
      kit.sphere([side * 0.26, 0.2, 0.14], [0.08, 0.06, 0.06], color, 3, 6)
      for (let i = 0; i < 3; i++) kit.box([side * 0.22, 0.06, -0.06 + i * 0.07], [0.14, 0.03, 0.03], color)
      kit.box([side * 0.06, 0.22, 0.08], [0.025, 0.12, 0.025], color)
      kit.sphere([side * 0.06, 0.28, 0.1], [0.03, 0.04, 0.03], WHITE, 4, 8)
      kit.sphere([side * 0.06, 0.285, 0.128], [0.014, 0.02, 0.01], DARK, 4, 8)
      kit.sphere([side * 0.27, 0.2, 0.19], [0.03, 0.025, 0.025], DARK, 3, 6)
    }
  },
  bubbles(kit, color) {
    const balls: readonly [number, number, number, number][] = [
      [0, 0.2, 0, 0.16],
      [0.18, 0.16, 0.08, 0.1],
      [-0.16, 0.26, -0.06, 0.11],
      [0.06, 0.4, 0.04, 0.09],
      [-0.08, 0.1, 0.14, 0.08],
    ]
    for (const [x, y, z, r] of balls) {
      kit.sphere([x, y, z], [r, r, r], color, 6, 10)
      kit.sphere([x - r * 0.32, y + r * 0.38, z + r * 0.75], [r * 0.17, r * 0.13, r * 0.06], WHITE, 3, 6)
    }
  },
  starfish(kit, color) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      kit.prism([0, 0.05, 0], [[-0.07, 0], [0.07, 0], [0, 0.3]], 0.08, color, [-Math.PI / 2, 0, a])
    }
    kit.sphere([0, 0.06, 0], [0.09, 0.05, 0.09], color, 4, 8)
    for (const x of [-0.035, 0.035]) kit.sphere([x, 0.105, 0.025], [0.012, 0.008, 0.012], DARK, 3, 6)
  },
  sticker(kit, color) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      kit.prism([0, 0.3, 0], [[-0.08, 0], [0.08, 0], [0, 0.22]], 0.02, color, [0, 0, a])
    }
    kit.box([0, 0.3, 0], [0.18, 0.18, 0.025], WHITE)
    for (const x of [-0.035, 0.035]) kit.sphere([x, 0.32, 0.02], [0.012, 0.016, 0.008], DARK, 3, 6)
    kit.box([0, 0.27, 0.02], [0.05, 0.012, 0.01], DARK)
  },
  duck(kit, color) {
    kit.sphere([0, 0.14, 0], [0.18, 0.13, 0.22], color, 3, 8)
    kit.sphere([0, 0.32, 0.1], [0.1, 0.1, 0.1], color, 3, 6)
    kit.box([0, 0.3, 0.22], [0.08, 0.03, 0.08], '#f08a2b')
    for (const side of [-1, 1]) kit.sphere([side * 0.17, 0.18, -0.02], [0.04, 0.07, 0.1], color, 4, 8)
    kit.sphere([0, 0.21, -0.2], [0.09, 0.08, 0.08], color, 4, 8)
    for (const x of [-0.04, 0.04]) kit.box([x, 0.36, 0.19], [0.02, 0.02, 0.02], DARK)
  },
  sock(kit, color) {
    kit.box([0, 0.3, -0.05], [0.14, 0.42, 0.12], color)
    kit.box([0, 0.08, 0.06], [0.14, 0.12, 0.3], color)
    kit.box([0, 0.49, -0.05], [0.16, 0.07, 0.14], WHITE)
    kit.box([0, 0.08, 0.17], [0.145, 0.12, 0.08], WHITE)
    for (const y of [0.42, 0.34]) kit.box([0, y, -0.05], [0.145, 0.03, 0.125], WHITE)
  },
}

/** 一件玩具的模型（零件、整车、整只恐龙）。 */
export function toyKit(toy: Toy): MeshKit {
  const kit = new MeshKit()
  if (toy.mecha) buildRobotPart(kit, toy.mecha.robot, toy.mecha.part)
  else if (toy.car) buildCar(kit, toy.car.body, toy.palette)
  else if (toy.dino) buildDinosaur(kit, toy.dino.kind, toy.palette)
  else if (toy.space) buildSpace(kit, toy.space.kind, toy.palette)
  return kit
}

/** 机甲变成车以后的样子（按 `vehicleForm` 查表）。 */
export function vehicleKit(robot: MechaRobot): MeshKit {
  const kit = new MeshKit()
  VEHICLE_FORM_BUILDERS[robot.vehicleForm](kit, robot.palette)
  const customDetail = CUSTOM_ROBOTS[robot.id]?.vehicleDetail
  if (customDetail) customDetail(kit, robot)
  else detailVehicle(kit, robot)
  return kit
}

export function eggKit(egg: BoxEgg): MeshKit {
  const kit = new MeshKit()
  EGG_BUILDERS[egg.kind](kit, egg.color)
  return kit
}

export function toyGeometry(toy: Toy): THREE.BufferGeometry {
  return toyKit(toy).build()
}

/** 开箱时飘出来的玩具在世界里放大多少（群岛的画幅里，长 1 的东西几乎看不见）。 */
export const TOY_WORLD_SCALE = 1.7
