import {
  CAR_NAMES,
  DINO_NAMES,
  EGG_LINES,
  EGG_NAMES,
  PART_NAMES,
  ROBOT_NAMES,
  SERIES_NAMES,
  SPACE_NAMES,
} from './toyNames'

/**
 * 盲盒的玩具表（规划 1.15.0 B1 + 后续角色扩充）：机甲（mecha）21 台 × 4 零件 = 84、赛车 12、
 * 恐龙 10，共 106 件货轮盲盒玩具；另加 8 件航天（回收舱）与 6 种空箱彩蛋。名字只从 `toyNames.ts` 取。
 *
 * 模型均为 `MeshKit` 参数化低模（`toyModels.ts` / `robotModels.ts`），**旧 id 不会变**。
 */

export type ToySeries = 'mecha' | 'car' | 'dino' | 'space'
export type SpaceKind = 'rocket' | 'heavy' | 'satellite' | 'astronaut' | 'rover' | 'station' | 'lander'
export type ToyTier = 'common' | 'rare' | 'hidden'
export type MechaPart = 'head' | 'torso' | 'arms' | 'legs'
export type Faction = 'autobot' | 'decepticon'
export type VehicleForm =
  | 'truck'
  | 'compact-car'
  | 'ambulance'
  | 'tank'
  | 'jet'
  | 'cassette'
  | 'laser-cannon'
  | 'muscle-car'
  | 'helicopter'
  | 'sports-car'
  | 'super-car'
  | 'hatchback'
  | 'mecha-trex'
  | 'heavy-jet'
  | 'future-truck'
  | 'gorilla'
  | 'space-jet'
  | 'mecha-triceratops'
  | 'mecha-bronto'
export type CarBody = 'sports' | 'offroad' | 'formula' | 'rally' | 'pickup' | 'hotrod' | 'buggy'
export type DinoKind =
  | 'trex'
  | 'triceratops'
  | 'stegosaurus'
  | 'brachiosaurus'
  | 'pterosaur'
  | 'raptor'
  | 'ankylosaurus'
  | 'spinosaurus'
  | 'parasaurolophus'
  | 'baby'
export type EggKind = 'crab' | 'bubbles' | 'starfish' | 'sticker' | 'duck' | 'sock'

/** 一件玩具的配色：主色、副色、点缀（金属件、车窗）、细节（眼睛、灯）。 */
export interface ToyPalette {
  primary: string
  secondary: string
  accent: string
  trim: string
}

/** 阵营徽记的颜色：autobot 红色系，decepticon 紫色系（单测守着）。 */
export const FACTION_EMBLEMS: Record<Faction, string> = {
  autobot: '#d8232a',
  decepticon: '#6b3fa0',
}

export interface MechaRobot {
  /** 1～21，零件 id 里的编号。 */
  index: number
  id: string
  faction: Faction
  robotName: string
  /** 变形以后是什么：车形态的几何按它查表（`VEHICLE_FORM_BUILDERS`），名字、配色都要对得上。 */
  vehicleForm: VehicleForm
  palette: ToyPalette
  /** 首领与强力角色零件是稀有，其余普通。 */
  tier: Exclude<ToyTier, 'hidden'>
}

/**
 * 21 台角色，顺序同 `ROBOT_NAMES`（1～6 为首版，7～21 为后续扩充，旧 id 不变）。
 * 配色和变形形态均按经典动画 / 电影形象设定。
 */
export const MECHA_ROBOTS: readonly MechaRobot[] = (
  [
    // 1–6: original roster
    {
      faction: 'autobot',
      vehicleForm: 'truck',
      tier: 'rare',
      palette: { primary: '#d42a2a', secondary: '#2a55c4', accent: '#c8ccd4', trim: '#8fd3ff' },
    },
    {
      faction: 'autobot',
      vehicleForm: 'compact-car',
      tier: 'common',
      palette: { primary: '#f6c915', secondary: '#1d1d1f', accent: '#9aa4ae', trim: '#4fb3e8' },
    },
    {
      faction: 'autobot',
      vehicleForm: 'ambulance',
      tier: 'common',
      palette: { primary: '#f4f4f2', secondary: '#d42a2a', accent: '#8a929c', trim: '#6fc2ff' },
    },
    {
      faction: 'decepticon',
      vehicleForm: 'tank',
      tier: 'rare',
      palette: { primary: '#b9bec6', secondary: '#6b3fa0', accent: '#4a4d55', trim: '#e0473a' },
    },
    {
      faction: 'decepticon',
      vehicleForm: 'jet',
      tier: 'common',
      palette: { primary: '#d8dde3', secondary: '#d42a2a', accent: '#2f5fbf', trim: '#e0473a' },
    },
    {
      faction: 'decepticon',
      vehicleForm: 'cassette',
      tier: 'common',
      palette: { primary: '#2c3f8f', secondary: '#9aa3b0', accent: '#e7c13a', trim: '#e0473a' },
    },
    // 7: Skywarp
    {
      faction: 'decepticon',
      vehicleForm: 'jet',
      tier: 'common',
      palette: { primary: '#23262f', secondary: '#7d3cc4', accent: '#b9c0ca', trim: '#e8b632' },
    },
    // 8: Thundercracker
    {
      faction: 'decepticon',
      vehicleForm: 'jet',
      tier: 'common',
      palette: { primary: '#2b73c9', secondary: '#262b35', accent: '#cdd4dc', trim: '#e23b32' },
    },
    // 9: Shockwave
    {
      faction: 'decepticon',
      vehicleForm: 'laser-cannon',
      tier: 'rare',
      palette: { primary: '#753bb5', secondary: '#a470d8', accent: '#c5ccd4', trim: '#f7d83b' },
    },
    // 10: Shatter
    {
      faction: 'decepticon',
      vehicleForm: 'muscle-car',
      tier: 'common',
      palette: { primary: '#c9262e', secondary: '#2b303a', accent: '#b4bcc6', trim: '#53a8d8' },
    },
    // 11: Dropkick
    {
      faction: 'decepticon',
      vehicleForm: 'helicopter',
      tier: 'common',
      palette: { primary: '#2a60b0', secondary: '#323844', accent: '#b8c0c8', trim: '#e6493e' },
    },
    // 12: Sideswipe
    {
      faction: 'autobot',
      vehicleForm: 'sports-car',
      tier: 'common',
      palette: { primary: '#dc2b26', secondary: '#252932', accent: '#f0f2f5', trim: '#8cd8f4' },
    },
    // 13: Sunstreaker
    {
      faction: 'autobot',
      vehicleForm: 'super-car',
      tier: 'common',
      palette: { primary: '#f4c41c', secondary: '#23262e', accent: '#cfd5dc', trim: '#d6332c' },
    },
    // 14: Cliffjumper
    {
      faction: 'autobot',
      vehicleForm: 'hatchback',
      tier: 'common',
      palette: { primary: '#d92b27', secondary: '#4d5562', accent: '#c8cfd6', trim: '#7ad0f5' },
    },
    // 15: Grimlock
    {
      faction: 'autobot',
      vehicleForm: 'mecha-trex',
      tier: 'rare',
      palette: { primary: '#b4bcc6', secondary: '#e6b422', accent: '#282c36', trim: '#e85a24' },
    },
    // 16: Blitzwing
    {
      faction: 'decepticon',
      vehicleForm: 'heavy-jet',
      tier: 'rare',
      palette: { primary: '#ccb47a', secondary: '#6c3ea8', accent: '#3a404c', trim: '#e8453c' },
    },
    // 17: Rodimus Prime
    {
      faction: 'autobot',
      vehicleForm: 'future-truck',
      tier: 'rare',
      palette: { primary: '#d0282a', secondary: '#f27822', accent: '#f6c828', trim: '#3a3f4a' },
    },
    // 18: Optimus Primal
    {
      faction: 'autobot',
      vehicleForm: 'gorilla',
      tier: 'rare',
      palette: { primary: '#262a33', secondary: '#c8cfd8', accent: '#2852a8', trim: '#4de09a' },
    },
    // 19: Jetfire
    {
      faction: 'autobot',
      vehicleForm: 'space-jet',
      tier: 'rare',
      palette: { primary: '#f2f4f7', secondary: '#d42c2c', accent: '#2b313d', trim: '#5ac8fa' },
    },
    // 20: Slag
    {
      faction: 'autobot',
      vehicleForm: 'mecha-triceratops',
      tier: 'common',
      palette: { primary: '#b4bcc6', secondary: '#cf2d2b', accent: '#e6b626', trim: '#2a2f3a' },
    },
    // 21: Sludge
    {
      faction: 'autobot',
      vehicleForm: 'mecha-bronto',
      tier: 'common',
      palette: { primary: '#a5adb8', secondary: '#e5b524', accent: '#282d36', trim: '#cf302e' },
    },
  ] as const
).map((robot, i) => ({ ...robot, index: i + 1, id: `mecha-${i + 1}`, robotName: ROBOT_NAMES[i]! }))

export const MECHA_PARTS: readonly MechaPart[] = ['head', 'torso', 'arms', 'legs']

export interface Toy {
  id: string
  series: ToySeries
  tier: ToyTier
  name: string
  palette: ToyPalette
  /** 卡片和图鉴里的小图标。 */
  emoji: string
  /** 图鉴里没拿到时的一句话 / 拿到后的观察笔记。 */
  hint: string
  mecha?: { robot: MechaRobot; part: MechaPart }
  car?: { body: CarBody }
  dino?: { kind: DinoKind }
  space?: { kind: SpaceKind }
}

const GOLD: ToyPalette = { primary: '#f3c54a', secondary: '#c98a1c', accent: '#fff2b0', trim: '#7a4b12' }

const MECHA_TOYS: Toy[] = MECHA_ROBOTS.flatMap((robot) =>
  MECHA_PARTS.map((part) => ({
    id: `${robot.id}-${part}`,
    series: 'mecha' as const,
    tier: robot.tier,
    name: `${robot.robotName} · ${PART_NAMES[part]}`,
    palette: robot.palette,
    emoji: '🤖',
    hint: `${robot.robotName}的${PART_NAMES[part]}。集齐 4 个零件，就能拼出一整台${robot.robotName}。`,
    mecha: { robot, part },
  })),
)

const CAR_ROWS: readonly [CarBody, ToyTier, ToyPalette][] = [
  ['sports', 'common', { primary: '#e0352b', secondary: '#ffffff', accent: '#2a2d33', trim: '#ffd84a' }],
  ['offroad', 'common', { primary: '#3f9a4a', secondary: '#f2c230', accent: '#2a2d33', trim: '#ffffff' }],
  ['sports', 'common', { primary: '#f6c915', secondary: '#2a55c4', accent: '#2a2d33', trim: '#ffffff' }],
  ['rally', 'common', { primary: '#c8742c', secondary: '#6b4a2f', accent: '#2a2d33', trim: '#ffe08a' }],
  ['formula', 'common', { primary: '#2f7fd1', secondary: '#ffffff', accent: '#2a2d33', trim: '#ff5a3c' }],
  ['rally', 'common', { primary: '#f4f4f2', secondary: '#2f7fd1', accent: '#2a2d33', trim: '#e0352b' }],
  ['pickup', 'rare', { primary: '#f08a2b', secondary: '#2a2d33', accent: '#c8ccd4', trim: '#ffd84a' }],
  ['hotrod', 'rare', { primary: '#22252b', secondary: '#ff6a1a', accent: '#c8ccd4', trim: '#ffd84a' }],
  ['buggy', 'rare', { primary: '#22b3a6', secondary: '#ffe08a', accent: '#2a2d33', trim: '#ff7aa8' }],
  ['sports', 'rare', { primary: '#8e5ad1', secondary: '#ffd1f0', accent: '#2a2d33', trim: '#7ff0ff' }],
  ['sports', 'hidden', GOLD],
  ['pickup', 'hidden', GOLD],
]

const CAR_TOYS: Toy[] = CAR_ROWS.map(([body, tier, palette], i) => {
  const number = String(i + 1).padStart(2, '0')
  const name = CAR_NAMES[i]!
  return {
    id: tier === 'hidden' ? `car-${number}-gold` : `car-${number}`,
    series: 'car' as const,
    tier,
    name,
    palette,
    emoji: '🏎️',
    hint:
      tier === 'hidden'
        ? `隐藏款！金光闪闪的${name}，很难开到。`
        : `一辆小赛车：${name}。`,
    car: { body },
  }
})

const DINO_ROWS: readonly [DinoKind, ToyTier, ToyPalette][] = [
  ['trex', 'rare', { primary: '#4f8f3a', secondary: '#c9d96a', accent: '#f4f1e6', trim: '#e0473a' }],
  ['triceratops', 'common', { primary: '#d98a3a', secondary: '#f2d9a0', accent: '#f4f1e6', trim: '#2a2d33' }],
  ['stegosaurus', 'common', { primary: '#5aa36a', secondary: '#e05a3a', accent: '#f4f1e6', trim: '#2a2d33' }],
  ['brachiosaurus', 'common', { primary: '#7aa0c8', secondary: '#c8dcef', accent: '#f4f1e6', trim: '#2a2d33' }],
  ['pterosaur', 'common', { primary: '#c8644a', secondary: '#f2b06a', accent: '#f4f1e6', trim: '#2a2d33' }],
  ['raptor', 'common', { primary: '#8a6a4a', secondary: '#e8c48a', accent: '#f4f1e6', trim: '#2a2d33' }],
  ['ankylosaurus', 'rare', { primary: '#6b7a4a', secondary: '#c8b46a', accent: '#f4f1e6', trim: '#2a2d33' }],
  ['spinosaurus', 'rare', { primary: '#3a7a8a', secondary: '#e8784a', accent: '#f4f1e6', trim: '#2a2d33' }],
  ['parasaurolophus', 'rare', { primary: '#9a6ac8', secondary: '#f2d06a', accent: '#f4f1e6', trim: '#2a2d33' }],
  ['baby', 'hidden', GOLD],
]

const DINO_TOYS: Toy[] = DINO_ROWS.map(([kind, tier, palette], i) => {
  const number = String(i + 1).padStart(2, '0')
  const name = DINO_NAMES[i]!
  return {
    id: tier === 'hidden' ? `dino-${number}-gold` : `dino-${number}`,
    series: 'dino' as const,
    tier,
    name,
    palette,
    emoji: kind === 'brachiosaurus' ? '🦕' : '🦖',
    hint:
      tier === 'hidden'
        ? '隐藏款！一只从金蛋里孵出来的小恐龙。'
        : `一只小恐龙玩具：${name}。`,
    dino: { kind },
  }
})

const SPACE_ROWS: readonly [SpaceKind, ToyTier, ToyPalette][] = [
  ['rocket', 'common', { primary: '#f1f4f6', secondary: '#1d4f86', accent: '#f08a24', trim: '#d9473a' }],
  ['satellite', 'common', { primary: '#c8a24a', secondary: '#e8e2d0', accent: '#2c4f9a', trim: '#6b7a86' }],
  ['astronaut', 'common', { primary: '#2a6fb5', secondary: '#8d949b', accent: '#f08a24', trim: '#d9473a' }],
  ['rover', 'common', { primary: '#d9d2c0', secondary: '#b9553a', accent: '#f2c230', trim: '#434d56' }],
  ['heavy', 'rare', { primary: '#f1f4f6', secondary: '#2a2d33', accent: '#d9473a', trim: '#2a2d33' }],
  ['station', 'rare', { primary: '#e9eef2', secondary: '#1fa39a', accent: '#f2c230', trim: '#d9473a' }],
  ['lander', 'rare', { primary: '#c8a24a', secondary: '#e8e2d0', accent: '#2a6fb5', trim: '#434d56' }],
  ['rocket', 'hidden', GOLD],
]

const SPACE_TOYS: Toy[] = SPACE_ROWS.map(([kind, tier, palette], i) => {
  const number = String(i + 1).padStart(2, '0')
  const name = SPACE_NAMES[i]!
  return {
    id: tier === 'hidden' ? `space-${number}-gold` : `space-${number}`,
    series: 'space' as const,
    tier,
    name,
    palette,
    emoji: '🚀',
    hint:
      tier === 'hidden'
        ? '隐藏款！金光闪闪的登月火箭，很难从回收舱里开到。'
        : `一件航天玩具：${name}。只在发射回收舱里开得到。`,
    space: { kind },
  }
})

/** 全部玩具：机甲 84 + 赛车 12 + 恐龙 10 = 106 件货轮盲盒玩具，再加 8 件航天（只从发射回收舱开出来）。 */
export const TOYS: readonly Toy[] = [...MECHA_TOYS, ...CAR_TOYS, ...DINO_TOYS, ...SPACE_TOYS]

/** 货轮盲盒里开得到的 106 件（不含航天）：集齐时间模拟、发射台开放条件按它算。 */
export const BOX_TOYS: readonly Toy[] = TOYS.filter((toy) => toy.series !== 'space')

export const TOY_SERIES: readonly ToySeries[] = ['mecha', 'car', 'dino', 'space']

export const SERIES_EMOJI: Record<ToySeries | 'egg', string> = {
  mecha: '🤖',
  car: '🏎️',
  dino: '🦖',
  space: '🚀',
  egg: '🎁',
}

export interface BoxEgg {
  id: string
  kind: EggKind
  name: string
  line: string
  emoji: string
  color: string
}

const EGG_STYLE: Record<EggKind, [string, string]> = {
  crab: ['🦀', '#e8573a'],
  bubbles: ['🫧', '#bfe9ff'],
  starfish: ['⭐', '#ff9a4a'],
  sticker: ['✨', '#ffd84a'],
  duck: ['🦆', '#ffd23a'],
  sock: ['🧦', '#7fb6ff'],
}

/** 空箱彩蛋：空箱子也有戏，逗乐为主。 */
export const BOX_EGGS: readonly BoxEgg[] = (Object.keys(EGG_NAMES) as EggKind[]).map((kind) => ({
  id: `egg-${kind}`,
  kind,
  name: EGG_NAMES[kind],
  line: EGG_LINES[kind],
  emoji: EGG_STYLE[kind][0],
  color: EGG_STYLE[kind][1],
}))

/** 收集记在哪本：玩具 `toys`，彩蛋 `boxeggs`（各自一页，id 互不重复）。 */
export const TOY_COLLECTION = 'toys'
export const EGG_COLLECTION = 'boxeggs'

export const seriesName = (series: ToySeries | 'egg') => SERIES_NAMES[series]

export const toyById = (id: string): Toy | undefined => TOYS.find((toy) => toy.id === id)
