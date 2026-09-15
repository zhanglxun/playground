// 台地区域：本文件由「场景编辑器」（管理员菜单 → 🗺 场景编辑器 → ⛰ 地形）整文件
// 生成，不要手工编辑。手改也不会坏——但下次在编辑器里点保存就会被覆盖。
//
// 这里**只有数据**。地貌为什么长这样（峡谷为什么不能贴图边、孤峰为什么全压在北缘）
// 写在同目录手写的地形文件里，那些理由机器覆盖不掉。
//
// 顺序即图层顺序：后写的区域覆盖先写的。同 `group` 的区域在编辑器里一起移动。
// 见 docs/planning/milestones/台地地形系统与红岩峡谷场景-实施计划.md §2.2。
import type { TerraceRegion } from '../shared/terraceTerrain'

export const RED_ROCK_CANYON_TERRACE_REGIONS = [
  {
    id: 'west-canyon-rim',
    name: '西侧峡谷 · 台阶',
    group: 'west-canyon',
    level: -1,
    shape: {
      kind: 'polygon',
      points: [
        [8, 2],
        [15, 6],
        [13, 16],
        [16, 26],
        [14, 36],
        [17, 44],
        [12, 52],
        [7, 50],
        [4, 40],
        [6, 28],
        [3, 18],
        [5, 8],
      ],
    },
  },
  {
    id: 'canyon-riverbed',
    name: '西侧峡谷 · 河床',
    group: 'west-canyon',
    level: -2,
    shape: {
      kind: 'polygon',
      points: [
        [10, 6],
        [13, 9],
        [11, 18],
        [14, 27],
        [12, 36],
        [14, 43],
        [11, 48],
        [7, 45],
        [6, 36],
        [8, 27],
        [5, 18],
        [7, 10],
      ],
    },
  },
  {
    id: 'west-mitten-apron',
    name: '西手套孤峰 · 裙摆',
    group: 'west-mitten',
    level: 1,
    shape: { kind: 'ellipse', cx: 20, cy: 9, rx: 6, ry: 4.5 },
  },
  {
    id: 'west-mitten',
    name: '西手套孤峰 · 峰体',
    group: 'west-mitten',
    level: 3,
    shape: { kind: 'ellipse', cx: 20, cy: 8, rx: 3.5, ry: 2.5 },
  },
  {
    id: 'east-mitten-apron',
    name: '东手套孤峰 · 裙摆',
    group: 'east-mitten',
    level: 1,
    shape: { kind: 'ellipse', cx: 34, cy: 7, rx: 5, ry: 4 },
  },
  {
    id: 'east-mitten',
    name: '东手套孤峰 · 峰体',
    group: 'east-mitten',
    level: 3,
    shape: { kind: 'ellipse', cx: 34, cy: 6, rx: 3, ry: 2.5 },
  },
  {
    id: 'merrick-butte-apron',
    name: '梅里克孤峰 · 裙摆',
    group: 'merrick-butte',
    level: 1,
    shape: { kind: 'ellipse', cx: 47, cy: 11, rx: 6.5, ry: 5 },
  },
  {
    id: 'merrick-butte',
    name: '梅里克孤峰 · 峰体',
    group: 'merrick-butte',
    level: 4,
    shape: { kind: 'ellipse', cx: 47, cy: 10, rx: 4, ry: 3 },
  },
] as const satisfies readonly TerraceRegion[]
