import type * as THREE from 'three'
import { MeshKit } from './meshKit'
import {
  FACTION_EMBLEMS,
  type BoxEgg,
  type CarBody,
  type DinoKind,
  type MechaPart,
  type MechaRobot,
  type Toy,
  type ToyPalette,
  type VehicleForm,
} from './toyCatalog'

/**
 * 玩具的**占位**模型（规划 1.15.0 第一阶段）：每个系列一套参数化低模，足以在开箱和图鉴里
 * 认出系列、稀有度（隐藏款是金色）、谁是谁。精修建模（T1～T3）下一阶段换掉这里，id 不变。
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
      kit.cylinder([x, radius, z], radius, radius, width, 8, TIRE, { axis: 'x', cap: hub })
    }
}

// —— 赛车 ——

const CAR_BUILDERS: Record<CarBody, (kit: MeshKit, p: ToyPalette) => void> = {
  sports(kit, p) {
    kit.box([0, 0.2, 0], [0.48, 0.16, 1], p.primary, { skip: ['bottom'] })
    kit.box([0, 0.33, -0.08], [0.4, 0.12, 0.42], p.accent, { top: p.primary })
    kit.box([0, 0.285, 0.33], [0.08, 0.012, 0.3], p.secondary)
    kit.box([0, 0.36, -0.46], [0.46, 0.03, 0.1], p.secondary)
    for (const x of [-0.18, 0.18]) kit.box([x, 0.31, -0.44], [0.03, 0.08, 0.04], DARK)
    for (const x of [-0.16, 0.16]) kit.box([x, 0.22, 0.505], [0.1, 0.05, 0.01], p.trim)
    wheels(kit, [-0.25, 0.25], [-0.3, 0.3], 0.12, 0.1, p.accent)
  },
  offroad(kit, p) {
    kit.box([0, 0.36, 0], [0.5, 0.2, 0.9], p.primary, { skip: ['bottom'] })
    kit.box([0, 0.55, -0.1], [0.46, 0.18, 0.5], p.trim, { top: p.primary })
    kit.box([0, 0.33, 0.48], [0.44, 0.08, 0.06], p.secondary)
    for (const x of [-0.18, 0.18]) kit.box([x, 0.66, -0.1], [0.03, 0.04, 0.5], DARK)
    wheels(kit, [-0.28, 0.28], [-0.28, 0.28], 0.18, 0.14, p.secondary)
  },
  formula(kit, p) {
    kit.box([0, 0.16, 0], [0.22, 0.12, 0.9], p.primary, { skip: ['bottom'] })
    kit.box([0, 0.15, 0.5], [0.12, 0.06, 0.2], p.primary)
    kit.box([0, 0.12, 0.6], [0.5, 0.02, 0.1], p.secondary)
    kit.box([0, 0.38, -0.44], [0.5, 0.03, 0.12], p.secondary)
    for (const x of [-0.12, 0.12]) kit.box([x, 0.28, -0.44], [0.03, 0.2, 0.04], DARK)
    kit.sphere([0, 0.26, -0.02], [0.08, 0.07, 0.08], p.trim, 3, 6)
    for (const x of [-0.16, 0.16]) kit.box([x, 0.17, -0.05], [0.12, 0.1, 0.3], p.secondary)
    wheels(kit, [-0.27, 0.27], [-0.3, 0.32], 0.12, 0.13, p.accent)
  },
  rally(kit, p) {
    kit.box([0, 0.24, 0], [0.48, 0.18, 0.92], p.primary, { skip: ['bottom'] })
    kit.box([0, 0.41, -0.06], [0.44, 0.16, 0.48], p.accent, { top: p.primary })
    kit.box([0, 0.34, 0.12], [0.49, 0.025, 0.7], p.secondary)
    kit.box([0, 0.5, 0.06], [0.3, 0.02, 0.05], p.trim)
    kit.box([0, 0.43, -0.45], [0.44, 0.025, 0.08], p.secondary)
    wheels(kit, [-0.26, 0.26], [-0.3, 0.3], 0.13, 0.11, p.trim)
  },
  pickup(kit, p) {
    kit.box([0, 0.5, 0.05], [0.5, 0.18, 0.9], p.primary, { skip: ['bottom'] })
    kit.box([0, 0.67, 0.12], [0.46, 0.18, 0.34], p.accent, { top: p.primary })
    kit.box([0, 0.62, -0.28], [0.5, 0.06, 0.34], p.secondary)
    kit.box([0, 0.36, 0.05], [0.18, 0.12, 0.8], DARK)
    for (const x of [-0.12, 0.12]) kit.box([x, 0.53, 0.505], [0.08, 0.05, 0.01], p.trim)
    wheels(kit, [-0.3, 0.3], [-0.28, 0.32], 0.24, 0.18, p.secondary)
  },
  hotrod(kit, p) {
    kit.box([0, 0.26, -0.05], [0.44, 0.16, 0.86], p.primary, { skip: ['bottom'] })
    kit.box([0, 0.42, -0.2], [0.4, 0.16, 0.36], p.accent, { top: p.primary })
    kit.box([0, 0.4, 0.28], [0.22, 0.12, 0.22], p.accent)
    for (const x of [-0.06, 0.06]) kit.box([x, 0.5, 0.28], [0.04, 0.08, 0.04], p.trim)
    // 车身两侧的火焰条纹。
    for (const side of [-1, 1])
      for (let i = 0; i < 3; i++)
        kit.box([side * 0.222, 0.24 + (i - 1) * 0.035, 0.12 + i * 0.05], [0.005, 0.03, 0.3 - i * 0.06], p.secondary)
    wheels(kit, [-0.24, 0.24], [0.28], 0.11, 0.08, p.accent)
    wheels(kit, [-0.26, 0.26], [-0.3], 0.17, 0.14, p.accent)
  },
  buggy(kit, p) {
    kit.box([0, 0.26, 0], [0.4, 0.1, 0.8], p.primary, { skip: ['bottom'] })
    kit.box([0, 0.33, 0.3], [0.34, 0.08, 0.2], p.secondary)
    for (const x of [-0.17, 0.17]) {
      kit.box([x, 0.5, -0.05], [0.03, 0.34, 0.03], DARK)
      kit.box([x, 0.66, -0.05], [0.03, 0.03, 0.3], DARK)
      kit.box([x, 0.5, -0.2], [0.03, 0.34, 0.03], DARK)
    }
    kit.box([0, 0.66, -0.12], [0.37, 0.03, 0.03], DARK)
    kit.box([0, 0.36, -0.1], [0.2, 0.12, 0.16], p.trim)
    wheels(kit, [-0.25, 0.25], [-0.26, 0.28], 0.16, 0.12, p.secondary)
  },
}

// —— 恐龙 ——

function dinoLegs(kit: MeshKit, color: string, pairs: readonly number[], spread: number, height: number, thick: number) {
  for (const z of pairs)
    for (const x of [-spread, spread]) kit.box([x, height / 2, z], [thick, height, thick * 1.1], color)
}

const DINO_BUILDERS: Record<DinoKind, (kit: MeshKit, p: ToyPalette) => void> = {
  trex(kit, p) {
    kit.sphere([0, 0.42, 0], [0.18, 0.2, 0.3], p.primary, 4, 8, [-0.25, 0, 0])
    kit.box([0, 0.66, 0.3], [0.2, 0.18, 0.3], p.primary)
    kit.box([0, 0.57, 0.36], [0.18, 0.06, 0.22], p.secondary)
    for (const x of [-0.06, 0.06]) kit.box([x, 0.72, 0.4], [0.03, 0.03, 0.03], DARK)
    kit.cylinder([0, 0.4, -0.38], 0.02, 0.12, 0.42, 6, p.primary, { axis: 'z', cap: null })
    dinoLegs(kit, p.primary, [-0.04], 0.1, 0.3, 0.1)
    for (const x of [-0.12, 0.12]) kit.box([x, 0.48, 0.2], [0.03, 0.03, 0.1], p.primary)
  },
  triceratops(kit, p) {
    kit.sphere([0, 0.32, -0.05], [0.22, 0.18, 0.32], p.primary)
    kit.box([0, 0.33, 0.33], [0.18, 0.16, 0.2], p.primary)
    kit.prism([0, 0.45, 0.24], [[-0.2, -0.1], [0.2, -0.1], [0.14, 0.12], [-0.14, 0.12]], 0.04, p.secondary)
    for (const x of [-0.06, 0.06]) kit.cylinder([x, 0.44, 0.42], 0, 0.025, 0.16, 5, p.accent, { axis: 'z' })
    kit.cylinder([0, 0.32, 0.47], 0, 0.02, 0.1, 5, p.accent, { axis: 'z' })
    kit.cylinder([0, 0.3, -0.4], 0.01, 0.08, 0.26, 6, p.primary, { axis: 'z', cap: null })
    dinoLegs(kit, p.primary, [-0.18, 0.12], 0.13, 0.18, 0.09)
  },
  stegosaurus(kit, p) {
    kit.sphere([0, 0.34, 0], [0.18, 0.18, 0.34], p.primary)
    kit.box([0, 0.26, 0.4], [0.1, 0.1, 0.14], p.primary)
    for (let i = 0; i < 5; i++)
      kit.prism([0, 0.5 + Math.sin((i / 4) * Math.PI) * 0.04, -0.22 + i * 0.11], [[-0.05, 0], [0.05, 0], [0, 0.1]], 0.025, p.secondary, [0, Math.PI / 2, 0])
    kit.cylinder([0, 0.3, -0.42], 0.01, 0.07, 0.24, 6, p.primary, { axis: 'z', cap: null })
    dinoLegs(kit, p.primary, [-0.16, 0.14], 0.11, 0.2, 0.08)
  },
  brachiosaurus(kit, p) {
    kit.sphere([0, 0.36, -0.05], [0.18, 0.17, 0.28], p.primary)
    kit.cylinder([0, 0.66, 0.2], 0.05, 0.08, 0.5, 6, p.primary, { cap: null })
    kit.box([0, 0.93, 0.27], [0.1, 0.08, 0.16], p.primary)
    for (const x of [-0.04, 0.04]) kit.box([x, 0.96, 0.33], [0.02, 0.02, 0.02], DARK)
    kit.cylinder([0, 0.32, -0.36], 0.01, 0.06, 0.24, 6, p.secondary, { axis: 'z', cap: null })
    dinoLegs(kit, p.primary, [-0.16, 0.1], 0.11, 0.26, 0.09)
  },
  pterosaur(kit, p) {
    kit.sphere([0, 0.45, 0], [0.08, 0.08, 0.18], p.primary)
    kit.box([0, 0.5, 0.2], [0.07, 0.07, 0.12], p.primary)
    kit.cylinder([0, 0.49, 0.33], 0, 0.03, 0.18, 4, p.accent, { axis: 'z' })
    kit.prism([0, 0.56, 0.14], [[0, 0], [0.02, 0], [-0.04, 0.14]], 0.03, p.secondary, [0, Math.PI / 2, 0])
    for (const side of [-1, 1]) {
      kit.tri([side * 0.06, 0.47, 0.08], [side * 0.5, 0.52, -0.05], [side * 0.06, 0.45, -0.12], p.secondary)
      kit.tri([side * 0.06, 0.45, -0.12], [side * 0.5, 0.52, -0.05], [side * 0.06, 0.47, 0.08], p.secondary)
    }
    dinoLegs(kit, DARK, [-0.06], 0.04, 0.38, 0.03)
  },
  raptor(kit, p) {
    kit.sphere([0, 0.4, 0], [0.12, 0.13, 0.24], p.primary, 4, 8, [-0.2, 0, 0])
    kit.box([0, 0.55, 0.24], [0.11, 0.1, 0.22], p.primary)
    for (const x of [-0.04, 0.04]) kit.box([x, 0.59, 0.3], [0.02, 0.02, 0.02], DARK)
    kit.cylinder([0, 0.42, -0.34], 0.01, 0.08, 0.4, 6, p.primary, { axis: 'z', cap: null })
    for (let i = 0; i < 3; i++) kit.box([0, 0.47, -0.1 + i * 0.1], [0.14, 0.02, 0.04], p.secondary)
    dinoLegs(kit, p.primary, [-0.02], 0.07, 0.28, 0.06)
    for (const x of [-0.07, 0.07]) kit.box([x, 0.4, 0.16], [0.02, 0.02, 0.1], p.accent)
  },
  ankylosaurus(kit, p) {
    kit.sphere([0, 0.26, 0], [0.24, 0.14, 0.32], p.primary)
    for (let i = 0; i < 4; i++)
      for (const x of [-0.12, 0, 0.12]) kit.box([x, 0.38, -0.18 + i * 0.12], [0.06, 0.04, 0.06], p.secondary)
    kit.box([0, 0.24, 0.36], [0.16, 0.12, 0.14], p.primary)
    kit.cylinder([0, 0.24, -0.42], 0.03, 0.06, 0.24, 6, p.primary, { axis: 'z', cap: null })
    kit.sphere([0, 0.24, -0.56], [0.08, 0.06, 0.06], p.secondary, 3, 6)
    dinoLegs(kit, p.primary, [-0.16, 0.16], 0.14, 0.14, 0.08)
  },
  spinosaurus(kit, p) {
    kit.sphere([0, 0.42, 0], [0.15, 0.17, 0.3], p.primary, 4, 8, [-0.15, 0, 0])
    kit.prism([0, 0.56, -0.02], [[-0.24, 0], [0.24, 0], [0.1, 0.24], [-0.12, 0.2]], 0.02, p.secondary, [0, Math.PI / 2, 0])
    kit.box([0, 0.6, 0.32], [0.12, 0.1, 0.3], p.primary)
    for (const x of [-0.04, 0.04]) kit.box([x, 0.65, 0.36], [0.02, 0.02, 0.02], DARK)
    kit.cylinder([0, 0.4, -0.4], 0.01, 0.1, 0.4, 6, p.primary, { axis: 'z', cap: null })
    dinoLegs(kit, p.primary, [-0.04], 0.09, 0.28, 0.09)
  },
  parasaurolophus(kit, p) {
    kit.sphere([0, 0.4, 0], [0.16, 0.17, 0.3], p.primary, 4, 8, [-0.15, 0, 0])
    kit.box([0, 0.62, 0.3], [0.12, 0.1, 0.18], p.primary)
    kit.cylinder([0, 0.74, 0.18], 0.025, 0.04, 0.32, 6, p.secondary, { axis: 'z' })
    for (const x of [-0.04, 0.04]) kit.box([x, 0.66, 0.36], [0.02, 0.02, 0.02], DARK)
    kit.cylinder([0, 0.38, -0.38], 0.01, 0.09, 0.36, 6, p.primary, { axis: 'z', cap: null })
    dinoLegs(kit, p.primary, [-0.04], 0.1, 0.28, 0.09)
    for (const x of [-0.1, 0.1]) kit.box([x, 0.18, 0.18], [0.05, 0.36, 0.05], p.primary)
  },
  baby(kit, p) {
    kit.sphere([0, 0.14, 0], [0.24, 0.14, 0.24], WHITE, 3, 8)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      kit.prism([Math.sin(a) * 0.2, 0.3, Math.cos(a) * 0.2], [[-0.05, 0], [0.05, 0], [0, 0.07]], 0.02, WHITE, [0, a, 0])
    }
    kit.sphere([0, 0.36, 0], [0.13, 0.13, 0.13], p.primary)
    kit.sphere([0, 0.56, 0.06], [0.13, 0.12, 0.14], p.primary)
    for (const x of [-0.05, 0.05]) kit.sphere([x, 0.6, 0.18], [0.025, 0.03, 0.02], DARK, 2, 5)
    kit.box([0, 0.51, 0.19], [0.08, 0.02, 0.03], p.secondary)
  },
}

// —— 机甲：零件和车形态 ——

/** 阵营的小标志：autobot 一块方盾，decepticon 一个尖尖的倒三角。 */
function emblem(kit: MeshKit, robot: MechaRobot, at: readonly [number, number, number], size: number) {
  const color = FACTION_EMBLEMS[robot.faction]
  if (robot.faction === 'autobot')
    kit.box(at, [size, size, 0.02], color)
  else kit.prism(at, [[-size / 2, size / 2], [0, -size / 2], [size / 2, size / 2]], 0.02, color)
}

const PART_BUILDERS: Record<MechaPart, (kit: MeshKit, robot: MechaRobot) => void> = {
  head(kit, robot) {
    const p = robot.palette
    kit.box([0, 0.2, 0], [0.32, 0.3, 0.3], robot.faction === 'autobot' ? p.secondary : p.primary)
    kit.box([0, 0.17, 0.155], [0.22, 0.16, 0.02], p.accent)
    kit.box([0, 0.22, 0.17], [0.18, 0.04, 0.02], p.trim)
    if (robot.faction === 'autobot')
      for (const x of [-0.18, 0.18]) kit.box([x, 0.38, 0], [0.04, 0.18, 0.06], p.secondary)
    else kit.prism([0, 0.4, 0], [[-0.12, -0.04], [0.12, -0.04], [0, 0.12]], 0.05, p.secondary)
    emblem(kit, robot, [0, 0.32, 0.16], 0.07)
  },
  torso(kit, robot) {
    const p = robot.palette
    kit.box([0, 0.35, 0], [0.56, 0.36, 0.3], p.primary)
    kit.box([0, 0.12, 0], [0.36, 0.14, 0.26], p.secondary)
    kit.box([0, 0.02, 0], [0.44, 0.06, 0.28], p.accent)
    // 车形态的痕迹：卡车、急救车、小轿车胸口是车窗；坦克、战机、录音机胸口是自己的特征件。
    if (robot.vehicleForm === 'cassette') kit.box([0, 0.36, 0.16], [0.3, 0.2, 0.02], p.accent)
    else if (robot.vehicleForm === 'jet') kit.prism([0, 0.4, 0.16], [[-0.2, 0.08], [0, -0.12], [0.2, 0.08]], 0.03, p.secondary)
    else if (robot.vehicleForm === 'tank') kit.box([0, 0.38, 0.16], [0.4, 0.06, 0.03], p.accent)
    else for (const x of [-0.13, 0.13]) kit.box([x, 0.4, 0.16], [0.2, 0.16, 0.02], p.trim)
    emblem(kit, robot, [0, 0.24, 0.16], 0.08)
  },
  arms(kit, robot) {
    const p = robot.palette
    for (const side of [-1, 1]) {
      kit.box([side * 0.22, 0.52, 0], [0.18, 0.14, 0.18], p.primary)
      kit.box([side * 0.22, 0.38, 0], [0.1, 0.16, 0.1], p.accent)
      kit.box([side * 0.22, 0.22, 0], [0.14, 0.18, 0.14], robot.faction === 'autobot' ? p.primary : p.secondary)
      kit.box([side * 0.22, 0.08, 0.01], [0.1, 0.1, 0.1], DARK)
    }
    if (robot.vehicleForm === 'tank') kit.cylinder([0.22, 0.24, 0.12], 0.035, 0.035, 0.2, 6, p.accent, { axis: 'z' })
  },
  legs(kit, robot) {
    const p = robot.palette
    for (const side of [-1, 1]) {
      kit.box([side * 0.12, 0.56, 0], [0.14, 0.18, 0.16], p.accent)
      kit.box([side * 0.12, 0.3, 0], [0.18, 0.32, 0.2], p.secondary)
      kit.box([side * 0.12, 0.05, 0.04], [0.2, 0.1, 0.28], DARK)
      if (robot.vehicleForm === 'tank') kit.box([side * 0.215, 0.3, 0], [0.03, 0.3, 0.22], DARK)
      else if (robot.vehicleForm === 'jet') kit.prism([side * 0.12, 0.42, -0.12], [[0, 0], [0.02, 0], [0, 0.16]], 0.02, p.secondary, [0, Math.PI / 2, 0])
      else if (robot.vehicleForm !== 'cassette')
        kit.cylinder([side * 0.225, 0.22, 0.02], 0.07, 0.07, 0.05, 8, TIRE, { axis: 'x', cap: p.accent })
    }
  },
}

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
}

// —— 空箱彩蛋 ——

const EGG_BUILDERS: Record<BoxEgg['kind'], (kit: MeshKit, color: string) => void> = {
  crab(kit, color) {
    kit.sphere([0, 0.14, 0], [0.2, 0.1, 0.16], color, 3, 8)
    for (const side of [-1, 1]) {
      kit.sphere([side * 0.26, 0.2, 0.14], [0.08, 0.06, 0.06], color, 3, 6)
      for (let i = 0; i < 3; i++) kit.box([side * 0.22, 0.06, -0.06 + i * 0.07], [0.14, 0.03, 0.03], color)
      kit.sphere([side * 0.06, 0.28, 0.1], [0.03, 0.04, 0.03], WHITE, 2, 5)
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
    for (const [x, y, z, r] of balls) kit.sphere([x, y, z], [r, r, r], color, 3, 6)
  },
  starfish(kit, color) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      kit.prism([0, 0.05, 0], [[-0.07, 0], [0.07, 0], [0, 0.3]], 0.08, color, [-Math.PI / 2, 0, a])
    }
    kit.sphere([0, 0.06, 0], [0.09, 0.05, 0.09], color, 2, 6)
  },
  sticker(kit, color) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      kit.prism([0, 0.3, 0], [[-0.08, 0], [0.08, 0], [0, 0.22]], 0.02, color, [0, 0, a])
    }
    kit.box([0, 0.3, 0], [0.18, 0.18, 0.025], WHITE)
  },
  duck(kit, color) {
    kit.sphere([0, 0.14, 0], [0.18, 0.13, 0.22], color, 3, 8)
    kit.sphere([0, 0.32, 0.1], [0.1, 0.1, 0.1], color, 3, 6)
    kit.box([0, 0.3, 0.22], [0.08, 0.03, 0.08], '#f08a2b')
    for (const x of [-0.04, 0.04]) kit.box([x, 0.36, 0.19], [0.02, 0.02, 0.02], DARK)
  },
  sock(kit, color) {
    kit.box([0, 0.3, -0.05], [0.14, 0.42, 0.12], color)
    kit.box([0, 0.08, 0.06], [0.14, 0.12, 0.3], color)
    for (const y of [0.42, 0.34]) kit.box([0, y, -0.05], [0.145, 0.03, 0.125], WHITE)
  },
}

/** 一件玩具的占位模型（零件、整车、整只恐龙）。 */
export function toyKit(toy: Toy): MeshKit {
  const kit = new MeshKit()
  if (toy.mecha) PART_BUILDERS[toy.mecha.part](kit, toy.mecha.robot)
  else if (toy.car) CAR_BUILDERS[toy.car.body](kit, toy.palette)
  else if (toy.dino) DINO_BUILDERS[toy.dino.kind](kit, toy.palette)
  return kit
}

/** 机甲变成车以后的样子（按 `vehicleForm` 查表）。 */
export function vehicleKit(robot: MechaRobot): MeshKit {
  const kit = new MeshKit()
  VEHICLE_FORM_BUILDERS[robot.vehicleForm](kit, robot.palette)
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
