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
  { id: 'jade-mountain-cottage', position: [53.4, 3, -24.274], rotationY: 1.937 },
  { id: 'jade-waterhouse-1', position: [88.449429, 0, -57.914988] },
  { id: 'jade-waterhouse-2', position: [107.111989, 0, -47.158183] },
  { id: 'jade-waterhouse-3', position: [105.478927, 0, -72.645492] },
  { id: 'jade-waterhouse-4', position: [115.061787, 0, -67.729315] },
] as const satisfies readonly LandmarkPlacement[]
