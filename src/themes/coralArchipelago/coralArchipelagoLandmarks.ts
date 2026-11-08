// 本文件由「场景编辑器」（管理员菜单 → 🗺 场景编辑器）整文件生成，不要手工编辑。
// 手改也不会坏——但下次在编辑器里点保存就会被覆盖。要调地标位置请用编辑器，
// 或者改完这里之后跑 `npx vitest run src/themes/sceneLandmarkAlignment.test.ts`
// 确认世界里的实际位置与这份数据仍然一致。
//
// 数值是字面量而非表达式（比如 `Math.PI / 2` 会写成 `1.570796`）——这是整文件
// 生成的代价，换来的是保存路径上没有任何解析/改写逻辑。
// 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
import type { LandmarkPlacement } from '../types'

export const CORAL_ARCHIPELAGO_LANDMARKS = [
  { id: 'archipelago-build', position: [-22, 0, 39] },
  { id: 'archipelago-palm-crown', position: [-17.3, 0, -22.1] },
  { id: 'archipelago-bird', position: [22.3, 0, -77.9] },
  { id: 'archipelago-lookout', position: [62, 0, -68] },
  { id: 'archipelago-reef-rocks', position: [72.5, 0, 9] },
  { id: 'archipelago-sandbar', position: [-78.6, 0, 41] },
  { id: 'archipelago-boat', position: [0, 0, 0] },
  { id: 'ground-wreck', position: [72.15, 0, 72.596], rotationY: 1.24 },
  { id: 'ground-glow', position: [-58.085, 0, -72.162] },
  { id: 'ground-rig', position: [-109.21, 0, -22.17] },
] as const satisfies readonly LandmarkPlacement[]
