/**
 * 道路样式表。
 *
 * 外观和造价随样式变化；巡游车道还作为后续路线内容的选择标记，不改变通行和营业数值。寻路（`RoadPathfinder`）、连通性判定
 * （`ParkBuildSystem.refreshRoadConnections`）、游客移动速度一律不看样式——道路就是
 * 道路，铺哪一种都一样走得通。这条边界是刻意划的：一旦让样式影响数值，既有存档的
 * 园区收益平衡会被静默改写，而玩家换皮肤时并不预期这个后果。
 *
 * 新增样式时只需要在这张表里加一条，渲染层（`RoadRenderer`）按 `surface` 自行分批，
 * 建造菜单按 `ROAD_STYLES` 的顺序列卡片，存档不需要动版本号——`RoadCell.style` 是
 * 可选字段，读不到就落到 `DEFAULT_ROAD_STYLE_ID`。
 */
export type RoadStyleId = 'walkway' | 'grass-path' | 'boardwalk' | 'parade-lane'

export interface RoadStyleSurface {
  /** 铺装块颜色。 */
  readonly color: number
  /** 铺装块粗糙度。木栈道要略润，草垫要哑。 */
  readonly roughness: number
  /**
   * 铺装块占一格的边长比例。步行道 0.92 留出格缝；草径铺满 1.0，因为草垫之间不该
   * 有硬缝；木栈道 0.96。
   */
  readonly tileRatio: number
  /**
   * 铺装可见顶面相对 `groundSurfaceY` 的高度。**必须和建造网格线（+0.035）、本档的
   * 镶边顶面、以及其它档的各层顶面都错开**——正交相机下精确共面就是一整条闪烁带。
   */
  readonly topY: number
  /**
   * 铺装块厚度，**小于 `topY`**：块体的底面因此悬在地面之上一点点，而不是和地面精确
   * 共面。差值只有几个百分点、俯视看不出来，但省掉了"地面与块体底面共面"这一对。
   */
  readonly thickness: number
}

/**
 * 路缘／镶边。`null` 表示这一档不镶边（草径就是靠"没有硬边"和步行道拉开差别的）。
 */
export interface RoadStyleTrim {
  readonly color: number
  readonly roughness: number
  /** 镶边高度，中心落在 `height / 2`，顶面就是 `height`。 */
  readonly height: number
  /** 镶边宽度占一格的比例。压在铺装块外沿上，不得越出本格，越界会侵入相邻可建造格。 */
  readonly widthRatio: number
}

/**
 * 面层贴花：沿路铺一排小块，用来在正交俯视下把三档一眼分开。
 * 步行道没有（干净铺装），草径是零星踏石，木栈道是横向木板缝。
 */
export interface RoadStyleInlay {
  readonly color: number
  readonly roughness: number
  /** 每格铺几条／几块。 */
  readonly count: number
  /** 每块沿"排布方向"的长度比例。 */
  readonly lengthRatio: number
  /** 每块横向的宽度比例。 */
  readonly widthRatio: number
  /** 厚度，叠在铺装顶面之上。 */
  readonly thickness: number
  /**
   * `plank` 沿格子横向铺满、像木板；`stone` 是错落的方块踏石。
   * 两者的差别只在 `RoadRenderer` 怎么摆这几块，不在几何本身。
   */
  readonly layout: 'plank' | 'stone'
}

export interface RoadStyle {
  readonly id: RoadStyleId
  readonly label: string
  /** 建造菜单卡片上的图标。 */
  readonly icon: string
  /** 建造菜单卡片上的一句话说明。 */
  readonly description: string
  /** 每格造价。拆除返还固定为一半（向下取整，至少 1），见 `roadRefundPerCell`。 */
  readonly costPerCell: number
  readonly surface: RoadStyleSurface
  readonly trim: RoadStyleTrim | null
  readonly inlay: RoadStyleInlay | null
}

/** 老存档、以及任何读不出样式的道路格都落到这一档。 */
export const DEFAULT_ROAD_STYLE_ID: RoadStyleId = 'walkway'

/**
 * 三档道路，顺序即建造菜单里的展示顺序。
 *
 * 所有主题共用同一份配色——路铺在绿草上要能和草分开，铺在沙地上要能和沙分开，所以
 * 步行道取暖沙、草径取深过草皮一档的苔绿、木栈道取浅暖木色。三者在正交相机下的**明度**
 * 也刻意拉开（亮 / 暗 / 中），远看不靠色相也能分辨。
 */
export const ROAD_STYLES: readonly RoadStyle[] = [
  {
    id: 'walkway',
    label: '步行道',
    icon: '🛤️',
    description: '沙色铺装 · 配浅色路缘',
    costPerCell: 2,
    // 顶面 0.14、厚 0.12，和改造前逐位一致——既有存档里的路不能因为这次改动升高或降低。
    surface: { color: 0xe4c98e, roughness: 0.92, tileRatio: 0.92, topY: 0.14, thickness: 0.12 },
    /**
     * 路缘顶面 0.2，比路面 0.14 高出 0.06，是一道看得见的唇边；同时和路面、地面、
     * 建造网格线三者都不共面。改任何一个高度之前先确认另外两个。
     */
    trim: { color: 0xf3e8d2, roughness: 0.85, height: 0.2, widthRatio: 0.12 },
    inlay: null,
  },
  {
    id: 'grass-path',
    label: '草径',
    icon: '🌿',
    description: '压实草垫 · 嵌零星踏石',
    costPerCell: 1,
    // 比步行道薄一半、铺满整格：草径要读成"被踩实的一条草带"，不是"铺上去的板"。
    // 顶面 0.06 仍高于建造网格线的 0.035，不会打架。
    surface: { color: 0x6f8c4a, roughness: 0.96, tileRatio: 1.0, topY: 0.06, thickness: 0.05 },
    trim: null,
    inlay: {
      color: 0xbfb9a6,
      roughness: 0.9,
      count: 3,
      lengthRatio: 0.26,
      widthRatio: 0.26,
      thickness: 0.03,
      layout: 'stone',
    },
  },
  {
    id: 'boardwalk',
    label: '木栈道',
    icon: '🪵',
    description: '浅暖木板 · 配低平木栏',
    costPerCell: 3,
    // 抬高一档（顶面 0.22），栈道就该比地面高出来一截；和步行道的路缘顶面 0.2 也错开。
    // 厚 0.16 而不是 0.22：板底离地 0.06，投下的那道影子正是"架高"的读法来源。
    surface: { color: 0xb08a57, roughness: 0.78, tileRatio: 0.96, topY: 0.22, thickness: 0.16 },
    // 灰米木色收边：顶面 0.30，比木板顶面 0.24 高 0.06，低平且不共面。
    trim: { color: 0xa28c68, roughness: 0.8, height: 0.3, widthRatio: 0.08 },
    inlay: {
      color: 0xc19a65,
      roughness: 0.75,
      count: 4,
      lengthRatio: 0.16,
      widthRatio: 0.94,
      thickness: 0.02,
      layout: 'plank',
    },
  },
  {
    id: 'parade-lane',
    label: '巡游车道',
    icon: '🎊',
    description: '红蓝金嘉年华铺装 · 游客正常通行',
    costPerCell: 3,
    surface: { color: 0x52b9cf, roughness: 0.85, tileRatio: 1, topY: 0.1, thickness: 0.09 },
    trim: { color: 0xffcc5c, roughness: 0.65, height: 0.125, widthRatio: 0.06 },
    inlay: {
      color: 0xef7c78,
      roughness: 0.8,
      count: 2,
      lengthRatio: 0.18,
      widthRatio: 0.56,
      thickness: 0.015,
      layout: 'plank',
    },
  },
]

const STYLE_BY_ID = new Map(ROAD_STYLES.map((style) => [style.id, style]))

export function isRoadStyleId(value: unknown): value is RoadStyleId {
  return typeof value === 'string' && STYLE_BY_ID.has(value as RoadStyleId)
}

/** 永不返回 undefined：读不出的样式（老存档、脏数据）一律当步行道。 */
export function getRoadStyle(id: RoadStyleId | undefined): RoadStyle {
  return STYLE_BY_ID.get(id ?? DEFAULT_ROAD_STYLE_ID) ?? STYLE_BY_ID.get(DEFAULT_ROAD_STYLE_ID)!
}

export function roadCostPerCell(id: RoadStyleId | undefined): number {
  return getRoadStyle(id).costPerCell
}

/**
 * 拆除返还：造价的一半，向下取整，至少 1。
 *
 * 改造前是"一律返还 1"（造价 2 的一半）。沿用同一条比例规则，草径仍返 1，木栈道返 1，
 * 于是拆路永远亏一点——这是刻意的，否则玩家可以靠反复铺拆把地形当免费画布。
 */
export function roadRefundPerCell(id: RoadStyleId | undefined): number {
  return Math.max(1, Math.floor(roadCostPerCell(id) / 2))
}
