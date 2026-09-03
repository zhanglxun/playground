import type { DecorationDefinition } from '../../domain/decorations/Decoration'

/**
 * 热带环礁乐园的可摆放装饰 —— **批次 D**（M12 §6.1 / §6.2 的两张表）。
 *
 * ⚠ 别和背景植被搞混。这里是**玩家能在建造菜单里买、能摆、能拆**的装饰，走
 * `DECORATION_MODEL_REGISTRY`（模型在 `src/rendering/decorations/decorationModels/
 * atollCoralModels.ts` 与 `atollBayResortModels.ts`）；岸线椰林、北坡树林、近岸礁石
 * 是 `createAtollLagoonWorld.ts` 里铺的 `InstancedMesh` 背景，玩家碰不到。两者归属
 * 不同，M12 §4.2 的表里写了这条边界。
 *
 * **定价与魅力的定档**（照新西兰的档位，便于跨主题横向比较）：
 *
 * | 档 | 造价 | charm / radius | 谁 |
 * |---|---|---|---|
 * | 成区核心 | 45–60 | 9–11 / 5 | 珊瑚花园、热带花门 |
 * | 中件 | 20–34 | 5–7 / 3 | 望远镜、潮池、浮标串、酒水车、冲浪板架 |
 * | 小件 | 10–18 | 2–4 / 2 | 观景牌、贝壳椅、躺椅、遮阳伞、沙堡 |
 *
 * 每区各留了一件 2 格的大件（珊瑚花园 2×2、热带花门 2×1）——`zoneDetection` 要
 * `minCount: 4`，全是 1×1 的小件会让成区退化成"在地上撒四个点"，玩家读不出这是
 * 一个"区"。
 */
export const ATOLL_LAGOON_DECORATIONS = {
  // —— 🪸 珊瑚探秘区（M12 §6.1）
  'coral-garden': {
    id: 'coral-garden',
    category: 'decoration',
    name: '珊瑚花园',
    menuIcon: '🪸',
    description: '红、橙、紫三色珊瑚聚成的一丛花园，珊瑚探秘区的视觉核心。',
    buildCost: 56,
    refundRate: 0.5,
    footprint: { width: 2, height: 2 },
    zonePackId: 'coral-discovery',
    charm: 11,
    charmRadius: 5,
    modelKey: 'atoll-coral-garden',
  },
  'diving-telescope': {
    id: 'diving-telescope',
    category: 'decoration',
    name: '潜水望远镜',
    menuIcon: '🔭',
    description: '架在岸边的观景望远镜，游客可以停下来看一眼礁湖。',
    buildCost: 30,
    refundRate: 0.5,
    footprint: { width: 1, height: 1 },
    zonePackId: 'coral-discovery',
    charm: 6,
    charmRadius: 3,
    interaction: 'photo',
    modelKey: 'atoll-diving-telescope',
  },
  'turtle-sign': {
    id: 'turtle-sign',
    category: 'decoration',
    name: '海龟观景牌',
    menuIcon: '🐢',
    description: '介绍礁湖海龟的木质科普牌。',
    buildCost: 16,
    refundRate: 0.5,
    footprint: { width: 1, height: 1 },
    zonePackId: 'coral-discovery',
    charm: 4,
    charmRadius: 2,
    modelKey: 'atoll-turtle-sign',
  },
  'tide-pool': {
    id: 'tide-pool',
    category: 'decoration',
    name: '礁石潮池',
    menuIcon: '⭐',
    description: '礁石围出的一汪浅水，退潮后留下海星和小鱼。',
    buildCost: 34,
    refundRate: 0.5,
    footprint: { width: 1, height: 1 },
    zonePackId: 'coral-discovery',
    charm: 7,
    charmRadius: 3,
    modelKey: 'atoll-tide-pool',
  },
  'buoy-string': {
    id: 'buoy-string',
    category: 'decoration',
    name: '彩色浮标串',
    menuIcon: '🛟',
    description: '一串彩色浮标，入夜后泛起微光——**比酒店和路灯暗**，只做点缀。',
    buildCost: 24,
    refundRate: 0.5,
    footprint: { width: 1, height: 1 },
    zonePackId: 'coral-discovery',
    charm: 5,
    charmRadius: 3,
    animated: true,
    nightGlow: true,
    modelKey: 'atoll-buoy-string',
  },
  'shell-bench': {
    id: 'shell-bench',
    category: 'decoration',
    name: '贝壳座椅',
    menuIcon: '🐚',
    description: '贝壳造型的小座椅，供游客歇脚。',
    buildCost: 12,
    refundRate: 0.5,
    footprint: { width: 1, height: 1 },
    zonePackId: 'coral-discovery',
    charm: 3,
    charmRadius: 2,
    modelKey: 'atoll-shell-bench',
  },

  // —— 🌴 海湾度假区（M12 §6.2）
  'palm-lounger': {
    id: 'palm-lounger',
    category: 'decoration',
    name: '棕榈躺椅组',
    menuIcon: '🏖️',
    description: '两张沙滩躺椅配一棵小棕榈，度假区的休憩核心。',
    buildCost: 18,
    refundRate: 0.5,
    footprint: { width: 1, height: 1 },
    zonePackId: 'bay-resort',
    charm: 4,
    charmRadius: 2,
    modelKey: 'atoll-palm-lounger',
  },
  'striped-parasol': {
    id: 'striped-parasol',
    category: 'decoration',
    name: '条纹遮阳伞',
    menuIcon: '⛱️',
    description: '红白条纹的沙滩伞，给画面添一块高饱和的色彩节点。',
    buildCost: 14,
    refundRate: 0.5,
    footprint: { width: 1, height: 1 },
    zonePackId: 'bay-resort',
    charm: 3,
    charmRadius: 2,
    modelKey: 'atoll-striped-parasol',
  },
  sandcastle: {
    id: 'sandcastle',
    category: 'decoration',
    name: '沙堡',
    menuIcon: '🏰',
    description: '带塔楼和小旗的沙堡，孩子们的作品。',
    buildCost: 10,
    refundRate: 0.5,
    footprint: { width: 1, height: 1 },
    zonePackId: 'bay-resort',
    charm: 2,
    charmRadius: 2,
    modelKey: 'atoll-sandcastle',
  },
  'surfboard-rack': {
    id: 'surfboard-rack',
    category: 'decoration',
    name: '冲浪板架',
    menuIcon: '🏄',
    description: '斜靠着几块彩色冲浪板的木架，海湾的运动气息。',
    buildCost: 26,
    refundRate: 0.5,
    footprint: { width: 1, height: 1 },
    zonePackId: 'bay-resort',
    charm: 5,
    charmRadius: 3,
    modelKey: 'atoll-surfboard-rack',
  },
  'flower-arch': {
    id: 'flower-arch',
    category: 'decoration',
    name: '热带花门',
    menuIcon: '🌺',
    description: '缀满热带花的拱门，适合架在步道或酒店入口。',
    buildCost: 46,
    refundRate: 0.5,
    footprint: { width: 2, height: 1 },
    zonePackId: 'bay-resort',
    charm: 9,
    charmRadius: 5,
    modelKey: 'atoll-flower-arch',
  },
  'cocktail-cart': {
    id: 'cocktail-cart',
    category: 'decoration',
    name: '鸡尾酒小车',
    menuIcon: '🍹',
    description: '带遮阳顶的小推车，摆一排热带果饮。',
    buildCost: 32,
    refundRate: 0.5,
    footprint: { width: 1, height: 1 },
    zonePackId: 'bay-resort',
    charm: 6,
    charmRadius: 3,
    modelKey: 'atoll-cocktail-cart',
  },
} as const satisfies Record<string, DecorationDefinition>

export const ATOLL_LAGOON_DECORATION_MODEL_KEYS = Object.values(ATOLL_LAGOON_DECORATIONS).map(
  ({ modelKey }) => modelKey,
)
