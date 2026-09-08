import type { LandmarkPlacement } from '../themes/types'

export { LANDMARK_MODULE_MARKER, LANDMARK_MODULE_PATHS } from './sceneEditorSaveTargets'

/**
 * 生成 `src/themes/<主题>/<主题>Landmarks.ts` 的**完整**文件内容。
 *
 * 为什么地标数据单独成文件、而不是留在 `xxxTheme.ts` 里：那份文件还手写着网格、
 * 保护区、任务、设施目录和初始状态，机器不能整文件覆盖，只能正则替换中间一段——
 * 很脆。拆出来之后「保存」就是整文件覆盖，零解析风险，`git diff` 也只会显示这一
 * 个文件，一眼能看出编辑器改了什么。
 *
 * 同一个函数既被场景编辑器用来生成待保存内容，也被 `landmarkModuleFormat.test.ts`
 * 用来断言仓库里现存的 5 个文件与生成结果逐字节一致——**这保证了"手写的"和
 * "编辑器写的"永远是同一种格式**，不会出现保存一次就整个文件重排的噪声 diff。
 *
 * 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
 */

/** 常量名：`new-zealand` → `NEW_ZEALAND_LANDMARKS`。 */
export function landmarkConstantName(themeId: string): string {
  return `${themeId.replace(/-/g, '_').toUpperCase()}_LANDMARKS`
}

/**
 * 保留 6 位小数。
 *
 * 3 位不够：`Math.PI / 2` 会被压成 `1.571`，与真值差 3.7e-4，超出
 * `sceneLandmarkAlignment.test.ts` 的 `toBeCloseTo(…, 5)` 容差。6 位下误差 3.3e-7，
 * 安全一个数量级以上。同时 `-42.7` 这类手写值不会被写成 `-42.700000`。
 */
export function formatNumber(value: number): string {
  return String(Math.round(value * 1e6) / 1e6)
}

export function formatPlacementLiteral(placement: LandmarkPlacement): string {
  const parts = [
    `id: '${placement.id}'`,
    `position: [${placement.position.map(formatNumber).join(', ')}]`,
  ]
  if (placement.rotationY !== undefined && placement.rotationY !== 0) {
    parts.push(`rotationY: ${formatNumber(placement.rotationY)}`)
  }
  if (placement.scale !== undefined && placement.scale !== 1) {
    parts.push(`scale: ${formatNumber(placement.scale)}`)
  }
  return `  { ${parts.join(', ')} },`
}

export function formatLandmarkModule(
  themeId: string,
  placements: readonly LandmarkPlacement[],
): string {
  const constant = landmarkConstantName(themeId)
  return `// 本文件由「场景编辑器」（管理员菜单 → 🗺 场景编辑器）整文件生成，不要手工编辑。
// 手改也不会坏——但下次在编辑器里点保存就会被覆盖。要调地标位置请用编辑器，
// 或者改完这里之后跑 \`npx vitest run src/themes/sceneLandmarkAlignment.test.ts\`
// 确认世界里的实际位置与这份数据仍然一致。
//
// 数值是字面量而非表达式（比如 \`Math.PI / 2\` 会写成 \`1.570796\`）——这是整文件
// 生成的代价，换来的是保存路径上没有任何解析/改写逻辑。
// 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
import type { LandmarkPlacement } from '../types'

export const ${constant} = [
${placements.map(formatPlacementLiteral).join('\n')}
] as const satisfies readonly LandmarkPlacement[]
`
}
