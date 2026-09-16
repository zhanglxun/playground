// 本文件由「场景编辑器」（管理员菜单 → 🗺 场景编辑器）整文件生成，不要手工编辑。
// 手改也不会坏——但下次在编辑器里点保存就会被覆盖。要调地标位置请用编辑器，
// 或者改完这里之后跑 `npx vitest run src/themes/sceneLandmarkAlignment.test.ts`
// 确认世界里的实际位置与这份数据仍然一致。
//
// 数值是字面量而非表达式（比如 `Math.PI / 2` 会写成 `1.570796`）——这是整文件
// 生成的代价，换来的是保存路径上没有任何解析/改写逻辑。
// 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
import type { LandmarkPlacement } from '../types'

export const ATOLL_LAGOON_LANDMARKS = [
  { id: 'atoll-entrance-jetty', position: [1, 0.42, 49] },
  { id: 'atoll-reef-lighthouse', position: [-47.328, 0, -30.81] },
  { id: 'atoll-island-hotel', position: [44.568, 0.42, 10.3], rotationY: -0.022 },
  { id: 'atoll-snorkel-boardwalk', position: [-57.697, 0.42, 15.745] },
  { id: 'atoll-islet-north', position: [-1.575, 0, -89.8] },
  { id: 'atoll-islet-east', position: [89.1, 0, 0.964] },
  { id: 'atoll-islet-southwest', position: [-69.3, 0, 50.4] },
] as const satisfies readonly LandmarkPlacement[]
