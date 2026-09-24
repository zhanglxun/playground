// 本文件由「场景编辑器」（管理员菜单 → 🗺 场景编辑器）整文件生成，不要手工编辑。
// 手改也不会坏——但下次在编辑器里点保存就会被覆盖。要调地标位置请用编辑器，
// 或者改完这里之后跑 `npx vitest run src/themes/sceneLandmarkAlignment.test.ts`
// 确认世界里的实际位置与这份数据仍然一致。
//
// 数值是字面量而非表达式（比如 `Math.PI / 2` 会写成 `1.570796`）——这是整文件
// 生成的代价，换来的是保存路径上没有任何解析/改写逻辑。
// 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
import type { LandmarkPlacement } from '../types'

export const JADE_PEAK_LANDMARKS = [
  { id: 'jade-summit', position: [-4, 48, -13] },
  { id: 'jade-mountain-cottage', position: [53.397, 3, -25.926], rotationY: 1.937 },
  { id: 'jade-waterhouse-1', position: [88.449429, 0, -57.914988] },
  { id: 'jade-waterhouse-2', position: [107.111989, 0, -47.158183] },
  { id: 'jade-waterhouse-3', position: [105.478927, 0, -72.645492] },
  { id: 'jade-waterhouse-4', position: [115.061787, 0, -67.729315] },
  { id: 'jade-palm-grove-1', position: [-95.533, 0, -28.119], rotationY: -2.915 },
  { id: 'jade-palm-grove-2', position: [-58.754, 0, -37.416], rotationY: -2.478 },
  { id: 'jade-palm-grove-3', position: [-28.3, 0, -67.104], rotationY: -1.92 },
  { id: 'jade-palm-grove-4', position: [12.274, 0, -73.158], rotationY: -1.326 },
  { id: 'jade-palm-grove-5', position: [58.779, 0, -51.356], rotationY: -0.628 },
  { id: 'jade-palm-grove-6', position: [54.974, 0, 36.709], rotationY: 0.384 },
  { id: 'jade-palm-grove-7', position: [51.837, 0, 78.531], rotationY: 0.96 },
  { id: 'jade-palm-grove-8', position: [-0.689, 0, 71.79], rotationY: 1.658 },
  { id: 'jade-palm-grove-9', position: [-45.262, 0, 51.341], rotationY: 2.426 },
  { id: 'jade-palm-grove-10', position: [-87.194, 0, 25.149], rotationY: 2.915 },
  { id: 'jade-driftwood-1', position: [75, 0, 69], rotationY: 0.62 },
  { id: 'jade-driftwood-2', position: [-68, 0, 51], rotationY: -0.38 },
  { id: 'jade-driftwood-3', position: [-59, 0, -68], rotationY: 0.27 },
  { id: 'jade-leaning-palm-1', position: [-42.4, 0, -60.6], rotationY: 2.182 },
  { id: 'jade-leaning-palm-2', position: [46.5, 0, 80.5], rotationY: -1.047 },
  { id: 'jade-fishing-camp', position: [65.5, 0, -41.5], rotationY: 2.18 },
  { id: 'jade-canoe', position: [86, 0, -28], rotationY: -2.827 },
] as const satisfies readonly LandmarkPlacement[]
