// 海防布局：本文件由「场景编辑器」（管理员菜单 → 场景编辑器 → 海防布局）整文件生成。
// 手改也不会坏，但下次在编辑器里点保存就会被覆盖。登陆口、岸边炮位与拦截位、母船环线
// 都在这里；要塞角楼、补给站、码头位仍由地形推导，编辑器里只读显示。
// 本文件刻意不 import 任何东西：构建侧的保存端点与应用侧共用它的格式约定。

export type LayoutGateId = 'beach' | 'shoal' | 'fortGate' | 'lighthouse'
export type LayoutPadSite = 'tower' | 'high' | 'block'

export interface LayoutGate {
  x: number
  z: number
  /** 从第几幕起开放；4 = 关闭（这个登陆口不参与战役）。 */
  act: 1 | 2 | 3 | 4
}

export interface LayoutPad {
  id: string
  /** 塔位 / 高地位（可建侦察链）/ 拦截位（只能建工事链）。 */
  site: LayoutPadSite
  zone: 'bay' | 'coast'
  label: string
  x: number
  z: number
}

export interface DefenseLayout {
  gates: Readonly<Record<LayoutGateId, LayoutGate>>
  pads: readonly LayoutPad[]
  /** 母船环线的控制点（闭合曲线）；null = 由地形推导。 */
  ring: readonly (readonly [number, number])[] | null
}

export const DEFENSE_LAYOUT: DefenseLayout = {
  gates: {
    beach: { x: -11.231, z: -6.512, act: 1 },
    shoal: { x: 14.114, z: 27.871, act: 1 },
    fortGate: { x: 2.827, z: -16.628, act: 2 },
    lighthouse: { x: -2.302, z: -22.972, act: 3 },
  },
  pads: [
    { id: 'bay-1', site: 'tower', zone: 'bay', label: '湾岸 1 号', x: -11, z: 24 },
    { id: 'bay-2', site: 'tower', zone: 'bay', label: '湾岸 2 号', x: -11, z: 15 },
    { id: 'bay-3', site: 'tower', zone: 'bay', label: '湾岸 3 号', x: -14, z: 31 },
    { id: 'coast-1', site: 'tower', zone: 'coast', label: '东岸 1 号', x: -5, z: 41 },
    { id: 'coast-2', site: 'tower', zone: 'coast', label: '东岸 2 号', x: 1, z: 51 },
    { id: 'coast-3', site: 'tower', zone: 'coast', label: '东岸 3 号', x: 6.5, z: 58 },
    { id: 'coast-4', site: 'tower', zone: 'coast', label: '东岸 4 号', x: 13, z: 65 },
    { id: 'coast-5', site: 'high', zone: 'coast', label: '岬角 1 号', x: 19, z: 72 },
    { id: 'coast-6', site: 'high', zone: 'coast', label: '岬角 2 号', x: 23.328, z: 79.174 },
    { id: 'cape-1', site: 'high', zone: 'coast', label: '灯塔南', x: -17, z: 42 },
    { id: 'cape-2', site: 'high', zone: 'coast', label: '灯塔北', x: -14.088, z: 56.798 },
    { id: 'block-1', site: 'block', zone: 'bay', label: '沙滩拦截位', x: -16.241, z: 13.469 },
    { id: 'block-2', site: 'block', zone: 'coast', label: '浅滩拦截位·北', x: -7.7, z: 35 },
    { id: 'block-3', site: 'block', zone: 'coast', label: '浅滩拦截位·南', x: -3.7, z: 47 },
    { id: 'high-1', site: 'high', zone: 'coast', label: '岬角 2 号', x: 26.328, z: 82.174 },
  ],
  ring: null,
}
