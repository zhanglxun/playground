import type { FishShape } from './fishModels'

/**
 * 普通鱼身子的「解剖表」（规划 1.14.0 B1a）：一条鱼从鼻尖到尾柄的截面表和整体高宽。
 *
 * 以前这些散在 `fishGeometry` 里的一串 `if (shape === …)`；现在抽成数据，**新鱼只填一行**：
 * 给 `FishLook.variant`（图鉴/举鱼时的模型变体）起个名字，在 `BODY_OVERRIDES` 里写它的截面，
 * 不用再改几何函数。已有鱼的截面和数值一字不动（单测对着几何哈希守着）。
 *
 * 截面 `[z, 体高倍数, 体宽倍数]`：z 从鼻尖（正）到尾柄（负），倍数乘以 `height` / `width`。
 */
export type BodyRing = readonly [z: number, height: number, width: number]

export interface BodyAnatomy {
  rings: readonly BodyRing[]
  /** 最粗处的半高、半宽（模型坐标，鱼长约 1）。 */
  height: number
  width: number
  /** 尾鳍：默认深叉；圆尾（小丑鱼、刺鲀）、浅叉（雀鲷、倒吊）。 */
  tail?: 'round' | 'shallow'
  /** 背鳍：默认一片三角；`long` 是从头顶一直拖到尾柄的连续背鳍（鬼头刀）。 */
  dorsal?: 'long'
}

const DEFAULT_RINGS: readonly BodyRing[] = [
  [0.36, 0.55, 0.6],
  [0.14, 1, 1],
  [-0.12, 0.85, 0.85],
  [-0.32, 0.42, 0.5],
  [-0.42, 0.2, 0.25],
]

const TUNA_FAMILY: readonly FishShape[] = ['tuna', 'bluefin', 'yellowfin']

/** 各形状的截面（没写的用 `DEFAULT_RINGS`）。 */
const SHAPE_RINGS: Partial<Record<FishShape, readonly BodyRing[]>> = {
  shark: [
    [0.47, 0.7, 1.2],
    [0.28, 0.95, 1.15],
    [0, 1, 1],
    [-0.28, 0.5, 0.6],
    [-0.43, 0.15, 0.22],
  ],
  'blue-shark': [
    [0.4, 0.36, 0.42],
    [0.2, 0.85, 0.8],
    [0, 1, 1],
    [-0.28, 0.45, 0.5],
    [-0.43, 0.15, 0.2],
  ],
  tuna: [
    [0.36, 0.45, 0.6],
    [0.12, 1, 1],
    [-0.08, 0.9, 0.9],
    [-0.32, 0.3, 0.35],
    [-0.47, 0.08, 0.15],
  ],
  salmon: [
    [0.39, 0.6, 0.65],
    [0.19, 0.85, 0.9],
    [-0.08, 0.9, 1],
    [-0.32, 0.55, 0.6],
    [-0.44, 0.25, 0.3],
  ],
  lantern: [
    [0.37, 0.8, 0.7],
    [0.21, 1.25, 1.3],
    [-0.06, 1.1, 1.25],
    [-0.28, 0.55, 0.6],
    [-0.4, 0.15, 0.2],
  ],
}
SHAPE_RINGS.bluefin = SHAPE_RINGS.tuna
SHAPE_RINGS.yellowfin = SHAPE_RINGS.tuna
SHAPE_RINGS.cod = SHAPE_RINGS.salmon

function heightOf(shape: FishShape): number {
  if (shape === 'shark') return 0.13
  return TUNA_FAMILY.includes(shape) ? 0.23 : 0.2
}

function widthOf(shape: FishShape): number {
  if (shape === 'shark') return 0.2
  if (shape === 'lantern') return 0.16
  return TUNA_FAMILY.includes(shape) ? 0.15 : 0.09
}

/**
 * 新鱼的身子：key 是 `FishLook.body`（造模型时作为 `variant` 传进来），只对 `fish` 形状生效
 * （水下的影子、图标、预览取景都按 `fish` 走）。新鱼只在这里填一行。
 */
export const BODY_OVERRIDES: Record<string, BodyAnatomy> = {
  // 石斑鱼：粗壮敦实，大头大嘴，身子最粗的地方靠前。
  grouper: {
    rings: [
      [0.4, 0.62, 0.7],
      [0.17, 1, 1],
      [-0.1, 0.92, 0.95],
      [-0.3, 0.55, 0.6],
      [-0.42, 0.3, 0.32],
    ],
    height: 0.24,
    width: 0.12,
  },
  // 蝴蝶鱼：又扁又高的圆盘身，尖尖的小嘴。
  butterfly: {
    rings: [
      [0.36, 0.38, 0.45],
      [0.14, 1, 1],
      [-0.08, 0.95, 0.95],
      [-0.28, 0.55, 0.55],
      [-0.4, 0.22, 0.25],
    ],
    height: 0.3,
    width: 0.075,
  },
  // 神仙鱼：三角形的高身子，背鳍和臀鳍向后拖。
  angel: {
    rings: [
      [0.34, 0.45, 0.5],
      [0.1, 1, 1],
      [-0.12, 0.8, 0.85],
      [-0.3, 0.4, 0.45],
      [-0.4, 0.18, 0.2],
    ],
    height: 0.33,
    width: 0.07,
  },
  // 箱鲀：方方正正像个小盒子，前后都收得很快。
  boxy: {
    rings: [
      [0.38, 0.75, 0.8],
      [0.2, 1, 1],
      [-0.12, 1, 1],
      [-0.3, 0.92, 0.92],
      [-0.42, 0.45, 0.45],
    ],
    height: 0.2,
    width: 0.16,
  },
  // ——— 8 种共用网格的鱼各自的身子（规划 1.14.0 B1b）———
  // 高、宽都沿用共用网格的 0.2 / 0.09，截面倍数不超过 1：包围盒不变，水下剪影的比例表不用动。
  // 小丑鱼：圆胖，最粗处靠前，尾柄短，圆尾。
  clown: {
    rings: [
      [0.38, 0.62, 0.66],
      [0.15, 1, 1],
      [-0.1, 0.95, 0.95],
      [-0.3, 0.6, 0.65],
      [-0.42, 0.32, 0.36],
    ],
    height: 0.2,
    width: 0.09,
    tail: 'round',
  },
  // 刺鲀（鼓气变体）：近乎圆球，嘴小，圆尾。
  puffer: {
    rings: [
      [0.36, 0.72, 0.74],
      [0.14, 1, 1],
      [-0.1, 1, 1],
      [-0.28, 0.72, 0.72],
      [-0.4, 0.32, 0.32],
    ],
    height: 0.2,
    width: 0.09,
    tail: 'round',
  },
  // 狮子鱼（扇鳍变体）：头大身子渐细，尾柄细。
  fan: {
    rings: [
      [0.4, 0.56, 0.6],
      [0.18, 1, 1],
      [-0.1, 0.84, 0.86],
      [-0.3, 0.5, 0.55],
      [-0.42, 0.22, 0.25],
    ],
    height: 0.2,
    width: 0.09,
  },
  // 镰鱼（长丝变体）：圆盘身，吻部向前伸成一根小管子。
  filament: {
    rings: [
      [0.43, 0.26, 0.3],
      [0.16, 1, 1],
      [-0.1, 0.95, 0.95],
      [-0.3, 0.5, 0.5],
      [-0.42, 0.2, 0.22],
    ],
    height: 0.2,
    width: 0.09,
  },
  // 蓝倒吊：椭圆侧扁，浅叉尾。
  tang: {
    rings: [
      [0.38, 0.5, 0.55],
      [0.14, 1, 1],
      [-0.12, 0.92, 0.92],
      [-0.3, 0.5, 0.52],
      [-0.42, 0.22, 0.25],
    ],
    height: 0.2,
    width: 0.09,
    tail: 'shallow',
  },
  // 鬼头刀：额头高高隆起（前面几站又高又窄），背鳍从头顶连到尾柄。
  mahi: {
    rings: [
      [0.38, 0.88, 0.5],
      [0.2, 1, 0.85],
      [-0.05, 0.82, 0.88],
      [-0.3, 0.4, 0.5],
      [-0.43, 0.16, 0.2],
    ],
    height: 0.2,
    width: 0.09,
    dorsal: 'long',
  },
  // 沙丁鱼：细长的纺锤，最粗处在中间偏后。
  sardine: {
    rings: [
      [0.41, 0.5, 0.56],
      [0.18, 0.88, 0.9],
      [-0.06, 1, 1],
      [-0.28, 0.62, 0.64],
      [-0.43, 0.24, 0.28],
    ],
    height: 0.2,
    width: 0.09,
    tail: 'shallow',
  },
  // 雀鲷：小而圆，尾柄短，浅叉尾。
  damsel: {
    rings: [
      [0.36, 0.66, 0.7],
      [0.14, 1, 1],
      [-0.12, 0.9, 0.94],
      [-0.3, 0.5, 0.55],
      [-0.42, 0.28, 0.3],
    ],
    height: 0.2,
    width: 0.09,
    tail: 'shallow',
  },
  // 鹦嘴鱼（内容扩充 5）：圆钝的大头（嘴是一张“鸟嘴”），身子厚实，浅叉尾。
  parrot: {
    rings: [
      [0.38, 0.7, 0.72],
      [0.16, 1, 1],
      [-0.1, 0.95, 0.95],
      [-0.3, 0.55, 0.6],
      [-0.42, 0.3, 0.32],
    ],
    height: 0.22,
    width: 0.11,
    tail: 'shallow',
  },
  // 红鲷鱼（内容扩充 5）：额头斜斜往上隆，背高高拱起，尾柄细。
  snapper: {
    rings: [
      [0.4, 0.5, 0.55],
      [0.18, 0.95, 0.9],
      [-0.06, 1, 1],
      [-0.3, 0.5, 0.55],
      [-0.43, 0.2, 0.24],
    ],
    height: 0.24,
    width: 0.1,
  },
  // 梭鱼：又细又长的鱼雷身子，尖尖的长嘴，背和腹都很薄。
  barracuda: {
    rings: [
      [0.42, 0.3, 0.35],
      [0.22, 0.75, 0.75],
      [0, 1, 1],
      [-0.25, 0.7, 0.7],
      [-0.46, 0.14, 0.18],
    ],
    height: 0.15,
    width: 0.1,
  },
}

export function bodyAnatomy(shape: FishShape, variant = ''): BodyAnatomy {
  const override = shape === 'fish' ? BODY_OVERRIDES[variant] : undefined
  if (override) return override
  return {
    rings: SHAPE_RINGS[shape] ?? DEFAULT_RINGS,
    height: heightOf(shape),
    width: widthOf(shape),
  }
}
