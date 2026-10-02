// 本文件由「场景编辑器」（管理员菜单 → 🗺 场景编辑器）整文件生成，不要手工编辑。
// 手改也不会坏——但下次在编辑器里点保存就会被覆盖。要调地标位置请用编辑器，
// 或者改完这里之后跑 `npx vitest run src/themes/sceneLandmarkAlignment.test.ts`
// 确认世界里的实际位置与这份数据仍然一致。
//
// 数值是字面量而非表达式（比如 `Math.PI / 2` 会写成 `1.570796`）——这是整文件
// 生成的代价，换来的是保存路径上没有任何解析/改写逻辑。
// 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
import type { LandmarkPlacement } from '../types'

export const CLIFF_FORTRESS_LANDMARKS = [
  { id: 'cliff-lighthouse', position: [-14.952665, 12, 49.6611] },
  { id: 'cliff-fort', position: [53.581, 12, 24.947] },
  { id: 'cliff-bridge', position: [0, 0, 0] },
  { id: 'cliff-village', position: [3.73171, 12, 11] },
  { id: 'cliff-shelves', position: [0, 0, 0] },
  { id: 'cliff-planting', position: [0, 0, 0] },
  { id: 'cliff-runway', position: [-13.519378, 12, -31.00816] },
  { id: 'cliff-paths', position: [0, 0, 0] },
] as const satisfies readonly LandmarkPlacement[]
