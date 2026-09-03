// 本文件由「场景编辑器」（管理员菜单 → 🗺 场景编辑器）整文件生成，不要手工编辑。
// 手改也不会坏——但下次在编辑器里点保存就会被覆盖。要调地标位置请用编辑器，
// 或者改完这里之后跑 `npx vitest run src/themes/sceneLandmarkAlignment.test.ts`
// 确认世界里的实际位置与这份数据仍然一致。
//
// 数值是字面量而非表达式（比如 `Math.PI / 2` 会写成 `1.570796`）——这是整文件
// 生成的代价，换来的是保存路径上没有任何解析/改写逻辑。
// 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
import type { LandmarkPlacement } from '../types'

export const EGYPT_LANDMARKS = [
  { id: 'giza-great-pyramid', position: [-11.5, 0.42, -8] },
  { id: 'giza-second-pyramid', position: [6.2, 0.42, -5] },
  { id: 'giza-third-pyramid', position: [-44.636, 0.42, -9.77] },
  { id: 'great-sphinx', position: [24, 0, -6] },
  { id: 'nile-river-temple', position: [2.243, 0.42, -50.837] },
  { id: 'nubian-village-west', position: [-35.849, 0.42, -52.186] },
  { id: 'nubian-village-east', position: [37.643, 0.42, -51.995] },
  { id: 'egypt-sacred-oasis', position: [-30, 0, -16] },
  { id: 'egypt-oasis-west', position: [-52.294, 0, 38.43] },
  { id: 'egypt-oasis-east', position: [51.202, 0, -9.909] },
] as const satisfies readonly LandmarkPlacement[]
