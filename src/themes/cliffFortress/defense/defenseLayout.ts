// 海防布局：本文件由「场景编辑器」（管理员菜单 → 场景编辑器 → 海防布局）整文件生成。
// 手改也不会坏，但下次在编辑器里点保存就会被覆盖。登陆口、总部、登陆兵行军路线、母船环线
// 都在这里；炮位不再逐个摆——除要塞六角楼与码头外，全图可建格都能直接建（见 defensePads.ts）。
// 本文件刻意不 import 任何东西：构建侧的保存端点与应用侧共用它的格式约定。

export type LayoutGateId = 'beach' | 'shoal' | 'fortGate' | 'lighthouse'

export interface LayoutGate {
  x: number
  z: number
  /** 从第几幕起开放；4 = 关闭（这个登陆口不参与战役）。 */
  act: 1 | 2 | 3 | 4
}

export type LayoutPoint = readonly [number, number]

export interface DefenseLayout {
  gates: Readonly<Record<LayoutGateId, LayoutGate>>
  /** 总部基地的位置（要塞中央的指挥台）：海盗唯一的军事目标。 */
  hq: LayoutPoint
  /**
   * 登陆部队的陆上行军路线（每个登陆口一条）：从船泊位出发，依次经过这些路点，最后走到总部。
   * 不含起点（船泊位，自动算）与终点（总部）。
   */
  march: Readonly<Record<LayoutGateId, readonly LayoutPoint[]>>
  /** 母船环线的控制点（闭合曲线）；null = 由地形推导。 */
  ring: readonly (readonly [number, number])[] | null
}

export const DEFENSE_LAYOUT: DefenseLayout = {
  gates: {
    beach: { x: 3.997, z: 20.634, act: 1 },
    shoal: { x: 2.331, z: 40.995, act: 4 },
    fortGate: { x: 41.5, z: 43.9, act: 2 },
    lighthouse: { x: -27.067, z: 51.478, act: 4 },
  },
  hq: [53.581, 24.947],
  march: {
    beach: [
      [-0.5, 9.5],
      [4, 2],
      [8, -4],
      [12, -9],
      [17.5, -11],
      [25.5, -3.2],
      [34.7, 5.9],
      [44, 15],
      [48.2, 19.3],
    ],
    shoal: [],
    fortGate: [],
    lighthouse: [],
  },
  ring: null,
}
