// 本文件由「场景编辑器」（管理员菜单 → 🗺 场景编辑器）整文件生成，不要手工编辑。
// 手改也不会坏——但下次在编辑器里点保存就会被覆盖。要调地标位置请用编辑器，
// 或者改完这里之后跑 `npx vitest run src/themes/sceneLandmarkAlignment.test.ts`
// 确认世界里的实际位置与这份数据仍然一致。
//
// 数值是字面量而非表达式（比如 `Math.PI / 2` 会写成 `1.570796`）——这是整文件
// 生成的代价，换来的是保存路径上没有任何解析/改写逻辑。
// 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
import type { LandmarkPlacement } from '../types'

export const CORAL_COVE_LANDMARKS = [
  { id: 'cove-cottage', position: [-1.8, 1.35, -2.4], rotationY: -0.12 },
  { id: 'cove-jetty', position: [4.6, 0, 6.2], rotationY: -0.35 },
  { id: 'cove-palms', position: [-3, 0, -3.5] },
  { id: 'cove-garden', position: [-1, 0, 0] },
  { id: 'cove-plants-board', position: [4.5, 0, 1.3] },
  { id: 'cove-plants-bench', position: [-3.7, 0, 4.9] },
  { id: 'cove-reef-west', position: [-12.5, 0, 1.5], rotationY: -0.1 },
  { id: 'cove-reef-east', position: [12.5, 0, -2], rotationY: 2.95 },
  { id: 'cove-reef-south', position: [0, 0, 13.3], rotationY: 1.5 },
  { id: 'cove-secondary', position: [-35.105, 0, -28.757], rotationY: 0.65 },
  { id: 'cove-lookout', position: [-29.692, 0, -23.547], rotationY: 0.028 },
  { id: 'cove-reef-secondary', position: [-23, 0, -17], rotationY: 2.55 },
  { id: 'cove-boat', position: [0, 0, 0] },
] as const satisfies readonly LandmarkPlacement[]
