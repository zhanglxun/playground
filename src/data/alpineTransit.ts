import type { FacilityDefinition } from '../domain/facilities/Facility'

/**
 * 金峰镜湖的两条交通线：小火车与双峰索道（S3）。
 *
 * 放在 `data/` 而不是主题目录，是因为它被两层共用：主题的布景（轨道、拱桥、隧道、钢缆）
 * 和渲染层的设施模型（会动的列车与车厢）必须走**同一份**线路坐标，渲染层又不该反过来
 * 依赖某个主题。坐标都是世界坐标；设施模型按自己预置格位的中心换算成局部坐标。
 *
 * 两者都是**预置、不可移动不可拆**的设施：占地只是草甸上的一间售票亭，车厢走在
 * 占地以外的固定线路上（同水上设施"岸上基座 + 远处动作"的模式）。点车厢或售票亭都能
 * 选中设施、在右侧面板里打开"跟随视角"。设计见 `docs/design/specs/金峰镜湖-场景设计.md` §14。
 */

export type Point3 = readonly [x: number, y: number, z: number]

/** 轨面高度：拱桥、两个隧道口、车站台地共用。 */
export const RAIL_Y = 13.8

/**
 * 主题网格的原点与格距（与 `GOLDEN_PEAK_GRID` 一致，单测守着）：设施模型据此把预置格位
 * 换算成世界坐标。
 */
export const ALPINE_GRID = { originWorldX: -176, originWorldZ: -176, cellSize: 2 } as const

/**
 * 小火车线路露在外面一段的控制点（世界坐标，西 → 东），2026-10-10 按概念图重排：
 * 从圆顶山第二级岩面墙脚的隧道出来（第一级台面正好是轨面），贴着瀑布前方横过湖北端的
 * 拱桥，沿小镇后排的挡土墙上到车站台停靠，再穿过路堑钻进尖峰山裙的隧道。两头在山里由
 * 一段看不见的暗线接上，列车一直往一个方向开。
 */
const RAIL_CONTROL: readonly Point3[] = [
  [-41.22, RAIL_Y, -78.23],
  [-37.06, RAIL_Y, -71.4],
  // 出洞方向垂直于墙面（朝东南），再用一段长缓弯并到湖北岸——不是出洞就急转 85°。
  [-34.4, RAIL_Y, -67],
  [-29.8, RAIL_Y, -62.4],
  [-22, RAIL_Y, -59.2],
  [-10, RAIL_Y, -57.8],
  [7, RAIL_Y, -58.8],
  [24, RAIL_Y, -61],
  [34, RAIL_Y, -65.5],
  [44, RAIL_Y, -70],
  [49, RAIL_Y, -72.3],
  [54, RAIL_Y, -74],
  [62, RAIL_Y, -77],
  [70, RAIL_Y, -82.5],
  [76, RAIL_Y, -89],
  [79.5, RAIL_Y, -96],
  [81.5, RAIL_Y, -103],
]

/** 切角平滑（Chaikin，首尾不动）：轨道和列车走同一条又密又顺的折线。 */
function chaikin(points: readonly Point3[], iterations: number): Point3[] {
  let current = [...points]
  for (let k = 0; k < iterations; k++) {
    const next: Point3[] = [current[0]!]
    for (let i = 0; i < current.length - 1; i++) {
      const a = current[i]!,
        b = current[i + 1]!
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1], a[2] * 0.75 + b[2] * 0.25])
      next.push([a[0] * 0.25 + b[0] * 0.75, a[1], a[2] * 0.25 + b[2] * 0.75])
    }
    next.push(current.at(-1)!)
    current = next
  }
  return current
}

/** 小火车线路露在外面的一段：平滑后的折线（世界坐标，西 → 东）。 */
export const RAIL_ROUTE: readonly Point3[] = chaikin(RAIL_CONTROL, 3)

function nearestIndex(point: Point3): number {
  let best = 0
  RAIL_ROUTE.forEach((p, i) => {
    const d = Math.hypot(p[0] - point[0], p[2] - point[2])
    const b = RAIL_ROUTE[best]!
    if (d < Math.hypot(b[0] - point[0], b[2] - point[2])) best = i
  })
  return best
}

/** 西隧道口、东隧道口、月台中心（列车停靠时车头的位置）在 `RAIL_ROUTE` 里的下标。 */
export const WEST_PORTAL_INDEX = nearestIndex(RAIL_CONTROL[1]!)
export const EAST_PORTAL_INDEX = nearestIndex(RAIL_CONTROL[15]!)
export const STATION_INDEX = nearestIndex(RAIL_CONTROL[11]!)
/** 拱桥东头（路堤从这里起，往西是湖、不填）在 `RAIL_ROUTE` 里的下标。 */
export const BRIDGE_EAST_INDEX = nearestIndex(RAIL_CONTROL[7]!)
/** 山里那段暗线的长度：车厢在里面看不见，只决定列车在山里待多久。 */
export const RAIL_HIDDEN_LENGTH = 60

/** 车站楼（火车站兼索道谷底站）：在月台南侧，朝小镇。 */
export const STATION_BUILDING = { x: 54.7, z: -64.9 } as const

/**
 * 两个隧道：洞口位置与"往山里"的水平方向。西口在圆顶山第二级岩面墙脚（`PORTAL_BEARING`），
 * 东口在尖峰山裙的南坡；两口都朝南，正对默认镜头。坐标与地形的一致性由单测守着。
 */
export const TUNNELS = [
  { id: 'west', portal: [-37.06, -71.4] as const, inward: [-0.52, -0.854] as const, depth: 13 },
  { id: 'east', portal: [79.5, -96] as const, inward: [0.275, -0.962] as const, depth: 13 },
] as const

/**
 * 索道两段的端点：车站楼顶 → 尖峰西棱岩肩中间站 → 圆顶山山顶站。第二段在两座山的高处
 * 之间几乎水平地拉过峡谷（概念图）。坐标与地形的一致性由单测守着。
 */
export const ROPEWAY = {
  valley: [54.7, RAIL_Y + 7, -64.9] as Point3,
  shoulder: [57, 83.3, -123] as Point3,
  summit: [-59.5, 83.4, -111] as Point3,
  /** 第一段（循环吊厢）的垂度，第二段的垂度。 */
  gondolaSag: 0.6,
  tramSag: 3,
  /** 两根钢缆与中心线的间距。 */
  side: 0.45,
} as const

/** 两个售票亭的预置格位（湖东南岸的草甸上、小镇南边）。 */
export const RAILWAY_BOOTH = { x: 108, y: 79 } as const
export const ROPEWAY_BOOTH = { x: 114, y: 79 } as const

export const ALPINE_TRANSIT_DEFINITIONS = {
  'alpine-railway': {
    id: 'alpine-railway',
    type: 'alpine-railway',
    category: 'ride',
    name: '金峰小火车',
    description:
      '红色小火车从巨墙脚下的隧道钻出来，过石拱桥、在湖边车站停靠，再开进尖峰山脚的隧道。',
    buildCost: 0,
    refundRate: 0,
    footprint: { width: 3, height: 2 },
    entranceOffset: { x: 1, y: 2 },
    capacity: 12,
    cycleDurationSeconds: 56,
    ticketPrice: 16,
    excitement: 38,
    scenery: 90,
    familyFriendly: 92,
    unlockLevel: 1,
    modelKey: 'alpine-railway-low-poly',
  },
  'alpine-ropeway': {
    id: 'alpine-ropeway',
    type: 'alpine-ropeway',
    category: 'ride',
    name: '双峰索道',
    description: '吊厢从湖边车站一路升到尖峰肩部，再换乘大红车厢横跨峡谷，到巨墙顶看日照金山。',
    buildCost: 0,
    refundRate: 0,
    footprint: { width: 3, height: 2 },
    entranceOffset: { x: 1, y: 2 },
    capacity: 8,
    cycleDurationSeconds: 64,
    ticketPrice: 22,
    excitement: 55,
    scenery: 98,
    familyFriendly: 80,
    unlockLevel: 1,
    modelKey: 'alpine-ropeway-low-poly',
  },
} as const satisfies Record<string, FacilityDefinition>

export type AlpineTransitId = keyof typeof ALPINE_TRANSIT_DEFINITIONS
export const ALPINE_TRANSIT_IDS = Object.keys(ALPINE_TRANSIT_DEFINITIONS) as AlpineTransitId[]

/** 预置格位 → 设施局部原点的世界坐标（占地中心，y 为谷底高度 `groundY`）。 */
export function boothOrigin(
  booth: { x: number; y: number },
  footprint: { width: number; height: number },
  groundY: number,
): Point3 {
  return [
    ALPINE_GRID.originWorldX + (booth.x + footprint.width / 2) * ALPINE_GRID.cellSize,
    groundY,
    ALPINE_GRID.originWorldZ + (booth.y + footprint.height / 2) * ALPINE_GRID.cellSize,
  ]
}

/** 谷底高度（与主题 `GROUND_Y` 一致，单测守着）。 */
export const ALPINE_GROUND_Y = 2
